import { useEffect, useState } from 'react'
import { agents } from '../shared/environment'
import type { AgentOptions, Selection } from '../shared/workspace'
import { api, message, projectApi, type Project } from './api'

type Options = AgentOptions & { defaults: Selection; override: Selection; writable: boolean }

export function AgentSettings({ project, scope, done, reviewSkills }: { project: Project; scope: string; done(p: Project): void; reviewSkills?(): void }) {
  const [changedAgent,setChangedAgent] = useState(false)
  const [agent, setAgent] = useState(project.agent)
  const [data, setData] = useState<Options>()
  const [model, setModel] = useState('')
  const [effort, setEffort] = useState('')
  const [writable, setWritable] = useState(false)
  const [confirmed, confirm] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [revision, refresh] = useState(0)
  const [busy, setBusy] = useState(false)
  const url = projectApi(project.id) + '/agent-settings?' + new URLSearchParams({ agent, scope })
  const switching = agent !== project.agent
  useEffect(() => {
    let alive = true
    setData(undefined)
    setError('')
    confirm(false)
    api<Options>(url + (revision || switching ? '&refresh=1' : '')).then(result => {
      if (!alive) return
      setData(result)
      const initial = scope ? result.override : result.defaults
      setModel(switching ? '' : initial.model)
      setEffort(switching ? '' : initial.effort)
      setWritable(!switching && result.writable)
    }).catch(e => { if (alive) setError(message(e)) })
    return () => { alive = false }
  }, [url, switching, scope, revision])
  const effectiveModel = model || (scope ? data?.defaults.model : '')
  const levels = data?.models.find(m => m.id === effectiveModel)?.efforts ?? []
  return <form onChange={() => setNotice('')} onSubmit={async e => {
    e.preventDefault()
    setBusy(true); setError(''); setNotice('')
    try {
      done(await api<Project>(url, 'PUT', { expectedAgent: project.agent, confirmed, model, effort, writable }))
      setChangedAgent(switching)
      setNotice(scope ? 'Feature model and reasoning saved.' : 'Project agent settings saved.')
    }
    catch (e) { setError(message(e)) }
    finally { setBusy(false) }
  }}>
    {!scope && <label>Coding agent<select aria-label="Coding agent" disabled={busy} value={agent} onChange={e => setAgent(e.target.value)}>
      {agents.map(a => <option key={a}>{a}</option>)}
    </select></label>}
    {data && <>
      <label>Model<select aria-label="Model" value={model} onChange={e => { setModel(e.target.value); setEffort('') }}>
        <option value="">{scope ? 'Inherit project model · ' + (data.defaults.model || 'Native default') : 'Native default'}</option>
        {model && !data.models.some(m => m.id === model) && <option disabled value={model}>{model} (unavailable)</option>}
        {data.models.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
      </select></label>
      <label>Reasoning effort<select aria-label="Reasoning effort" disabled={!levels.length} value={effort} onChange={e => setEffort(e.target.value)}>
        <option value="">{scope && (!model || model === data.defaults.model) ? 'Inherit project effort · ' + (data.defaults.effort || 'Native default') : 'Native default'}</option>
        {levels.map(level => <option key={level}>{level}</option>)}
      </select></label>
      {!data.catalogAvailable && <p className="hint">Model catalog unavailable. Check the executable and native sign-in in System health.</p>}
      {!scope && <label className="check"><input type="checkbox" checked={writable} onChange={e => setWritable(e.target.checked)} />Allow workspace edits</label>}
      {!scope && <small>{agent === 'Devin CLI' ? (writable ? 'Devin Code mode allows workspace edits and uses native permissions for commands.' : 'Devin uses Ask mode.') :
        agent === 'Claude Code' ? (writable ? 'Claude uses manual permission mode.' : 'Claude uses restricted read and search tools.') :
        (writable ? 'Codex uses its workspace-write sandbox with on-request approvals.' : 'Codex uses its read-only sandbox.')}</small>}
      {!!data.controls.length && <p className="hint">{agent} supports {data.controls.join(', ').toLowerCase()}.</p>}
      {data.setup.map(note => <p key={note} className="hint">{note}</p>)}
      {switching && <label className="check"><input type="checkbox" checked={confirmed} onChange={e => confirm(e.target.checked)} />Switch to {agent} and reset feature model and reasoning overrides. Earlier conversations remain available in history.</label>}
    </>}
    {!data && !error && <p>Checking agent capabilities…</p>}
    {error && <p role="alert">{error}</p>}
    {notice && <p role="status">{notice}</p>}
    {changedAgent && reviewSkills && <button type="button" onClick={reviewSkills}>Review skill assignments for {project.agent}</button>}
    <div className="editor-tools"><button className="primary" disabled={!data || busy || (switching && !confirmed)}>Save agent settings</button>
      {switching && <button type="button" disabled={busy} onClick={() => setAgent(project.agent)}>Cancel agent change</button>}
      <button type="button" disabled={busy} onClick={() => { setNotice(''); refresh(v => v + 1) }}>Reload catalog</button></div>
  </form>
}
