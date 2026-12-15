import { useState } from 'react'
import type { SkillCatalog, SkillInventory, SkillPreview, SkillRevision, SkillScope } from '../shared/skills'
import { api, message, type Project } from './api'
import { Dialog } from './Dialog'

export const skillPost = <T,>(resource: string, data: unknown) => api<T>('/api/skills/' + resource,'POST',data)
type Outcome = { project: Project; preview?: SkillPreview; result?: string; error?: string }
export function ProjectSkills({ projects, revision, data, inventory, changed, project }: {
  projects: Project[]; revision: SkillRevision; data: SkillCatalog; inventory:Record<string,SkillInventory>; changed(): void; project?: Project
}) {
  const [targets, setTargets] = useState<string[]>(project ? [project.id] : [])
  const [scope, setScope] = useState<SkillScope>('project')
  const [rows, setRows] = useState<Outcome[]>()
  const [action, setAction] = useState<'install'|'remove'>('install')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pkg = data.packages.find(p => p.id === revision.packageId)!
  const choices = projects.filter(p => (!pkg.project || p.id === pkg.project) && (!project || p.id === project.id))
  async function preview(p: Project, action: 'install'|'remove'): Promise<Outcome> {
    try { return { project:p, preview:await skillPost<SkillPreview>('preview',{ project:p.id,packageId:pkg.id,revision:revision.id,scope,action }) } }
    catch (e) { return { project:p,error:message(e) } }
  }
  async function review(action: 'install'|'remove') {
    setAction(action); setBusy(true)
    try { setRows(await Promise.all(choices.filter(p => targets.includes(p.id)).map(p => preview(p,action)))) } finally { setBusy(false) }
  }
  async function update(p: Project, change: Record<string,unknown>) {
    const a = data.assignments.find(a => a.project === p.id && a.packageId === pkg.id)
    try { await skillPost('assignment',{ project:p.id,id:pkg.id,revision:a?.revision || revision.id,pinned:!!a?.pinned,hidden:!!a?.hidden,...change }); changed(); setError('') }
    catch (e) { setError(message(e)) }
  }
  return <section><h3>Projects and installations</h3>
    {!choices.length && <p>Register a project to choose an installation destination.</p>}
    {choices.map(p => {
      const a = data.assignments.find(a => a.project === p.id && a.packageId === pkg.id)
      const receipts = data.receipts.filter(r => r.packageId === pkg.id && (r.project === p.id || r.scope === 'user' && r.agent === p.agent))
      return <div className="skill-target" key={p.id}>
        <label className="check"><input type="checkbox" checked={targets.includes(p.id)} onChange={e =>
          setTargets(old => e.target.checked ? [...old,p.id] : old.filter(id => id !== p.id))} />{p.name} · {p.agent}</label>
        {receipts.map(r => <small key={r.destination}>{r.scope} · {r.agent} · {r.revision.slice(0,10)} · {r.destination}</small>)}
        {inventory[p.id]?.copies.filter(c => c.packageId === pkg.id).map(c => <small key={c.destination}>{c.reason}</small>)}
        {a && <><small>Requested {a.revision.slice(0,10)}{a.revision !== pkg.latest ? ' · New revision available' : ''}</small>
          <label className="check"><input type="checkbox" checked={a.pinned} onChange={e => void update(p,{ pinned:e.target.checked })} />Pin requested revision</label>
          <label className="check"><input type="checkbox" checked={a.hidden} onChange={e => void update(p,{ hidden:e.target.checked })} />Hidden from picker</label>
          <button onClick={() => void update(p,{ unassign:true })}>Unassign</button></>}
      </div>
    })}
    {!!choices.length && <fieldset disabled={busy || !targets.length}>
      <label>Installation scope<select value={scope} onChange={e => setScope(e.target.value as SkillScope)}>
        <option value="project">Project repository</option>{!pkg.project && <option value="user">User directory</option>}</select></label>
      <div className="editor-tools"><button onClick={() => void review('install')}>Preview install or repair</button>
        <button onClick={() => void review('remove')}>Preview removal</button></div></fieldset>}
    {error && <p role="alert">{error}</p>}
    {rows && <Dialog title="Review native changes" close={() => setRows(undefined)}>
      {rows.map((row,i) => <section className="page-card" key={row.project.id}><h3>{row.project.name}</h3>
        {row.preview && <><p>{row.preview.scope} · {row.preview.owner} · {row.preview.destination}</p>
          <p>Affected projects · {row.preview.affected.map(id => projects.find(p => p.id === id)?.name || id).join(', ')}</p>
          {(['add','replace','remove','keep','modified'] as const).map(key => !!row.preview![key].length &&
            <p key={key}>{key} · {row.preview![key].join(', ')}</p>)}</>}
        {row.result ? <p role="status">{row.result}</p> : row.error ? <><p role="alert">{row.error}</p>
          <button disabled={busy} onClick={async () => { setBusy(true); const next = await preview(row.project,action); setRows(list => list?.map((r,j) => j === i ? next : r)); setBusy(false) }}>Refresh this destination</button></> :
          <button className="primary" disabled={busy} onClick={async () => {
            setBusy(true)
            try {
              const result = await skillPost<{ backup?: string }>('apply',{ token:row.preview!.token })
              setRows(list => list?.map((r,j) => i === j ? { ...r,result:'Verified on disk.' + (result.backup ? ' Previous files saved at ' + result.backup : '') } : r))
              changed()
            } catch (e) { setRows(list => list?.map((r,j) => i === j ? { ...r,error:message(e) } : r)) }
            finally { setBusy(false) }
          }}>Approve {action}</button>}
      </section>)}
      <button onClick={() => setRows(undefined)}>Close preview</button>
    </Dialog>}
  </section>
}
