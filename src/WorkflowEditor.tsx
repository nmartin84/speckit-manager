import { useEffect, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import type { NativeFramework, WorkflowDeletion, WorkflowOption, WorkflowStage, WorkflowTemplate } from '../shared/workspace'
import { Dialog } from './Dialog'
import { api, message, projectApi } from './api'
import { newClientId } from './client-id'
import type { SkillCatalog } from '../shared/skills'

function newStage(): WorkflowStage {
  return { id: newClientId(), label: 'New stage', description: '', enabled: true, optional: false, kind: 'prompt',
    scope: 'feature', command: '', instruction: '', readOnly: true, needs: [], inputs: [], outputs: [], next: [],
    validation: 'none', completion: 'submission' }
}

export function WorkflowEditor({ project, framework, source, versions, builtins, assignment, assigning, published, deleted }: {
  project: string; framework: NativeFramework; source?: WorkflowOption; versions: ReactNode; builtins: WorkflowOption[]; assignment: ReactNode; assigning: boolean
  published(option: WorkflowOption): void
  deleted(option: WorkflowOption): void
}) {
  const [editing, setDraft] = useState<WorkflowTemplate>()
  const [view, setView] = useState<{ id: string; definition: WorkflowTemplate }>()
  const draft = editing ?? (view?.id === source?.id ? view?.definition : undefined)
  const [parent, setParent] = useState('')
  const [selected, select] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [removal, setRemoval] = useState<WorkflowDeletion & { option: WorkflowOption }>()
  const [skills,setSkills] = useState<SkillCatalog>()
  useEffect(() => {
    if (!editing) return
    let active = true
    api<SkillCatalog>('/api/skills/catalog').then(result => { if (active) setSkills(result) }).catch(e => { if (active) setError(message(e)) })
    return () => { active = false }
  },[!!editing,project])
  const stage = draft?.stages.find(s => s.id === selected) ?? draft?.stages[0]
  const request = <T,>(body: Record<string,unknown>) => api<T>(projectApi(project) + '/workflows', 'POST', {
    framework: framework.name, scope: '', ...body,
  })
  useEffect(() => {
    let alive = true
    if (source) {
      request<WorkflowTemplate>({ operation: 'export', workflow: source.id }).then(definition => {
        if (alive) setView({ id: source.id, definition })
      }).catch(e => { if (alive) setError(message(e)) })
    }
    return () => { alive = false }
  }, [source?.id, framework.name, project])
  async function run(fn: () => Promise<void>) {
    setBusy(true); setError('')
    try { await fn() } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  function open(def: WorkflowTemplate, base = '') {
    setDraft(def); setParent(base); select(def.stages[0]?.id ?? ''); setError('')
  }
  function update(change: Partial<WorkflowStage>) {
    if (draft) setDraft({ ...draft, stages: draft.stages.map(s => s.id === stage?.id ? { ...s, ...change } : s) })
  }
  function move(id: string, offset: number) {
    if (!draft) return
    const stages = [...draft.stages]
    const index = stages.findIndex(s => s.id === id)
    const [moved] = stages.splice(index, 1)
    stages.splice(index + offset, 0, moved)
    setDraft({ ...draft, stages })
  }
  function download(def: WorkflowTemplate) {
    const url = URL.createObjectURL(new Blob([JSON.stringify(def, null, 2)], { type: 'application/json' }))
    const link = document.createElement('a')
    link.href = url; link.download = (def.name.replace(/[^\w-]+/g, '-') || 'workflow') + '.json'
    link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
  const actions = framework.actions.filter(a => a.scope === stage?.scope)
  function definitionForExport() {
    if (!draft) throw new Error('Choose a workflow version.')
    const clean = (rows: string[]) => rows.map(r => r.trim()).filter(Boolean)
    return { ...draft, stages: draft.stages.map(s => ({ ...s, inputs: clean(s.inputs), outputs: clean(s.outputs) })) }
  }
  function closeRemoval() {
    if (!busy) { setRemoval(undefined); setError('') }
  }
  return <fieldset className="workflow-editor" disabled={busy || assigning} aria-label="Workflow builder">
    {removal && <Dialog title="Delete workflow" close={closeRemoval}>
      <div className="workflow-removal">
        <p>{framework.name} · Workflow {removal.option.template?.slice(0, 8)}</p>
        {removal.assignments.length ? <>
          <p>Choose another workflow for each assignment before deleting this workflow.</p>
          <ul>{removal.assignments.map((assignment, i) => <li key={i}>{assignment}</li>)}</ul>
          <button onClick={closeRemoval}>Close</button>
        </> : <>
          <p>This permanently deletes the following {removal.versions.length === 1 ? 'version' : 'versions'} and saved stage progress from this project.</p>
          <ul>{removal.versions.map(v => <li key={v.id}>{v.label}</li>)}</ul>
          <p>Repository files and chat history will stay intact. This action cannot be undone.</p>
          {error && <p role="alert">{error}</p>}
          <div className="editor-tools">
            <button onClick={closeRemoval}>Cancel</button>
            <button className="delete-workflow" onClick={() => void run(async () => {
              await request({ operation: 'delete', workflow: removal.option.id, token: removal.token })
              setRemoval(undefined); select(''); deleted(removal.option)
            })}>Confirm deletion</button>
          </div>
        </>}
      </div>
    </Dialog>}
    <div className="workflow-builder"><div className="page-card">
      <h2>Workflow definition</h2><p>{framework.name} · {editing ? (parent ? 'Draft from ' + source?.label : 'Unpublished draft') : 'Published version'}</p>
      <fieldset disabled={!!editing}>{versions}</fieldset>
      <div className="editor-tools">
        {!editing && <><button onClick={() => open({ name: '', framework: framework.name, stages: [newStage()] })}>New workflow</button>
          <button disabled={!draft} onClick={() => draft && open({ ...draft, name: draft.name + ' copy' })}>Duplicate selected version</button>
          {source?.template && <button disabled={!draft} onClick={() => draft && open(draft, source.id)}>Edit selected version</button>}</>}
        <button disabled={!draft} onClick={() => download(definitionForExport())}>Export JSON</button>
        {!editing && source?.template && <button className="delete-workflow" disabled={!draft} onClick={() => void run(async () => {
          const preview = await request<WorkflowDeletion>({ operation: 'previewDelete', workflow: source.id })
          setRemoval({ ...preview, option: source })
        })}><Trash2 aria-hidden="true" />Delete workflow</button>}
      </div>
      <label>Import workflow JSON<input type="file" disabled={!!editing} accept=".json,application/json" onChange={e => {
        const file = e.target.files?.[0]; e.target.value = ''
        if (file) void run(async () => open(await request({ operation: 'import', definition: JSON.parse(await file.text()) })))
      }} /></label>
      {!editing && !removal && error && <p role="alert">{error}</p>}
      {draft && <>
        <label>Workflow name<input value={draft.name} readOnly={!editing} maxLength={120} onChange={e => setDraft({ ...draft, name: e.target.value })} /></label>
        <h3>Stages</h3><ol aria-label="Stages in display order">{draft.stages.map((s, index) => <li key={s.id}>
          <button className="stage-row" aria-label={s.label || 'Untitled stage'} aria-pressed={stage?.id === s.id} onClick={() => select(s.id)}>
            <span>{index + 1}</span><span><strong>{s.label || 'Untitled stage'}</strong><small>{s.kind === 'command' ?
              framework.actions.find(a => a.id === s.command)?.invocation || 'Choose command' : s.instruction || (s.kind === 'artifact' ? 'Artifact checkpoint' : s.kind === 'review' ? 'Manual review' : 'Reusable prompt')}</small></span>
            <span className="chip">{!s.enabled ? 'Disabled' : s.optional ? 'Optional' : 'Required'}</span></button>
          {editing && <><button title={'Move ' + s.label + ' up'} aria-label={'Move ' + s.label + ' up'} disabled={!index} onClick={() => move(s.id, -1)}><ChevronUp /></button>
            <button title={'Move ' + s.label + ' down'} aria-label={'Move ' + s.label + ' down'} disabled={index === draft.stages.length - 1} onClick={() => move(s.id, 1)}><ChevronDown /></button></>}
        </li>)}</ol>
        {editing && <div className="editor-tools"><button onClick={() => { const s = newStage(); setDraft({ ...draft, stages: [...draft.stages,s] }); select(s.id) }}>Add stage</button>
          <button className="primary" onClick={() => void run(async () => {
            const option = await request<WorkflowOption>({ operation: 'publish', definition: definitionForExport(), parent })
            published(option); setDraft(undefined)
          })}>Publish version</button>
          <button onClick={() => { setDraft(undefined); select(view?.definition.stages[0]?.id ?? ''); setError('') }}>Cancel editing</button></div>}
      </>}
      {editing && error && <p role="alert">{error}</p>}
    </div><div>
      {draft && stage && <section className="page-card" key={stage.id} aria-label="Stage settings"><h2>Stage properties</h2>
        <fieldset disabled={!editing}>
        <label>Stage name<input value={stage.label} maxLength={120} onChange={e => update({ label: e.target.value })} /></label>
        <label>Description<textarea value={stage.description} onChange={e => update({ description: e.target.value })} /></label>
        <div className="editor-tools">
          <label className="check"><input type="checkbox" checked={stage.enabled} onChange={e => update({ enabled: e.target.checked })} />Enabled</label>
          <label className="check"><input type="checkbox" checked={!stage.optional} onChange={e => update({ optional: !e.target.checked })} />Required</label>
        </div>
        <label>Stage scope<select aria-label="Stage scope" value={stage.scope} onChange={e => update({ scope: e.target.value as WorkflowStage['scope'], command: '' })}>
          <option value="feature">Feature</option><option value="project">Project</option></select></label>
        <label>Execution type<select aria-label="Execution type" value={stage.kind} onChange={e => update({ kind: e.target.value as WorkflowStage['kind'],
          completion: e.target.value === 'artifact' ? 'artifacts' : 'submission', command: '', instruction: '' })}>
          <option value="command">Framework command</option><option value="prompt">Reusable prompt</option>
          <option value="review">Manual review</option><option value="artifact">Artifact checkpoint</option></select></label>
        {stage.kind === 'command' && <label>Framework command<select aria-label="Framework command" value={stage.command} onChange={e => {
          const action = actions.find(a => a.id === e.target.value)
          update({ command: e.target.value, inputs: action?.requires ?? [], outputs: action?.produces ?? [], validation: 'framework' })
        }}>
          <option value="">Choose an installed command</option>{actions.map(a => <option key={a.id} value={a.id}>{a.invocation}</option>)}</select></label>}
        {['prompt','review'].includes(stage.kind) && <label>{stage.kind === 'prompt' ? 'Reusable prompt' : 'Review confirmation text'}
          <textarea aria-label={stage.kind === 'prompt' ? 'Reusable prompt' : 'Review confirmation text'}
            rows={4} value={stage.instruction} onChange={e => update({ instruction: e.target.value })} /></label>}
        {stage.kind === 'prompt' && <label className="check"><input type="checkbox" checked={stage.readOnly}
          onChange={e => update({ readOnly: e.target.checked })} />Read-only tools</label>}
        <details><summary>Stage skills ({stage.skills?.length ?? 0})</summary>
          {(stage.skills ?? []).map((ref,i) => <div className="editor-tools" key={i}><span>{ref.name}</span>
            <select aria-label={'Requirement for ' + ref.name} value={ref.level} onChange={e => update({ skills:stage.skills!.map((r,j) => i === j ? { ...r,level:e.target.value as typeof ref.level } : r) })}>
              <option value="required">Required</option><option value="recommended">Recommended</option></select>
            <button onClick={() => update({ skills:stage.skills!.filter((_,j) => j !== i) })}>Remove reference</button></div>)}
          <label>Add skill<select value="" onChange={e => {
            const pkg = skills?.packages.find(p => p.id === e.target.value)
            const rev = skills?.revisions.find(r => r.packageId === pkg?.id && r.id === pkg.latest)
            if (rev) update({ skills:[...(stage.skills ?? []),{ packageId:rev.packageId,name:rev.name,source:rev.source.locator,level:'required' }] })
          }}><option value="">Choose a package</option>{skills?.packages.filter(p => !p.removed && (!p.project || p.project === project) && !stage.skills?.some(s => s.packageId === p.id)).map(p =>
            <option key={p.id} value={p.id}>{skills.revisions.find(r => r.packageId === p.id && r.id === p.latest)?.name} · {p.id.slice(0,8)}</option>)}</select></label>
          <label>Skill invocation instructions<textarea maxLength={4000} value={stage.skillInstructions ?? ''} onChange={e => update({ skillInstructions:e.target.value })} /></label>
        </details>
        {(['needs','next'] as const).map(key => <details key={key}><summary>{key === 'needs' ? 'Prerequisites' : 'Suggested next actions'} ({stage[key].length})</summary>
          {draft.stages.filter(s => s.id !== stage.id).map(s => <label key={s.id} className="check"><input type="checkbox" checked={stage[key].includes(s.id)}
            onChange={e => update({ [key]: e.target.checked ? [...stage[key],s.id] : stage[key].filter(id => id !== s.id) })} />{s.label}</label>)}
        </details>)}
        {(['inputs','outputs'] as const).map(key => <label key={key}>Expected {key} (one path per line)
          <textarea value={stage[key].join('\n')} onChange={e => update({ [key]: e.target.value.split('\n') })} /></label>)}
        <label>Validation<select aria-label="Validation" value={stage.validation} onChange={e => update({ validation: e.target.value as WorkflowStage['validation'] })}>
          <option value="none">Check declared artifacts</option><option value="framework">Native framework checks</option>
          <option value="approved">Approved inputs with resolved comments</option><option value="resolved">Requirements resolved</option>
          <option value="tasks">All feature tasks complete</option></select></label>
        <label>Completion condition<select aria-label="Completion condition" value={stage.completion} disabled={['artifact','review'].includes(stage.kind)}
          onChange={e => update({ completion: e.target.value as WorkflowStage['completion'] })}>
          <option value="submission">Successful submission and checks</option><option value="artifacts">Validated existing outputs</option></select></label>
        {editing && <button onClick={() => {
            const stages = draft.stages.filter(s => s.id !== stage.id).map(s => ({ ...s, needs: s.needs.filter(id => id !== stage.id), next: s.next.filter(id => id !== stage.id) }))
            setDraft({ ...draft, stages }); select(stages[0]?.id ?? '')
          }}>Remove stage</button>}
        </fieldset></section>}
      <section className="page-card"><h2>Compatible built-ins</h2>{builtins.map(w => <div className="template-row" key={w.id}>
        <span title={w.id}>{w.label}</span><button disabled={!!editing} aria-label={'Duplicate ' + w.label} onClick={() => void run(async () => {
          const def = await request<WorkflowTemplate>({ operation: 'export', workflow: w.id })
          open({ ...def, name: def.name + ' copy' })
        })}>Duplicate</button></div>)}</section>
      <fieldset disabled={!!editing}>{assignment}</fieldset>
    </div></div>
  </fieldset>
}
