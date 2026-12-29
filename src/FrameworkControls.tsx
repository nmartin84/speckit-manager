import { useEffect, useState } from 'react'
import { frameworks as supported } from '../shared/environment'
import { featureStatuses, type Feature, type SetupPreview, type NativeFramework, type Workspace } from '../shared/workspace'
import { api, message, projectApi, runWithOutput, type Project } from './api'
import { SetupReadiness } from './SystemHealth'
import { WorkflowControls } from './WorkflowControls'
import { ToolInstallation } from './ToolInstallation'

export function FrameworkSetup({ project, initial, selected, preferences }: {
  project: Project; initial: string; selected(framework: string): void; preferences(): void
}) {
  const [framework, setFramework] = useState(initial || supported[0])
  const [plan, setPlan] = useState<SetupPreview>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [revision, refresh] = useState(0)
  const [update, setUpdate] = useState(false)
  const [output, setOutput] = useState('')
  const [configured, setConfigured] = useState<NativeFramework>()
  const cli = framework === 'SpecDD' ? 'specdd' : 'specify'
  const url = projectApi(project.id) + '/framework-setup?framework=' + encodeURIComponent(framework) + (update ? '&operation=update' : '')
  function recheck() { setPlan(undefined); refresh(r => r + 1) }
  useEffect(() => {
    let alive = true
    setPlan(undefined); setError('')
    api<SetupPreview>(url).then(result => { if (alive) setPlan(result) })
      .catch(e => { if (alive) setError(message(e)) })
    return () => { alive = false }
  }, [url, revision, project.agent])
  useEffect(() => {
    let active = true
    setConfigured(undefined)
    if (plan?.repositoryReady && framework === project.framework) {
      api<Workspace>(projectApi(project.id) + '/workspace').then(ws => {
        if (active) setConfigured(ws.frameworks.find(f => f.name === framework))
      }).catch(e => { if (active) setError(message(e)) })
    }
    return () => { active = false }
  }, [plan, framework, project.framework, project.id])
  return <div className="page-grid setup-grid">
    <div><section className="page-card"><h2>Registered project</h2><strong>{project.name}</strong><code>{plan?.root ?? project.root}</code></section>
      <section className="page-card"><h2>Framework and agent</h2><p>{project.agent}</p>
        <label>Framework<select aria-label="Framework" disabled={busy} value={framework} onChange={e => {
          setPlan(undefined); setOutput(''); setUpdate(false); setFramework(e.target.value)
        }}>{supported.map(f => <option key={f}>{f}</option>)}</select></label>
        <button type="button" disabled={busy} onClick={preferences}>Installation preferences</button>
      </section></div>
    <div><SetupReadiness agent={project.agent} framework={framework} registered revision={revision} checks={plan?.checks} checked={recheck} />
      <form className="page-card" onSubmit={async e => {
        e.preventDefault()
        if (!plan || busy) return
        setBusy(true); setOutput(''); setError('')
        try {
          const result = plan.ready ? await api<SetupPreview>(url, 'PUT', {token: plan.token}) :
            await runWithOutput<SetupPreview>(url, plan.token, text => setOutput(s => (s + text).slice(-65536)))
          if (!update && result.ready) selected(framework)
          setUpdate(false); recheck()
        } catch (e) { setPlan(undefined); setError(message(e)) }
        finally { setBusy(false) }
      }}><h2>Guided setup</h2>
        <div><strong>{framework === 'SpecDD' ? 'SpecDD CLI' : 'Specify CLI'} {plan?.cli.version}</strong>
          <ToolInstallation key={cli} tool={cli} installed={plan && !!plan.cli.path} checked={recheck} /></div>
        {plan && <><p role="status" className="plan-note">{plan.note}</p>
          {plan.invocations.map(args => <pre key={JSON.stringify(args)}>{JSON.stringify(args)}</pre>)}</>}
        {!plan && !error && <p>Checking project setup…</p>}
        {error && <p role="alert">{error}</p>}
        {!!plan?.affected?.length && <details><summary>Affected paths ({plan.affected.length})</summary><pre>{plan.affected.join('\n')}</pre></details>}
        {!!plan?.originals.length && <details><summary>Configuration to back up ({plan.originals.length})</summary><pre>{plan.originals.join('\n')}</pre></details>}
        {output && <pre className="operation-output" aria-label="Setup output">{output}</pre>}
        {(!!plan?.commands.length || plan?.instructionFile) && <button className="primary" disabled={busy}>{busy ? 'Running setup…' : 'Approve and run setup'}</button>}
        {plan?.ready && project.framework !== framework && <button className="primary" disabled={busy}>Use this default workflow</button>}
        {plan?.ready && <button type="button" disabled={busy} onClick={() => { setPlan(undefined); setUpdate(true) }}>Preview framework update</button>}
        <button type="button" disabled={busy} onClick={() => { setUpdate(false); recheck() }}>Check again</button>
      </form>{configured && <WorkflowControls compact project={project.id} framework={configured} saved={recheck} />}</div>
  </div>
}

