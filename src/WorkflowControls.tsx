import { Check, LockKeyhole, RotateCcw } from 'lucide-react'
import { useState } from 'react'
import type { Feature, GuidedStage, NativeFramework, WorkflowOption, WorkflowTransition } from '../shared/workspace'
import { WorkflowEditor } from './WorkflowEditor'
import { api, message, projectApi } from './api'

function stageStatus(stage: GuidedStage) {
  return [stage.state, stage.optional && stage.state !== 'optional' && 'optional', stage.retry && 'retry', stage.stale && 'stale'].filter(Boolean).join(' · ')
}

export function StageNavigation({ feature, prepare, review, updateStage, manageSkills }: {
  feature: Feature; prepare(stage: GuidedStage): void; review(path: string): void; manageSkills(stage:GuidedStage): void
  updateStage(stage: GuidedStage, operation: 'skip' | 'keepTasks'): Promise<void>
}) {
  const [expanded, setExpanded] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const stages = feature.guidance?.stages ?? []
  const selected = stages.find(stage => stage.id === expanded)
  async function update(stage: GuidedStage, operation: 'skip' | 'keepTasks') {
    setBusy(true)
    try { await updateStage(stage, operation); setError('') } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  return <>
    <nav className="workflow-stages" aria-label="Workflow stages">{stages.map((stage, index) =>
      <button key={stage.id} className={'stage stage-' + stage.state}
        aria-label={stage.label + ' stage, ' + stageStatus(stage)}
        aria-expanded={expanded === stage.id} title={stage.reason}
        onClick={() => {
          setError('')
          if (expanded === stage.id) { setExpanded(''); return }
          setExpanded(stage.id)
          const document = stage.reviewDocuments?.[0]
          if (document && (stage.manual || !stage.prompt || stage.keepTasksToken)) review(document)
          else if (stage.prompt) prepare(stage)
        }}>
        <span className="stage-index">{stage.state === 'completed' ? <Check size={12} /> : index + 1}</span>{stage.label}
        {stage.state === 'blocked' && <LockKeyhole size={12} />}
        {(stage.retry || stage.stale) && <RotateCcw size={12} />}
      </button>)}</nav>
    {selected && <div className="stage-detail"><strong>{selected.label} · {stageStatus(selected)}</strong>
      <p>{[selected.description, selected.reason].filter(Boolean).join(' ')}</p>
      {!!selected.skillIssues?.length && <div>{selected.skillIssues.filter(s => !selected.reason.includes(s)).map(s => <p key={s}>{s}</p>)}<button onClick={() => manageSkills(selected)}>Manage stage skills</button></div>}
      <div className="editor-tools">{selected.reviewDocuments?.map(file =>
        <button key={file} onClick={() => review(file)}>Review {file}</button>)}
        {selected.keepTasksToken && <button disabled={busy} onClick={() => void update(selected, 'keepTasks')}>Keep existing tasks</button>}
        {selected.prompt && <button onClick={() => prepare(selected)}>{selected.keepTasksToken ? 'Prepare task regeneration' : selected.manual ? 'Prepare confirmation' : 'Prepare in ' + selected.scope + ' chat'}</button>}
        {selected.optional && selected.scope === 'feature' && selected.prompt && !['completed','skipped'].includes(selected.state) &&
          <button disabled={busy} onClick={() => void update(selected, 'skip')}>Skip stage</button>}
      </div>{error && <p role="alert">{error}</p>}
    </div>}
  </>
}

export function WorkflowControls({ project, framework, feature, saved, compact = false }: {
  project: string; framework: NativeFramework; feature?: Feature; compact?: boolean; saved(featureAssigned: boolean): void
}) {
  const [scope, setScope] = useState(feature?.key ?? '')
  const current = (scope ? feature?.guidance?.workflow : framework.defaultWorkflow) ?? ''
  const [target, setTarget] = useState(current)
  const [published, setPublished] = useState<WorkflowOption[]>([])
  const options = [...(framework.workflows ?? []), ...published.filter(p => !framework.workflows?.some(w => w.id === p.id))]
  const [preview, setPreview] = useState<(WorkflowTransition & { expected: string })>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  function choose(id: string) {
    setTarget(id); setPreview(undefined); setError(''); setNotice('')
  }
  const stale = preview && preview.expected !== current
  async function submit() {
    setBusy(true)
    try {
      const apply = preview && !stale
      const result = await api<WorkflowTransition>(projectApi(project) + '/workflows', 'POST', {
        operation: apply ? 'apply' : 'preview', expected: current, target, framework: framework.name,
        scope, token: apply ? preview.token : undefined,
      })
      if (apply) {
        setPreview(undefined)
        setNotice(scope ? 'Feature workflow updated.' : 'Default for future features updated.')
        saved(!!scope)
      } else setPreview({ ...result, expected: current })
      setError('')
    } catch (e) { setError(message(e)); setPreview(undefined) }
    finally { setBusy(false) }
  }
  const versionLabel = scope ? 'Feature workflow version' : 'Default for new features'
  const source = options.find(w => w.id === target)
  const versions = <label>{versionLabel}<select aria-label={versionLabel} value={target} disabled={busy} onChange={e => choose(e.target.value)}>
      {options.map(w => <option key={w.id} value={w.id}>{w.label}{!w.template && ' (' + w.id.split(' · ').at(-1) + ')'}</option>)}
    </select></label>
  const assignment = <section className="page-card"><h2>{compact ? (scope ? 'Feature workflow' : 'Default workflow') : 'Workflow assignment'}</h2>
      <form onSubmit={e => { e.preventDefault(); void submit() }}>
        {compact ? versions : <label>Assign to<select aria-label="Assign to" value={scope} disabled={busy} onChange={e => { setScope(e.target.value); setPreview(undefined); setError(''); setNotice('') }}>
          {feature && <option value={feature.key}>{feature.name}</option>}
          <option value="">Project default for future features</option>
        </select></label>}
        <div>Current version · {options.find(w => w.id === current)?.label}
          {target !== current && <div>Proposed version · {source?.label}</div>}</div>
        {preview && !stale && <div className="transition-table"><table><caption>{scope ? 'Stage mapping for ' + feature?.name : 'Stages for future features'}</caption><thead>
          <tr><th>Stage</th><th>Current</th><th>After switch</th></tr></thead><tbody>{preview.rows.map(r =>
            <tr key={r.id}><td>{r.label}{r.beforeRequirement && r.requirement !== 'Removed' && r.changed && ' (definition changed)'}</td>
              <td>{r.before && r.before + ' · '}{r.beforeRequirement || 'New'}</td><td>{r.after && r.after + ' · '}{r.requirement}{r.skills?.map(s => <small key={s}>{s}</small>)}</td></tr>)}</tbody></table></div>}
        {stale && <p role="status">Workflow changed. Preview the transition again.</p>}
        {error && <p role="alert">{error}</p>}{notice && <p role="status">{notice}</p>}
        <div className="editor-tools"><button disabled={busy || target === current}>{preview && !stale ? 'Apply workflow change' : 'Preview workflow change'}</button>
          {preview && <button type="button" disabled={busy} onClick={() => setPreview(undefined)}>Cancel preview</button>}</div>
      </form></section>
  if (compact) return assignment
  return <WorkflowEditor project={project} framework={framework} source={source} assigning={busy}
    versions={versions} assignment={assignment} builtins={options.filter(w => !w.template)}
    published={option => {
      setPublished(list => [...list, option]); choose(option.id); setNotice('Published ' + option.label + '.'); saved(false)
    }} />
}
