import { useState } from 'react'
import { installationGuides, type InstallationPlan } from '../shared/installation'
import type { ToolId } from '../shared/environment'
import { api, message, runWithOutput } from './api'

export function ToolInstallation({ tool, installed, checked }: { tool: ToolId; installed?: boolean; checked(): void }) {
  const [plan,setPlan] = useState<InstallationPlan>()
  const [action,setAction] = useState('install')
  const [busy,setBusy] = useState(false)
  const [output,setOutput] = useState('')
  const [error,setError] = useState('')
  const url = (action: string) => '/api/environment/install?tool='+tool+'&operation='+action
  async function preview(action: string) {
    setBusy(true); setAction(action); setPlan(undefined); setError(''); setOutput('')
    try { setPlan(await api<InstallationPlan>(url(action))) }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  async function apply() {
    if (!plan) return
    setBusy(true); setError('')
    try {
      await runWithOutput(url(action),plan.token,text => setOutput(s => (s+text).slice(-65536)))
      checked()
    } catch (e) { setError(message(e)) }
    finally { setPlan(undefined); setBusy(false) }
  }
  return <div className="installation">
    {installed !== undefined && (tool === 'specdd' || tool === 'specify') && (installed ? ['repair','update'] : ['install']).map(a =>
      <button type="button" disabled={busy} key={a} onClick={() => void preview(a)}>Preview {tool} {a}</button>)}
    <a href={installationGuides[tool]} target="_blank" rel="noreferrer">Manual installation guide</a>
    {plan && <div><p>{plan.note}</p>{plan.command.length > 0 && <>
      <p>Install location <code>{plan.destination}</code></p>
      <pre>{[...Object.entries(plan.environment).map(([k,v]) => k+'='+v), JSON.stringify(plan.command)].join('\n')}</pre>
      <button type="button" disabled={busy} onClick={() => void apply()}>Approve CLI {action}</button></>}
      <button type="button" disabled={busy} onClick={() => setPlan(undefined)}>Close install preview</button></div>}
    {output && <pre aria-label="Installation output" className="operation-output">{output}</pre>}
    {error && <p role="alert">{error}</p>}
  </div>
}