export function NewFeature({ project, frameworks, opened }: { project: Project; frameworks: NativeFramework[]; opened(chat: string): void }) {
  const [fw, setFw] = useState(frameworks.find(f => f.name === project.framework && f.actions.some(a => a.scope === 'create'))?.name ??
    frameworks.find(f => f.actions.some(a => a.scope === 'create'))?.name)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [target, setTarget] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const action = frameworks.find(f => f.name === fw)?.actions.find(a => a.scope === 'create')
  return <form onSubmit={async e => {
    e.preventDefault(); setBusy(true)
    try {
      const result = await api<{ chat: string }>(projectApi(project.id) + '/features', 'POST', { framework: fw, name, description, target })
      opened(result.chat)
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }}>
    <label>Specification framework<select value={fw} onChange={e => { setFw(e.target.value as NativeFramework['name']); setTarget('') }}>
      {frameworks.map(f => <option key={f.name}>{f.name}</option>)}
    </select></label>
    <label>Feature name<input required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
    <label>Feature description<textarea required rows={3} maxLength={32000} value={description} onChange={e => setDescription(e.target.value)} /></label>
    {fw !== 'GitHub Spec Kit' && <label>New specification path<input required placeholder={fw === 'SpecDD' ? 'src/search/search.sdd' : 'specs/search/spec.md'} value={target} onChange={e => setTarget(e.target.value)} /></label>}
    <p className="hint">{!action ? 'Check framework setup for the selected agent.' : !project.writable ? 'Enable workspace edits in Settings to create a feature.' : project.agent + ' will run ' + action.invocation + ' in a project conversation.'}</p>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy || !action || !project.writable}>Create feature</button>
  </form>
}

export function FeatureDetails({ project, feature, framework, files, componentNames, saved }: {
  project: Project; feature: Feature; framework: NativeFramework; files: string[]; componentNames: string[]; saved(): void
}) {
  const [name, setName] = useState(feature.name)
  const [description, setDescription] = useState(feature.description || '')
  const [branch, setBranch] = useState(feature.branch || '')
  const [componentText, setComponentText] = useState((feature.components ?? []).join(', '))
  const components = componentText.split(',').map(value => value.trim()).filter(Boolean)
  const [review, setReview] = useState(feature.review || 'Draft')
  const [stage, setStage] = useState(feature.stage || '')
  const [linked, setLinked] = useState(feature.linked || [])
  const [notice, setNotice] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  return <form onChange={() => setNotice('')} onSubmit={async e => {
    e.preventDefault(); setBusy(true); setError(''); setNotice('')
    try {
      await api(projectApi(project.id) + '/features', 'PUT', { key: feature.key, name, description, branch, review, stage, linked, components })
      setNotice('Feature details saved.'); saved()
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }}>
    <small>{framework.workflows?.find(w => w.id === feature.guidance?.workflow)?.label ?? framework.name}</small>
    <label>Feature name<input required maxLength={160} value={name} onChange={e => setName(e.target.value)} /></label>
    <label>Description<textarea value={description} maxLength={32000} onChange={e => setDescription(e.target.value)} /></label>
    <label>Components<input value={componentText} placeholder="UI, Framework, Skills"
      onChange={e => setComponentText(e.target.value)} aria-describedby="component-help" /></label>
    <small id="component-help" className="hint">Separate names with commas. Clear the field to remove all components.</small>
    {!!componentNames.length && <div className="component-choices" role="group" aria-label="Project components">
      {componentNames.map(name => {
        const others = components.filter(item => item.toLowerCase() !== name.toLowerCase())
        const assigned = others.length !== components.length
        return <button type="button" key={name} aria-pressed={assigned} onClick={() => {
          setNotice('')
          setComponentText((assigned ? others : [...components, name]).join(', '))
        }}>{name}</button>
      })}
    </div>}
    <label>Associated branch<input value={branch} maxLength={240} onChange={e => setBranch(e.target.value)} /></label>
    <label>Current stage<select value={stage} onChange={e => setStage(e.target.value)}><option value="">Unassigned</option>{[...new Set([...framework.actions, ...(feature.guidance?.stages ?? [])].map(a => a.id))].map(id => <option key={id}>{id}</option>)}</select></label>
    <label>Feature status<select value={review} onChange={e => setReview(e.target.value as typeof review)}>{featureStatuses.map(s => <option key={s}>{s}</option>)}</select></label>
    {framework.name === 'SpecDD' && <fieldset><legend>Additional specifications</legend>{[...new Set([...files.filter(f => f.endsWith('.sdd') && !f.startsWith('.specdd/') && !feature.documents.includes(f)), ...linked])].map(file =>
      <label className="check" key={file}><input type="checkbox" checked={linked.includes(file)} onChange={e => setLinked(e.target.checked ? [...linked, file] : linked.filter(f => f !== file))} />{file}</label>)}</fieldset>}
    {!!feature.tasks?.total && <small>Native tasks complete · {feature.tasks.done} / {feature.tasks.total}</small>}
    {!!feature.outstanding?.length && <details><summary>Outstanding requirements ({feature.outstanding.length})</summary><ul>{feature.outstanding.map((q, i) => <li key={i}>{q}</li>)}</ul></details>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    <button className="primary" disabled={busy}>Save feature details</button>
  </form>
}
