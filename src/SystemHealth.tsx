import { useEffect, useState } from 'react'
import { agents, assessTools, frameworks, type EnvironmentReport, type ToolPaths } from '../shared/environment'
import type { SetupPreview } from '../shared/workspace'
import { api, message } from './api'
import { ToolInstallation } from './ToolInstallation'

export function SetupReadiness({ agent, framework, gitRequired, revision, checks, registered, checked }: {
  agent: string; framework: string; gitRequired?: boolean; revision: number
  checks?: SetupPreview['checks']; registered?: boolean; checked(): void
}) {
  const [report, setReport] = useState<EnvironmentReport>()
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    setError('')
    api<EnvironmentReport>('/api/environment', 'POST', {}).then(result => { if (active) setReport(result) })
      .catch(e => { if (active) { setReport(undefined); setError(message(e)) } })
    return () => { active = false }
  }, [revision])
  const selected = agents.find(a => a === agent)!
  const tools = report ? assessTools(report, selected, framework).filter(t => t.required || t.id === 'git') : []
  const agentTool = tools.find(t => t.label === agent)
  const repoChecks = checks ?? [
    { label: 'Repository initialization' }, ...(framework === 'Spec Kit Lean' ? [{ label: 'Lean preset' }] : []),
    { label: agent + ' integration' },
  ].map(item => ({ ...item, status: registered ? 'Checking repository…' : 'After registration' }))
  return <section className="page-card readiness-card"><h2>Environment readiness</h2>
    {error && <p role="alert">{error}</p>}
    {!report && !error && <p>Checking local tools…</p>}
    <dl>{tools.map(t => <div key={t.id}><dt>{t.label}{t.id === 'git' && ' · ' + (gitRequired ? 'required' : 'optional')}</dt>
      <dd>{t.auth ? t.version : t.status}{t.version && !t.auth && ' · ' + t.version}</dd></div>)}
      {agentTool && <div><dt>{agent} authentication</dt><dd>{agentTool.auth ?? 'Unavailable'}</dd></div>}
      {framework && repoChecks.map(row => <div key={row.label}><dt>{row.label}</dt><dd>{row.status}</dd></div>)}
    </dl>
    {framework && report && <p className="hint">{report.installation === 'manual' ? 'Manual CLI installation selected.' : 'CLI installations use the app’s isolated tools directory.'}</p>}
    <button type="button" onClick={checked}>Recheck readiness</button>
    {registered && tools.filter(t => t.id !== 'specify' && t.id !== 'specdd' && t.required && t.status !== 'Available').map(t =>
      <details className="tool-action" key={t.id} open={t.status !== 'Available'}><summary>{t.label} setup</summary>
        {t.auth === 'signed out' && <p>Sign in with <code>{t.id === 'codex' ? 'codex login' : t.id + ' auth login'}</code>.</p>}
        <ToolInstallation tool={t.id} installed={!!t.path} checked={checked} /></details>)}
  </section>
}

export function SystemHealth({ initialAgent, initialFramework }: { initialAgent: string; initialFramework?: string }) {
  const [agent, setAgent] = useState(agents.find(value => value === initialAgent) ?? 'Codex')
  const [framework, setFramework] = useState<string>(initialFramework || frameworks[0])
  const [report, setReport] = useState<EnvironmentReport>()
  const [paths, setPaths] = useState<ToolPaths>({})
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')

  async function scan(save: boolean) {
    setBusy(true)
    setError('')
    try {
      if (save) await api('/api/environment/paths', 'PUT', paths)
      const result = await api<EnvironmentReport>('/api/environment', 'POST', {})
      setReport(result)
      setPaths(result.paths)
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => { void scan(false) }, [])
  const rows = report ? assessTools(report, agent, framework) : []
  const required = rows.filter(tool => tool.required)
  const issues = required.filter(tool => tool.status !== 'Available')
  const dirty = rows.some(tool => (paths[tool.id] || '') !== (report?.paths[tool.id] || ''))

  return (
    <form className="health" onSubmit={event => { event.preventDefault(); void scan(dirty) }}>
      <div className="health-filters">
        <label>Agent to check
          <select value={agent} onChange={event => setAgent(agents[event.target.selectedIndex])}>
            {agents.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
        <label>Framework to check
          <select value={framework} onChange={event => setFramework(event.target.value)}>
            {frameworks.map(value => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <div className="health-actions">
        <button disabled={busy} className="primary">{dirty ? 'Save paths and check' : 'Check again'}</button>
        <span role="status">{busy ? 'Checking local tools…' : report &&
          (issues.length ? issues.length + ' required tools need attention' : 'Required tools available')}</span>
      </div>
      {error && <p role="alert">{error}</p>}
      {report && <>
        <p className="hint">Expand a tool to inspect its path or set an override. Clear the override to use automatic discovery.</p>
        {[required, rows.filter(tool => !tool.required)].map((group, index) =>
          <section key={index}>
            <h3>{index ? 'Other tools' : 'Required tools'}</h3>
            {group.map(tool => (
              <details key={tool.id} className="health-tool">
                <summary>
                  <strong>{tool.label}</strong>
                  <span>{tool.version}</span>
                  <span className={tool.status === 'Available' ? '' : 'tool-issue'}>{tool.status}</span>
                </summary>
                <div className="health-detail">
                  {tool.required && <span>{tool.required}</span>}
                  {tool.minimum && <span>Minimum version {tool.minimum}</span>}
                  {tool.auth && <span>Authentication · {tool.auth}</span>}
                  {tool.path && <code>{tool.path}</code>}
                  <ToolInstallation tool={tool.id} installed={!!tool.path} checked={() => void scan(false)} />
                  {tool.status === 'Missing' && <span>Install {tool.label} or enter its executable path.</span>}
                  {tool.status === 'Version unverified' && <span>Check that this executable runs from a terminal.</span>}
                  {tool.status === 'Update required' && <span>Use {tool.label} {tool.minimum} or later for {framework}.</span>}
                  {tool.id === 'git' && !tool.version && <span>Git branch information is unavailable. Local documents can still be opened and edited.</span>}
                  {tool.status === 'Sign-in required' && <span>Run <code>{tool.id === 'codex' ? 'codex login' : tool.id + ' auth login'}</code> in a terminal and check again.</span>}
                  <label>{tool.label} executable override
                    <input disabled={busy} value={paths[tool.id] ?? ''} placeholder="Automatic discovery"
                      onChange={event => setPaths({ ...paths, [tool.id]: event.target.value })} />
                  </label>
                </div>
              </details>
            ))}
          </section>
        )}
      </>}
    </form>
  )
}
