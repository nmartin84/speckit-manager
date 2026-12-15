import { ChevronDown, FileText, MessageSquare, Plus, Settings2, Sparkles } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { api, message, projectApi, type Project } from './api'
import { ChatMessage } from './ChatMessage'
import { mentionsSkill, usesSlashSkills, type SkillBinding, type SkillInventory } from '../shared/skills'
import { newClientId } from './client-id'
import { clipboardImages, DraftImage, encodeImage } from './ChatImages'
import { imageLimitError, isImageType } from '../shared/chat-images'
import type { Chat, Turn, Decision, Selection, NativeFramework, NativeAction, Feature, GuidedStage } from '../shared/workspace'

function RequestControl({ request, answer }: { request: Decision; answer(value: string): Promise<void> }) {
  const [value, setValue] = useState('')
  const [busy, setBusy] = useState(false)
  async function respond(value: string) {
    setBusy(true)
    try { await answer(value) } finally { setBusy(false) }
  }
  return <fieldset disabled={busy}><legend>{request.label}</legend><pre>{request.description}</pre>
    {request.options.map((opt, i) => <button key={i} onClick={() => void respond(opt)}>{opt}</button>)}
    {request.freeText && <form onSubmit={e => { e.preventDefault(); void respond(value) }}>
      <input aria-label="Your answer" value={value} onChange={e => setValue(e.target.value)} required />
      <button>Send answer</button>
    </form>}
  </fieldset>
}

