import { useEffect, useState } from 'react'
import { FolderOpen } from 'lucide-react'
import { agents, frameworks } from '../shared/environment'
import type { ModelChoice } from '../shared/workspace'
import { api, message, type Project, type Settings } from './api'
import { SetupReadiness } from './SystemHealth'

export function Register({ settings, done }: { settings: Settings; done(p: Project, framework: string): void }) {
  const [source, setSource] = useState('existing')
  const [root, setRoot] = useState(settings.directory)
  const [name, setName] = useState('')
  const [remote, setRemote] = useState('')
  const [git, setGit] = useState<boolean>()
  const [init, setInit] = useState(false)
  const [agent, setAgent] = useState(settings.agent)
  const [advanced, setAdvanced] = useState(false)
  const [models, setModels] = useState<ModelChoice[]>()
  const [model, setModel] = useState('')
  const [effort, setEffort] = useState('')
  const [framework, setFramework] = useState('')
  const [detected, setDetected] = useState<string[]>()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [revision, refresh] = useState(0)
  useEffect(() => {
    let active = true
    api<boolean>('/api/onboarding/git').then(value => { if (active) { setGit(value); if (!value) setInit(false) } })
      .catch(e => { if (active) setError(message(e)) })
    return () => { active = false }
  }, [revision])
  useEffect(() => {
    if (!advanced) return
    let active = true
    api<ModelChoice[]>('/api/onboarding/models?agent=' + encodeURIComponent(agent))
      .then(rows => { if (active) setModels(rows) })
      .catch(e => { if (active) setError(message(e)) })
    return () => { active = false }
  }, [agent, advanced])
  const levels = models?.find(item => item.id === model)?.efforts ?? []
  const gitMissing = git === false && (source === 'clone' || (source === 'new' && init))
  return <form className="registration-grid page-grid" onSubmit={async event => {
    event.preventDefault()
    setBusy(true); setError('')
    try {
      const project = await api<Project>('/api/projects', 'POST', { source, root, name, remote, gitInit: init, agent, model, effort, framework })
      done(project, framework ? project.framework : '')
    } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }}>
    <fieldset disabled={busy} className="registration-fields">
      <section className="page-card"><h2>Project source</h2>
      <label>Project source<select aria-label="Project source" value={source} onChange={e => {
        setSource(e.target.value); setFramework(e.target.value === 'new' ? frameworks[0] : '')
        setDetected(undefined); setError('')
      }}>
        <option value="existing">Register an existing directory</option>
        <option value="new">Create a new directory</option>
        <option value="clone">Clone a Git repository</option>
      </select></label>
      {source === 'clone' && <label>Repository URL<input required value={remote} onChange={e => setRemote(e.target.value)}
        placeholder="HTTPS, SSH or absolute local repository path" /></label>}
      <label>Project directory<input autoFocus required value={root} onChange={e => {
        setRoot(e.target.value); if (detected?.includes(framework)) setFramework('')
        setDetected(undefined)
      }} placeholder="Absolute path to your project" /></label>
      {source !== 'existing' && <small>Choose a new folder inside an existing directory.</small>}
      {source === 'new' && <label className="check"><input type="checkbox" checked={init} disabled={git === false}
        onChange={e => setInit(e.target.checked)} />Initialize Git</label>}
      {git === false && source !== 'existing' && <small>Configure Git in System health to clone or initialize a repository.</small>}
      <label>Project name<input value={name} maxLength={160} onChange={e => setName(e.target.value)} placeholder="Use directory name" /></label>
      </section>
      <section className="page-card"><h2>Framework and agent</h2>
      <label>Coding agent<select aria-label="Coding agent" value={agent} onChange={e => {
        setAgent(e.target.value); setModel(''); setEffort(''); setModels(undefined); setDetected(undefined)
      }}>{agents.map(a => <option key={a}>{a}</option>)}</select></label>
      <details onToggle={e => setAdvanced(e.currentTarget.open)}>
        <summary>Model and reasoning defaults</summary>
        <label>Default model<select aria-label="Default model" value={model} onChange={e => { setModel(e.target.value); setEffort('') }}>
          <option value="">Native default</option>
          {models?.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
        </select></label>
        <label>Default reasoning effort<select aria-label="Default reasoning effort" value={effort} disabled={!levels.length} onChange={e => setEffort(e.target.value)}>
          <option value="">Native default</option>{levels.map(level => <option key={level}>{level}</option>)}
        </select></label>
        <small>{!models ? 'Checking the local model catalog…' : !models.length ? 'Catalog unavailable. You can register with native defaults.' : ''}</small>
      </details>
      {source === 'existing' && <button type="button" disabled={!root} onClick={async () => {
        setBusy(true); setError('')
        try {
          const choices = await api<string[]>('/api/onboarding/detect', 'POST', { root, agent })
          setDetected(choices)
          if (choices.length === 1) setFramework(choices[0])
        } catch (e) { setError(message(e)) } finally { setBusy(false) }
      }}>Detect existing setup</button>}
      {detected && <small role="status">{detected.length ? 'Detected ' + detected.join(' and ') + '. Choose the workflow to reuse.' : 'No supported framework detected.'}</small>}
      <label>Framework and default workflow<select aria-label="Framework setup" value={framework} onChange={e => setFramework(e.target.value)}>
        <option value="">Reuse detected setup or configure later</option>
        {frameworks.map(f => <option key={f}>{f}</option>)}
      </select></label>
      </section>
    </fieldset>
    <div><SetupReadiness agent={agent} framework={framework} revision={revision} gitRequired={source === 'clone' || (source === 'new' && init)}
      checked={() => refresh(v => v + 1)} />
    <section className="page-card"><h2>Guided setup</h2>
    {framework ? <ol><li>Check the {framework === 'SpecDD' ? 'SpecDD' : 'Specify'} CLI and preview any installation.</li>
      <li>Inspect the registered directory for existing configuration.</li>
      {framework === 'Spec Kit Lean' && <li>Check the active Lean preset.</li>}
      <li>Review changes to the {agent} integration.</li></ol> :
      <p>Register to inspect existing configuration and choose a compatible workflow.</p>}
    <p>You can resume setup from the project workspace.</p>
    {error && <p role="alert">{error}</p>}
    <button className="primary" disabled={busy || gitMissing}><FolderOpen />
      {busy ? 'Working…' : source === 'new' ? 'Create project' : source === 'clone' ? 'Clone project' : 'Register project'}
    </button>
    </section></div>
  </form>
}
