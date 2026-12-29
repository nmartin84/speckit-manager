import { ArrowRight, ArrowUp, ArrowUpRight, Check, ChevronDown, ChevronLeft, ChevronRight, FileText, Link2, MessageSquare, Plus, Settings2, Sparkles, SquareSlash, X } from 'lucide-react'
import { createPortal, flushSync } from 'react-dom'
import { Fragment, useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type SetStateAction } from 'react'
import type { TaskThreads } from './task-threads'
import { Dialog } from './Dialog'
import { api, message, projectApi, type Project } from './api'
import { ChatMessage } from './ChatMessage'
import { ConversationPicker } from './ConversationPicker'
import { TurnActivity } from './TurnActivity'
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

function UserMessage({ prompt, sentAt, imageBase, imageCount = 0, imageStart = 0 }: {
  prompt: string; sentAt?: string | null; imageBase: string; imageCount?: number; imageStart?: number
}) {
  return <>
    <div className="speaker"><span aria-hidden="true">Y</span><b>You</b>
      {sentAt && <time dateTime={sentAt} title={new Date(sentAt).toLocaleString()}>{new Date(sentAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}</time>}</div>
    {prompt.trim() && <ChatMessage source={prompt} user />}
    {!!imageCount && <div className="chat-images">{Array.from({ length: imageCount }, (_, index) => {
      const src = imageBase + (imageStart + index)
      return <a key={index} href={src} target="_blank" rel="noreferrer"><img loading="lazy" src={src} alt={'View attached image ' + (index + 1)} /></a>
    })}</div>}
  </>
}

function TurnReply({ turn, imageBase }: { turn: Turn; imageBase: string }) {
  const messages = turn.followUps ?? []
  const first = turn.reply.slice(0, messages[0]?.replyOffset)
  return <>
    {first && <ChatMessage source={first} />}
    {messages.map((message, index) => {
      const reply = turn.reply.slice(message.replyOffset, messages[index + 1]?.replyOffset)
      return <Fragment key={index}>
        <UserMessage {...message} imageBase={imageBase} />
        {reply && <>
          <div className="speaker"><span aria-hidden="true"><Sparkles size={13} /></span><b>{turn.agent}</b></div>
          <ChatMessage source={reply} />
        </>}
      </Fragment>
    })}
  </>
}

export type PreparedRequest = { id: string; workflow: string; framework: string; prompt: string; origin?: string; manual?: boolean; command?: string; menuCommand?: boolean; skipped?: boolean; skillBindings?: SkillBinding[] }
type ChatWorkflow = {
  threads: TaskThreads; railAction?: HTMLElement | null; reveal?(): void; visible?: boolean
  framework?: NativeFramework; feature?: Feature; openFeature(scope: string, request?: PreparedRequest): void; changed(): void
  initialRequest?: PreparedRequest; consumed(): void; frameworks: NativeFramework[]
  files: string[]; openDocument(path: string): void
  feedbackTurn?: { chat: string; turn: string }; reviewAction?: { file: string; status: string }; openRevision?(path: string): void
}
type Draft = {
  text: string; images: { id: string; file: File }[]; bindings: SkillBinding[]
  prepared?: Omit<PreparedRequest, 'prompt'>
}
const blank: Draft = { text: '', images: [], bindings: [] }

function TaskExcerpt({ id, threads }: { id: string; threads: TaskThreads }) {
  const [expanded, setExpanded] = useState(true)
  const task = threads.tasks.find(t => t.id === id)
  return <div className="task-excerpt">
    <div><button type="button" disabled={!threads.file} title={threads.file} onClick={() => threads.locate(id)}>
      <Link2 />tasks.md · {id}<ArrowUpRight />
    </button>
    <button className="icon-btn" aria-label={expanded ? 'Collapse task excerpt' : 'Expand task excerpt'}
      aria-expanded={expanded} onClick={() => setExpanded(!expanded)}><ChevronDown /></button></div>
    {expanded && <p>{task ? task.text.split(/(`[^`]+`)/).map((part, i) => i % 2 ? <code key={i}>{part.slice(1,-1)}</code> : part)
      : threads.loading ? 'Loading task…' : 'Task unavailable. Check the saved task list for a missing or duplicate ID.'}</p>}
  </div>
}

function Conversation({ base, chat, current, actions, framework, feature, openFeature, changed, initialRequest, consumed, frameworks, files, openDocument, feedbackTurn, reviewAction, openRevision,
  threads, railAction, reveal, visible = true, draftState, changeDraft, modelPicker }: ChatWorkflow & {
  actions: NativeAction[]; base: string; chat: Chat; current: boolean; modelPicker: ReactNode
  draftState: Draft; changeDraft(change: (old: Draft) => Draft): void
}) {
  const [turns, setTurns] = useState<Turn[]>([])
  const { text: draft, bindings, images, prepared } = draftState
  function field<K extends keyof Draft>(key: K) {
    return (next: SetStateAction<Draft[K]>) => changeDraft(old => ({
      ...old, [key]: typeof next === 'function' ? next(old[key]) : next,
    }))
  }
  const setDraft = field('text'), setBindings = field('bindings'), setImages = field('images'), setPrepared = field('prepared')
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
  const firstLoad = useRef(true)
  const readVersion = useRef(0)
  const loadHistory = useCallback(async () => {
    const version = ++readVersion.current
    try {
      const history = await api<Turn[]>(base)
      if (version === readVersion.current) { setTurns(history); setLoaded(true); setReadError('') }
    } catch (e) { if (version === readVersion.current) setReadError(message(e)) }
  }, [base])
  useEffect(() => {
    if (!visible) return
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      await loadHistory()
      if (alive) timer = setTimeout(poll, 1000)
    }
    void poll()
    return () => { alive = false; ++readVersion.current; clearTimeout(timer) }
  }, [loadHistory, revision, visible])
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
  useLayoutEffect(() => {
    if (chat.taskId && loaded && firstLoad.current && transcript.current) {
      firstLoad.current = false
      transcript.current.scrollTop = transcript.current.scrollHeight
    }
  }, [chat.taskId, loaded])
  const followTurn = useRef(true)
  const wasRunning = useRef(false)
  const locatedTurn = useRef<typeof feedbackTurn>(undefined)
  useLayoutEffect(() => {
    const pane = transcript.current!
    let height = pane.clientHeight
    // Expanding guidance should keep the last line in view for readers already at the bottom.
    const observer = new ResizeObserver(() => {
      if (pane.clientHeight < height && pane.scrollHeight - height - pane.scrollTop <= 1) {
        pane.scrollTop = pane.scrollHeight
      }
      height = pane.clientHeight
    })
    observer.observe(pane)
    return () => observer.disconnect()
  }, [])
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
    if (wasRunning.current && !active && chat.scope) changed()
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
  const suggestedStage = current && !chat.archived && !reviewAction ? next?.id : undefined
  useLayoutEffect(() => {
    threads.setSuggestedStage(suggestedStage)
    return () => threads.setSuggestedStage(undefined)
  }, [suggestedStage, threads.setSuggestedStage])
  useLayoutEffect(() => {
    if (chat.taskId) threads.setPin(chat.taskId)
    return () => threads.setPin(undefined)
  }, [chat.taskId, threads.setPin])
  function prepare(stage: GuidedStage) {
    if (!stage.prompt || !framework || !guidance) return
    const request = { id: stage.id, workflow: guidance.workflow, framework: framework.name, manual: stage.manual, command: stage.command, skipped: stage.state === 'skipped' }
    if (stage.scope === 'project') {
      openFeature('', { ...request, prompt: stage.prompt, origin: feature?.key, skillBindings:stage.skillBindings })
      return
    }
    reveal?.()
    setPrepared(request)
    setBindings(stage.skillBindings ?? [])
    setDraft(stage.prompt + (!prepared && draft.trim() ? '\n' + draft : ''))
    composer.current?.focus()
    setError('')
  }
  function actionButton(stage: GuidedStage) {
    const prefix = stage.retry ? 'Retry · ' : stage.stale ? 'Regenerate · ' : ''
    const label = stage.resume ? 'Resume implementation' : prefix + stage.label
    return <button type="button" className="primary" title={stage.reason}
      disabled={busy || !!active} onClick={() => prepare(stage)}>{label}<ArrowRight aria-hidden="true" /></button>
  }
  const [cancelling, setCancelling] = useState(false)
  const unavailable = active && (active.followUpUnavailable || (prepared || action || bindings.length
    ? 'Send commands, stages and skills in a separate turn.' : undefined))
  const canSend = loaded && !busy && !cancelling && !unavailable && !workflowChanged && !skipped &&
    (!chat.taskId || !!active || threads.tasks.some(t => t.id === chat.taskId)) && !!(draft.trim() || images.length)
  async function cancelTurn() {
    if (!active || cancelling) return
    setCancelling(true)
    setError('')
    try {
      await api(base + '/cancel', 'POST', { turn: active.id })
      await loadHistory()
    } catch (e) { setError(message(e)) }
    finally { setCancelling(false); refresh(r => r + 1) }
  }
  async function submit() {
    if (submitting.current || !canSend) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      const attachments = images.length ? await Promise.all(images.map(image => encodeImage(image.file))) : undefined
      if (active) await api(base + '/follow-up', 'POST', { turn: active.id, prompt: draft, images: attachments })
      else {
        const action = prepared?.menuCommand ? { id: prepared.id, framework: prepared.framework, expectedWorkflow: prepared.workflow } : prepared
        await api(base + '/turns', 'POST', { prompt: draft, action, images: attachments, skills:bindings.filter(s => mentionsSkill(draft,s.name,chat.agent)) })
        changed()
      }
      setBindings(old => old === bindings ? [] : old)
      if (images.length) setImages(list => list.filter(item => !images.includes(item)))
      followTurn.current = true
      wasRunning.current = true
      setDraft(value => value === draft ? '' : value)
      setPrepared(value => value === prepared ? undefined : value)
      await loadHistory()
    } catch (e) { setError(message(e)) }
    finally { submitting.current = false; setBusy(false); refresh(r => r + 1) }
  }
  const primaryStep = reviewAction && openRevision ? <button className="primary" onClick={() => openRevision(reviewAction.file)}>
    {reviewAction.status === 'Needs re-review' ? 'View revision' : 'Open document review'}
    <ArrowRight aria-hidden="true" />
  </button> : next && actionButton(next)
  return <>
    {current && !chat.archived && railAction && createPortal(primaryStep, railAction)}
    {chat.taskId && <TaskExcerpt id={chat.taskId} threads={threads} />}
    <div className="turns" ref={transcript} onScroll={e => {
      const pane = e.currentTarget
      followTurn.current = pane.scrollHeight - pane.clientHeight - pane.scrollTop < 40
    }}>
      {turns.map(turn => <section className="turn" key={turn.id} id={'turn-' + turn.id}>
        <UserMessage prompt={turn.prompt} sentAt={turn.startedAt} imageCount={turn.imageCount} imageBase={base + '/turns/' + turn.id + '/images/'} />
        <div className="speaker"><span aria-hidden="true"><Sparkles size={13} /></span>
          <b>{turn.mode === 'Manual review' ? 'Review recorded' : turn.agent}</b><em data-status={turn.status}>{turn.status === 'complete' ? 'completed' : turn.status}</em></div>
        <small>{(turn.mode === 'Manual review' ? [turn.mode,turn.stage] :
          [turn.model || 'Native model', turn.effort || 'Native effort', turn.mode, turn.stage]).filter(Boolean).join(' · ')}</small>
        {turn.workflow && <small title={turn.workflow}>Workflow · {turn.deletedWorkflowLabel ? turn.deletedWorkflowLabel + ' (deleted)' :
          frameworks.flatMap(f => f.workflows ?? []).find(w => w.id === turn.workflow)?.label ?? turn.workflow}</small>}
        <TurnReply turn={turn} imageBase={base + '/turns/' + turn.id + '/images/'} />
        {chat.taskId && [...new Set(turn.reply.match(/\bT\d+\b/g))].filter(id =>
          id !== chat.taskId && threads.tasks.some(task => task.id === id)).map(id =>
          <button key={id} className="related-task" onClick={() => threads.locate(id)}>
            <Link2 />Related task · {id}<ArrowUpRight />
          </button>)}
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
        {turn.events.filter(e => typeof e !== 'string' && 'operation' in e).map(e =>
          e.operation !== 'deleted' && files.includes(e.path) ? <div className="file-event" key={e.operation + e.path}>
            <strong><FileText size={14} /> Document {e.operation}</strong><code>{e.path}</code>
            <button onClick={() => openDocument(e.path)}>Open document →</button></div> :
            <small key={e.operation + e.path}>File {e.operation} · {e.path}</small>)}
        <TurnActivity turn={turn} />
        {current && turn.requests?.map(request => <RequestControl key={request.id} request={request} answer={async answer => {
          try { await api(base + '/answer', 'POST', { turn: turn.id, request: request.id, answer }); await loadHistory(); setError('') }
          catch (e) { setError(message(e)) }
        }} />)}
      </section>)}
      {loaded && !turns.length && (chat.taskId ? <div className="task-starters"><strong>Ask about {chat.taskId}</strong>
        {current && !chat.archived && !draft && !prepared && ['What should I verify?', 'Which files are involved?'].map(prompt =>
          <button key={prompt} onClick={() => { setDraft(prompt); composer.current?.focus() }}>{prompt}<ArrowUpRight /></button>)}
      </div> : <p className="chat-empty">No messages in this conversation yet.</p>)}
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
      {unavailable && <small role="status">{unavailable}</small>}
      <textarea ref={composer} placeholder={active ? 'Send a follow-up to ' + chat.agent : !chat.scope ? 'Ask about this project…' : chat.taskId ? 'Reply to ' + chat.agent + '…' : 'Ask a question, paste an image, or enter a workflow command'} aria-label={chat.scope ? 'Message' : 'Project message'} rows={prepared && !prepared.menuCommand ? 6 : 2} maxLength={32000} value={draft}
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
        onKeyDown={e => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229 ||
              e.shiftKey || e.ctrlKey || e.metaKey || e.altKey) return
          e.preventDefault()
          if (!e.repeat) void submit()
        }} onChange={e => {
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
      <div className="composer-tools"><button type="button" aria-label="Commands" title="Commands" aria-expanded={commands} onClick={() => showCommands(!commands)}><SquareSlash /></button>
      <button type="button" title="Choose native skills" aria-label="Choose native skills" aria-expanded={picker} onClick={() => setPicker(!picker)}><Sparkles /></button>
      {modelPicker}
      {active && <button type="button" disabled={cancelling} onClick={() => void cancelTurn()}>Cancel turn</button>}
      <button type="submit" className="primary" title="Enter to send · Shift+Enter for a new line" disabled={!canSend}
        aria-label={prepared?.manual ? 'Confirm manual review' : 'Send to ' + chat.agent}>
        {prepared?.manual ? 'Confirm manual review' : <ArrowUp />}</button></div>
    </form> : <p className="hint">{chat.archived ? 'Archived conversation' : 'Conversation from a previous project agent'}</p>}
    {(error || readError) && <p role="alert">{error || readError}</p>}
  </>
}

export function AgentChat({ project, scope, settingsVersion, frameworks, openFeature, changed, initialRequest, consumed, reveal, configure, files, openDocument, feedbackTurn, reviewAction, openRevision, threads, railAction, visible }: ChatWorkflow & {
  project: Project; scope: string; settingsVersion: number; configure(): void
}) {
  const base = projectApi(project.id) + '/chats'
  const listUrl = base + '?scope=' + encodeURIComponent(scope)
  const [chats, setChats] = useState<Chat[]>([])
  const [selected, select] = useState('')
  const [drafts, setDrafts] = useState<Record<string, Draft>>({})
  const [pickingTask, setPickingTask] = useState(false)
  const [title, setTitle] = useState<string>()
  const [createError, setCreateError] = useState('')
  const newButton = useRef<HTMLButtonElement>(null)
  const nameInput = useRef<HTMLInputElement>(null)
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
    setTitle(undefined); setCreateError('')
    select(id); setPickingTask(false); setEditing(false); setManaging(false); localStorage.setItem(storageKey, id); reveal?.()
  }
  function startChat() {
    flushSync(() => {
      setManaging(false)
      setTitle(value => value ?? '')
    })
    nameInput.current?.focus()
  }
  function cancelChat() {
    if (creating) return
    setTitle(undefined); setCreateError('')
    newButton.current?.focus()
  }
  async function createChat() {
    const name = title?.trim()
    if (!name || creating || loading) return
    const version = selectionVersion.current
    setCreating(true); setCreateError('')
    try {
      const created = await api<Chat>(listUrl, 'POST', { title: name })
      setChats(list => [created, ...list])
      if (version === selectionVersion.current) { choose(created.id); setError('') }
    } catch (err) {
      if (version === selectionVersion.current) {
        setCreateError(message(err))
        nameInput.current?.focus()
      }
    } finally { setCreating(false) }
  }
  const chat = chats.find(c => c.id === selected)
  async function discuss(taskId: string) {
    if (creating || loading) return
    const version = ++selectionVersion.current
    setError(''); setPickingTask(false)
    const existing = chats.find(c => c.taskId === taskId && c.agent === project.agent && !c.archived)
    if (existing) { choose(existing.id); return }
    setCreating(true)
    try {
      const created = await api<Chat>(listUrl, 'POST', { taskId })
      setChats(list => [created, ...list.filter(c => c.id !== created.id)])
      if (version === selectionVersion.current) choose(created.id)
    } catch (err) {
      if (version === selectionVersion.current) { setError(message(err)); reveal?.() }
    } finally { setCreating(false) }
  }
  const taskIndex = threads.tasks.findIndex(t => t.id === chat?.taskId)
  function moveTask(offset: number) {
    const task = threads.tasks[taskIndex + offset]
    if (task) void discuss(task.id)
  }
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
  const headingId = useId()
  const modelPicker = chat && chat.agent === project.agent && <button type="button" className="model-picker" title="Configure model and reasoning effort" onClick={configure}>
    {settings ? (settings.model || 'Native model') + ' · ' + (settings.effort || 'Native effort') : 'Model settings'} <ChevronDown size={12} /></button>
  const add = <button ref={newButton} className="icon-btn" aria-label={scope ? 'New conversation' : 'New project conversation'}
    title="New conversation" disabled={creating || loading} onClick={startChat}><Plus /></button>
  const naming = title !== undefined && <form className="new-chat" onSubmit={e => { e.preventDefault(); void createChat() }}
        onKeyDown={e => {
          if (e.nativeEvent.isComposing || e.nativeEvent.keyCode === 229) return
          if (e.key === 'Escape') { e.preventDefault(); cancelChat() }
        }}>
        <MessageSquare aria-hidden="true" />
        <input ref={nameInput} aria-label="New conversation name" autoComplete="off" enterKeyHint="done"
          maxLength={120} readOnly={creating} value={title} onChange={e => { setTitle(e.target.value); setCreateError('') }} />
        <button type="submit" className="icon-btn" aria-label="Create conversation" title="Create conversation (Enter)"
          disabled={creating || !title.trim()}><Check /></button>
        <button type="button" className="icon-btn" aria-label="Cancel new conversation" title="Cancel (Escape)"
          disabled={creating} onClick={cancelChat}><X /></button>
        {createError && <span role="alert">{createError}</span>}
      </form>
  return <div className="agent-chat margin-chat">
    <header className="pane-heading">
      <ConversationPicker id={headingId} context={scope ? 'Feature' : 'Project'} chats={chats} current={chat} agent={project.agent}
        loading={loading} disabled={creating} choose={choose} />
      {scope && chat?.taskId && <>
        <button className="icon-btn" title="Previous task" aria-label="Previous task" disabled={creating || taskIndex <= 0} onClick={() => moveTask(-1)}><ChevronLeft /></button>
        <button className="icon-btn" title="Next task" aria-label="Next task" disabled={creating || taskIndex < 0 || taskIndex >= threads.tasks.length - 1} onClick={() => moveTask(1)}><ChevronRight /></button>
      </>}
      {add}
      <button className="icon-btn" aria-label="Manage conversations" title="Manage conversations" aria-expanded={managing}
        onClick={() => setManaging(!managing)}><Settings2 /></button>
    </header>
    {naming}
    {pickingTask && <Dialog title="Task discussions" close={() => setPickingTask(false)}>
      <div className="task-picker">{threads.tasks.map(task => <button key={task.id} aria-current={task.id === chat?.taskId || undefined}
        onClick={() => void discuss(task.id)}><code>{task.id}</code>{task.text}</button>)}
        {!threads.tasks.length && <p>No uniquely numbered tasks in the saved task list.</p>}</div>
    </Dialog>}
    {(managing || (!loading && !chat)) && <div className="chat-management">
    <button disabled={creating || loading} onClick={startChat}><Plus />New chat</button>
    {threads.tasks.length > 0 && <button disabled={creating || loading}
      aria-haspopup="dialog" onClick={() => setPickingTask(true)}>Task discussions</button>}
    {chat && chat.agent === project.agent && <>
      <div><button onClick={() => { setEditTitle(chat.title); setStage(chat.stage); setEditing(!editing) }}>Edit conversation</button>
        <button onClick={() => void update(chat.title, chat.stage, !chat.archived)}>{chat.archived ? 'Restore chat' : 'Archive chat'}</button></div>
      {editing && <form onSubmit={e => { e.preventDefault(); void update(editTitle, stage, !!chat.archived) }}>
        <label>Conversation title<input required maxLength={120} value={editTitle} onChange={e => setEditTitle(e.target.value)} /></label>
        <label>Workflow stage<input maxLength={120} value={stage} onChange={e => setStage(e.target.value)} /></label>
        <button>Save conversation</button></form>}
      </>}</div>}
    {error && <p role="alert">{error}</p>}
    {chat && <div className="conversation" role="group" aria-labelledby={headingId + '-title'} inert={creating} aria-busy={creating}>
      <Conversation key={selected} base={base + '/' + selected} chat={chat} current={chat.agent === project.agent}
        draftState={drafts[selected] ?? blank} changeDraft={change => setDrafts(old => ({ ...old, [selected]: change(old[selected] ?? blank) }))}
        threads={threads} railAction={railAction} reveal={reveal} modelPicker={modelPicker} visible={visible}
        files={files} openDocument={openDocument} feedbackTurn={feedbackTurn} reviewAction={reviewAction} openRevision={openRevision}
        framework={framework} feature={framework?.features.find(f => f.key === scope)} openFeature={openFeature} changed={changed}
        frameworks={frameworks} initialRequest={initialRequest} consumed={consumed}
        actions={frameworks.filter(f => !scope || f.features.some(item => item.key === scope)).flatMap(f => f.actions.filter(a => (a.scope === 'feature') === !!scope))} />
    </div>}
  </div>
}