export type PreparedRequest = { id: string; workflow: string; framework: string; prompt: string; origin?: string; manual?: boolean; command?: string; menuCommand?: boolean; skipped?: boolean; skillBindings?: SkillBinding[] }
type ChatWorkflow = {
  framework?: NativeFramework; feature?: Feature; openFeature(scope: string, request?: PreparedRequest): void; changed(): void
  initialRequest?: PreparedRequest; consumed(): void; frameworks: NativeFramework[]
  files: string[]; openDocument(path: string): void
  feedbackTurn?: { chat: string; turn: string }; reviewAction?: { file: string; status: string }; openRevision(path: string): void
}
function Conversation({ base, chat, current, actions, framework, feature, openFeature, changed, initialRequest, consumed, frameworks, files, openDocument, feedbackTurn, reviewAction, openRevision }: ChatWorkflow & { actions: NativeAction[]; base: string; chat: Chat; current: boolean }) {
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [bindings,setBindings] = useState<SkillBinding[]>([])
  const [picker,setPicker] = useState(false), [skillQuery,setSkillQuery] = useState('')
  const [skillInventory,setSkillInventory] = useState<SkillInventory>()
  useEffect(() => {
    let active = true
    if (picker) {
      setSkillInventory(undefined)
      api<SkillInventory>('/api/skills/inventory?' + new URLSearchParams({ project:base.split('/')[3], scope:chat.scope, native:'1' }))
        .then(inv => { if (active) setSkillInventory(inv) }).catch(e => { if (active) setError(message(e)) })
    }
    return () => { active = false }
  },[base,chat.scope,picker])
  const [images, setImages] = useState<{ id: string; file: File }[]>([])
  const [prepared, setPrepared] = useState<Omit<PreparedRequest, 'prompt'>>()
  const composer = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!initialRequest || !current || chat.archived) return
    setDraft(initialRequest.prompt + (!prepared && draft.trim() ? '\n' + draft : ''))
    setPrepared(initialRequest)
    setBindings(initialRequest.skillBindings ?? [])
    composer.current?.focus()
    consumed()
  }, [initialRequest, consumed, current, chat.archived])
  const [busy, setBusy] = useState(false)
  const submitting = useRef(false)
  const [commands, showCommands] = useState(false)
  const [revision, refresh] = useState(0)
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [loaded, setLoaded] = useState(false)
  const readVersion = useRef(0)
  const loadHistory = useCallback(async () => {
    const version = ++readVersion.current
    try {
      const history = await api<Turn[]>(base)
      if (version === readVersion.current) { setTurns(history); setLoaded(true); setReadError('') }
    } catch (e) { if (version === readVersion.current) setReadError(message(e)) }
  }, [base])
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      await loadHistory()
      if (alive) timer = setTimeout(poll, 1000)
    }
    void poll()
    return () => { alive = false; ++readVersion.current; clearTimeout(timer) }
  }, [loadHistory, revision])
  const token = draft.trimStart().split(/\s+/)[0]
  const action = actions.find(a => a.invocation === token)
  const matches = /^[/\$]\S*$/.test(draft) ? actions.filter(a => a.invocation.startsWith(draft) && a.invocation !== draft) : []
  function chooseAction(invocation: string) {
    const fw = frameworks.find(f => (!chat.scope || f === framework) && f.actions.some(a => a.invocation === invocation))
    const command = fw?.actions.find(a => a.invocation === invocation)
    const workflow = feature?.guidance?.workflow ?? fw?.defaultWorkflow
    setPrepared(fw && command && workflow ? { id: command.id, command: command.id, workflow, framework: fw.name, menuCommand: true } : undefined)
    const rest = actions.some(a => a.invocation === token) || matches.length ? draft.trimStart().slice(token.length).trimStart() : draft
    setDraft(invocation + ' ' + rest)
    showCommands(false)
  }
  const active = turns.find(t => t.status === 'running')
  const longRunning = active?.startedAt && Date.now() - Date.parse(active.startedAt) > 15 * 60 * 1000
  const transcript = useRef<HTMLDivElement>(null)
  const followTurn = useRef(true)
  const wasRunning = useRef(false)
  const locatedTurn = useRef<typeof feedbackTurn>(undefined)
  useEffect(() => {
    if (!feedbackTurn || chat.id !== feedbackTurn.chat || locatedTurn.current === feedbackTurn) return
    const el = document.getElementById('turn-' + feedbackTurn.turn)
    if (el) {
      el.scrollIntoView({ block: 'nearest' })
      locatedTurn.current = feedbackTurn
    }
  }, [turns, chat.id, feedbackTurn])
  useLayoutEffect(() => {
    const pane = transcript.current
    if (pane && (active || wasRunning.current) && followTurn.current) pane.scrollTop = pane.scrollHeight
    wasRunning.current = !!active
  }, [turns, active])
  const guidance = feature?.guidance
  const preparedFramework = frameworks.find(f => f.name === prepared?.framework)
  const boundGuidance = prepared?.origin ? preparedFramework?.features.find(f => f.key === prepared.origin)?.guidance : guidance
  const binding = boundGuidance?.workflow ?? (!prepared?.origin && !chat.scope ? preparedFramework?.defaultWorkflow : undefined)
  const workflowChanged = !!prepared && prepared.workflow !== binding
  const preparedStage = boundGuidance?.stages.find(s => s.id === prepared?.id)
  const skipped = !prepared?.menuCommand && !prepared?.skipped && preparedStage?.state === 'skipped'
  const stages = guidance?.stages.filter(s => s.prompt) ?? []
  const lastCompleted = turns.findLast(t => t.workflow === guidance?.workflow && t.status === 'complete')
  const suggested = guidance?.stages.find(s => s.id === lastCompleted?.stage)?.next ?? []
  const available = stages.filter(s => !['blocked','completed','skipped'].includes(s.state))
  const next = available.find(s => s.resume) ?? available.find(s => s.retry) ?? available.find(s => s.stale) ?? available.find(s => suggested.includes(s.id)) ??
    available.find(s => s.state === 'active' || s.state === 'outstanding') ?? available[0]
  function prepare(stage: GuidedStage) {
    if (!stage.prompt || !framework || !guidance) return
    const request = { id: stage.id, workflow: guidance.workflow, framework: framework.name, manual: stage.manual, command: stage.command, skipped: stage.state === 'skipped' }
    if (stage.scope === 'project') {
      openFeature('', { ...request, prompt: stage.prompt, origin: feature?.key, skillBindings:stage.skillBindings })
      return
    }
    setPrepared(request)
    setBindings(stage.skillBindings ?? [])
    setDraft(stage.prompt + (!prepared && draft.trim() ? '\n' + draft : ''))
    composer.current?.focus()
    setError('')
  }
  async function skip(stage: GuidedStage) {
    if (!feature || !framework || !guidance) return
    setBusy(true)
    try {
      await api(base.slice(0, base.indexOf('/chats/')) + '/workflows', 'POST', { operation: 'skip', scope: feature.key,
        framework: framework.name, expected: guidance.workflow, stage: stage.id })
      if (prepared?.id === stage.id) { setPrepared(undefined); setDraft('') }
      changed(); setError('')
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  function actionButton(stage: GuidedStage) {
    const prefix = stage.retry ? 'Retry · ' : stage.stale ? 'Regenerate · ' :
      ['completed','skipped'].includes(stage.state) ? 'Revisit · ' : ''
    return <span className="stage-action" key={stage.id}><button type="button" title={stage.reason}
      disabled={busy || !!active} onClick={() => prepare(stage)}>{stage.resume ? 'Resume implementation' : prefix + stage.label}</button>
      {stage.optional && stage.scope === 'feature' && !['completed','skipped'].includes(stage.state) && <button type="button" disabled={busy || !!active}
        aria-label={'Skip ' + stage.label} onClick={() => void skip(stage)}>Skip</button>}</span>
  }
  const canSend = loaded && !busy && !active && !workflowChanged && !skipped && !!(draft.trim() || images.length)
  async function submit(cancel = false) {
    if (submitting.current || (cancel ? busy || !active : !canSend)) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      if (cancel) await api(base + '/cancel', 'POST', { turn: active?.id })
      else {
        const action = prepared?.menuCommand ? { id: prepared.id, framework: prepared.framework, expectedWorkflow: prepared.workflow } : prepared
        const attachments = images.length ? await Promise.all(images.map(image => encodeImage(image.file))) : undefined
        await api(base + '/turns', 'POST', { prompt: draft, action, images: attachments, skills:bindings.filter(s => mentionsSkill(draft,s.name,chat.agent)) })
        setBindings([])
        if (images.length) setImages(list => list.filter(item => !images.includes(item)))
        followTurn.current = true
        wasRunning.current = true
        setDraft(value => value === draft ? '' : value)
        setPrepared(value => value === prepared ? undefined : value)
        changed()
      }
      await loadHistory()
    } catch (e) { setError(message(e)) }
    finally { submitting.current = false; setBusy(false); refresh(r => r + 1) }
  }
  return <>
    <div className="turns" ref={transcript} onScroll={e => {
      const pane = e.currentTarget
      followTurn.current = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 40
    }}>
      {turns.map(turn => <section className="turn" key={turn.id} id={'turn-' + turn.id}>
        <div className="speaker"><span aria-hidden="true">Y</span><b>You</b>
          {turn.startedAt && <time dateTime={turn.startedAt} title={new Date(turn.startedAt).toLocaleString()}>{new Date(turn.startedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>}</div>
        {turn.prompt.trim() && <ChatMessage source={turn.prompt} user />}
        {!!turn.imageCount && <div className="chat-images">{Array.from({ length: turn.imageCount }, (_, index) => {
          const src = base + '/turns/' + turn.id + '/images/' + index
          return <a key={index} href={src} target="_blank" rel="noreferrer"><img loading="lazy" src={src} alt={'View attached image ' + (index + 1)} /></a>
        })}</div>}
        <div className="speaker"><span aria-hidden="true"><Sparkles size={13} /></span>
          <b>{turn.mode === 'Manual review' ? 'Review recorded' : turn.agent}</b><em data-status={turn.status}>{turn.status === 'complete' ? 'completed' : turn.status}</em></div>
        <small>{(turn.mode === 'Manual review' ? [turn.mode,turn.stage] :
          [turn.model || 'Native model', turn.effort || 'Native effort', turn.mode, turn.stage]).filter(Boolean).join(' · ')}</small>
        {turn.workflow && <small title={turn.workflow}>Workflow · {frameworks.flatMap(f => f.workflows ?? []).find(w => w.id === turn.workflow)?.label ?? turn.workflow}</small>}
        {turn.reply && <ChatMessage source={turn.reply} />}
        {turn.detail && <p>{turn.detail}</p>}
        {turn.createdScope && (() => {
          const fw = frameworks.find(f => f.features.some(item => item.key === turn.createdScope))
          if (!fw) return null
          const g = fw?.features.find(f => f.key === turn.createdScope)?.guidance
          const stage = g?.stages.find(s => s.id === 'review' && s.prompt)
          return fw && g && stage?.prompt ? <button onClick={() => openFeature(turn.createdScope!, {
            id: stage.id, workflow: g.workflow, framework: fw.name, manual: stage.manual, command: stage.command, prompt: stage.prompt!,
          })}>Review specification in feature chat</button> :
            <button onClick={() => openFeature(turn.createdScope!)}>Open feature workflow</button>
        })()}
        {turn.events.filter(e => typeof e !== 'string').map(e =>
          e.operation !== 'deleted' && files.includes(e.path) ? <div className="file-event" key={e.operation + e.path}>
            <strong><FileText size={14} /> Document {e.operation}</strong><code>{e.path}</code>
            <button onClick={() => openDocument(e.path)}>Open document →</button></div> :
            <small key={e.operation + e.path}>File {e.operation} · {e.path}</small>)}
        {turn.events.some(e => typeof e === 'string') && <details><summary>Execution events</summary><ul>{turn.events.filter(e => typeof e === 'string').map((event, i) => <li key={i}>{event}</li>)}</ul></details>}
        {current && turn.requests?.map(request => <RequestControl key={request.id} request={request} answer={async answer => {
          try { await api(base + '/answer', 'POST', { turn: turn.id, request: request.id, answer }); await loadHistory(); setError('') }
          catch (e) { setError(message(e)) }
        }} />)}
      </section>)}
      {(!!stages.length || reviewAction) && current && !chat.archived && <div className="guided-actions">
        {reviewAction ? <><small>Suggested next step</small><h3>{reviewAction.status}</h3><p>{reviewAction.file}</p>
          <button onClick={() => openRevision(reviewAction.file)}>{reviewAction.status === 'Needs re-review' ? 'View revision' : 'Open document review'}</button></> :
          next && <><small>Suggested next step</small><h3>{next.label}</h3><p>{next.reason}</p>{actionButton(next)}</>}
        {available.some(s => reviewAction || s !== next) && <details><summary>Other stages</summary>{available.filter(s => reviewAction || s !== next).map(actionButton)}</details>}
        {stages.some(s => ['completed','skipped'].includes(s.state)) && <details><summary>Revisit a stage</summary>
          {stages.filter(s => ['completed','skipped'].includes(s.state)).map(actionButton)}</details>}
      </div>}
      {loaded && !turns.length && <p className="chat-empty">No messages in this conversation yet.</p>}
    </div>
    {current && !chat.archived ? <form className="composer" onSubmit={e => { e.preventDefault(); void submit() }}>
      {action && <small>{[action.scope === 'create' ? 'New feature' : action.scope, action.optional && 'Optional', action.requires.length && 'Requires ' + action.requires.join(', '), action.produces.length && 'Produces ' + action.produces.join(', ')].filter(Boolean).join(' / ')}</small>}
      {prepared && <div>{prepared.menuCommand ? 'Prepared command' : 'Prepared stage'} · {preparedStage?.label || prepared.id}
        <button type="button" onClick={() => { setPrepared(undefined); setDraft('') }}>Discard request</button></div>}
      {workflowChanged && <small role="status">Workflow changed. Choose a stage in the current workflow.</small>}
      {skipped && !workflowChanged && <small role="status">Stage skipped. Select it again to revisit.</small>}
      {!!images.length && <div className="chat-images">{images.map((image, i) => <DraftImage key={image.id} file={image.file} number={i + 1}
        remove={() => setImages(list => list.filter(item => item.id !== image.id))} />)}</div>}
      {longRunning && <p className="run-warning" role="status">The model has been running for over 15 minutes.</p>}
      <textarea ref={composer} placeholder="Ask a question, paste an image, or enter a workflow command" aria-label="Message" rows={prepared && !prepared.menuCommand ? 6 : 2} maxLength={32000} value={draft}
        onPaste={event => {
          const files = clipboardImages(event.clipboardData)
          if (!files.length) return
          if (!event.clipboardData.getData('text/plain')) event.preventDefault()
          const problem = files.some(file => !isImageType(file.type)) ? 'Paste a PNG, JPEG, WebP or GIF image.' :
            imageLimitError([...images.map(image => image.file), ...files])
          setError(problem ?? '')
          if (!problem) {
            const pasted = files.map(file => ({ id: newClientId(), file }))
            setImages(list => [...list, ...pasted])
          }
        }}
        onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); if (!e.repeat && !e.nativeEvent.isComposing) void submit() } }} onChange={e => {
        const text = e.target.value
        const command = actions.find(a => a.invocation === text.trimStart().split(/\s+/, 1)[0])
        if (prepared?.command && (command || prepared.menuCommand) && command?.id !== prepared.command) setPrepared(undefined)
        setBindings(old => old.filter(s => mentionsSkill(text,s.name,chat.agent)))
        setDraft(text)
      }} />
      {!!matches.length && <div aria-label="Matching framework actions">{matches.map(a => <button type="button" key={a.invocation} onClick={() => chooseAction(a.invocation)}>{a.invocation}</button>)}</div>}
      {picker && <div className="skill-picker"><label>Search native skills<input value={skillQuery} onChange={e => setSkillQuery(e.target.value)} /></label>
        {!skillInventory && <p>Checking native availability…</p>}
        {skillInventory?.issues.map(issue => <p key={issue}>{issue}</p>)}
        {skillInventory?.copies.filter(c => !c.hidden && (c.name + ' ' + c.description).toLowerCase().includes(skillQuery.toLowerCase())).map(c =>
          <div key={c.destination}><button type="button" disabled={!c.callable} onClick={() => {
            const slash = usesSlashSkills(chat.agent)
            setBindings(old => [...old.filter(s => !slash && s.name !== c.name),{ name:c.name,destination:c.destination,fingerprint:c.fingerprint! }])
            setDraft(old => mentionsSkill(old,c.name,chat.agent) ? old : slash ? '/' + c.name + ' ' +
              (bindings.some(s => mentionsSkill(old,s.name,chat.agent)) ? old.trimStart().replace(/^\S+\s*/,'') : old) :
              (old ? old.trimEnd() + ' ' : '') + '$' + c.name + ' ')
            setPicker(false); composer.current?.focus()
          }}>{c.name}</button><small>{c.owner} · {c.description} · {c.destination} · {c.reason}</small></div>)}
      </div>}
      {!!bindings.length && <button type="button" onClick={() => { setBindings([]); setDraft(''); setPrepared(undefined) }}>Discard skill draft</button>}
      {commands && <div className="command-list" aria-label="Framework commands">
        {actions.map(a => <button type="button" key={a.invocation} onClick={() => chooseAction(a.invocation)}>{a.invocation}</button>)}
        {!actions.length && <small>No commands installed for this scope.</small>}</div>}
      <div className="composer-tools"><button type="button" aria-expanded={commands} onClick={() => showCommands(!commands)}>Commands <ChevronDown size={12} /></button>
      <button type="button" aria-label="Choose native skills" aria-expanded={picker} onClick={() => setPicker(!picker)}>Skills</button>
      <small className="chip">{chat.scope ? 'Feature context' : 'Project context'}</small>
      {active
        ? <button type="button" disabled={busy} onClick={() => void submit(true)}>Cancel turn</button>
        : <button className="primary" title="Ctrl / ⌘ + Enter" disabled={!canSend}>{prepared?.manual ? 'Confirm manual review' : 'Send to ' + chat.agent}</button>}</div>
    </form> : <p className="hint">{chat.archived ? 'Archived conversation' : 'Conversation from a previous project agent'}</p>}
    {(error || readError) && <p role="alert">{error || readError}</p>}
  </>
}

export function AgentChat({ project, scope, settingsVersion, frameworks, openFeature, changed, initialRequest, consumed, navigation, reveal, configure, files, openDocument, feedbackTurn, reviewAction, openRevision }: ChatWorkflow & {
  project: Project; scope: string; settingsVersion: number; navigation: HTMLElement | null; reveal(): void; configure(): void
}) {
  const base = projectApi(project.id) + '/chats'
  const listUrl = base + '?scope=' + encodeURIComponent(scope)
  const [chats, setChats] = useState<Chat[]>([])
  const [selected, select] = useState('')
  const [title, setTitle] = useState('')
  const [error, setError] = useState('')
  const [creating, setCreating] = useState(false)
  const [loading, setLoading] = useState(true)
  const [settings, setSettings] = useState<Selection>()
  const [managing, setManaging] = useState(false)
  const [editing, setEditing] = useState(false)
  const [editTitle, setEditTitle] = useState('')
  const [stage, setStage] = useState('')
  const selectionVersion = useRef(0)
  const storageKey = 'chat:' + project.id + ':' + scope
  useEffect(() => {
    let alive = true
    api<Selection>(projectApi(project.id) + '/agent-settings?effective=1&scope=' + encodeURIComponent(scope))
      .then(value => { if (alive) setSettings(value) }).catch(e => { if (alive) setError(message(e)) })
    api<Chat[]>(listUrl).then(list => {
      if (!alive) return
      setChats(list)
      const last = localStorage.getItem(storageKey)
      select(list.find(c => c.id === last && (!initialRequest || (c.agent === project.agent && !c.archived)))?.id ??
        list.find(c => c.agent === project.agent && !c.archived)?.id ?? list[0]?.id ?? '')
    }).catch(e => { if (alive) setError(message(e)) }).finally(() => { if (alive) setLoading(false) })
    return () => { alive = false; ++selectionVersion.current }
  }, [listUrl, storageKey, settingsVersion])
  function choose(id: string) {
    ++selectionVersion.current
    select(id); setEditing(false); setManaging(false); localStorage.setItem(storageKey, id); reveal()
  }
  const chat = chats.find(c => c.id === selected)
  const openedFeedback = useRef<typeof feedbackTurn>(undefined)
  useEffect(() => {
    if (feedbackTurn && openedFeedback.current !== feedbackTurn && chats.some(c => c.id === feedbackTurn.chat)) {
      openedFeedback.current = feedbackTurn
      select(feedbackTurn.chat)
    }
  }, [feedbackTurn, chats])
  useEffect(() => {
    if (initialRequest && chat && (chat.archived || chat.agent !== project.agent)) {
      const writable = chats.find(c => !c.archived && c.agent === project.agent)
      if (writable) { select(writable.id); localStorage.setItem(storageKey, writable.id) }
    }
  }, [initialRequest, chat, chats, project.agent, storageKey])
  const framework = frameworks.find(f => f.features.some(item => item.key === scope))
  async function update(title: string, stage: string, archived: boolean) {
    if (!chat) return
    try {
      const patch = await api<Partial<Chat>>(base + '/' + chat.id, 'PATCH', { title, stage, archived })
      setChats(list => list.map(c => c.id === chat.id ? { ...c, ...patch } : c))
      setEditing(false); setError('')
    } catch (e) { setError(message(e)) }
  }
  return <div className="agent-chat">
    {navigation && createPortal(<div className="nav-group" aria-label="Conversations">
      <div className="group-label">Conversations</div>
      {chats.map(c => <button key={c.id} data-chat={c.id} aria-current={c.id === selected || undefined}
        className={'nav-row ' + (c.id === selected ? 'active' : '')} onClick={() => choose(c.id)}>
        <MessageSquare /><span>{c.title}</span>{c.archived || c.agent !== project.agent ? <small>{c.archived ? 'Archived' : c.agent}</small> : null}</button>)}
      <button className="nav-row" onClick={() => { setManaging(true); reveal() }}><Plus />New conversation</button>
    </div>, navigation)}
    <header className="pane-heading"><MessageSquare /><h2 title={chat?.title}>{chat?.title ?? (scope ? 'Feature chat' : 'Project chat')}</h2>
    {chat && chat.agent === project.agent && <button className="model-picker" title="Configure model and reasoning effort" onClick={configure}>
      {settings ? (settings.model || 'Native model') + ' · ' + (settings.effort || 'Native effort') : 'Model settings'} <ChevronDown size={12} /></button>}
    <button className="icon-btn" aria-label="Manage conversations" title="Manage conversations" aria-expanded={managing}
      onClick={() => setManaging(!managing)}><Settings2 /></button>
    </header>
    {(managing || (!loading && !chat)) && <div className="chat-management"><form className="new-chat" onSubmit={async e => {
      e.preventDefault()
      const version = selectionVersion.current
      setCreating(true)
      try {
        const chat = await api<Chat>(listUrl, 'POST', { title: title.trim() || 'Conversation ' + (chats.length + 1) })
        setChats(list => [...list, chat])
        if (version === selectionVersion.current) choose(chat.id)
        setTitle(''); setError('')
      } catch (err) { setError(message(err)) }
      finally { setCreating(false) }
    }}>
      <input aria-label="New conversation name" placeholder="Conversation name" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} />
      <button disabled={creating || loading}>New chat</button>
    </form>
    {chat && chat.agent === project.agent && <>
      <div><button onClick={() => { setEditTitle(chat.title); setStage(chat.stage); setEditing(!editing) }}>Edit conversation</button>
        <button onClick={() => void update(chat.title, chat.stage, !chat.archived)}>{chat.archived ? 'Restore chat' : 'Archive chat'}</button></div>
      {editing && <form onSubmit={e => { e.preventDefault(); void update(editTitle, stage, !!chat.archived) }}>
        <label>Conversation title<input required maxLength={120} value={editTitle} onChange={e => setEditTitle(e.target.value)} /></label>
        <label>Workflow stage<input maxLength={120} value={stage} onChange={e => setStage(e.target.value)} /></label>
        <button>Save conversation</button></form>}
      </>}</div>}
    {error && <p role="alert">{error}</p>}
    {chat && <div className="conversation" inert={creating} aria-busy={creating}>
      <Conversation key={selected} base={base + '/' + selected} chat={chat} current={chat.agent === project.agent}
        files={files} openDocument={openDocument} feedbackTurn={feedbackTurn} reviewAction={reviewAction} openRevision={openRevision}
        framework={framework} feature={framework?.features.find(f => f.key === scope)} openFeature={openFeature} changed={changed}
        frameworks={frameworks} initialRequest={initialRequest} consumed={consumed}
        actions={frameworks.filter(f => !scope || f.features.some(item => item.key === scope)).flatMap(f => f.actions.filter(a => (a.scope === 'feature') === !!scope))} />
    </div>}
  </div>
}
