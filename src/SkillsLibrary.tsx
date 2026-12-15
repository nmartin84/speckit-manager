import { useEffect, useRef, useState } from 'react'
import type { SkillCatalog, SkillRevision, SkillInventory, SkillSource } from '../shared/skills'
import { api, message, type Project } from './api'
import { Dialog } from './Dialog'
import { ProjectSkills, skillPost } from './ProjectSkills'
import { SkillEditor } from './SkillEditor'

export function SkillsLibrary({ projects, project, openSetup, initialId }: { projects: Project[]; project?: Project; openSetup?(project:string):void; initialId?:string }) {
  const [data, setData] = useState<SkillCatalog>()
  const [inventory, setInventory] = useState<Record<string,SkillInventory>>({})
  const [refresh, setRefresh] = useState(0)
  const [native, setNative] = useState(false)
  const [query,setQuery] = useState(''), [category,setCategory] = useState(''), [source,setSource] = useState('')
  const [projectFilter,setProjectFilter] = useState(project?.id || '')
  const [agent,setAgent] = useState(''), [status,setStatus] = useState('')
  const [id,select] = useState(initialId || ''), [version,setVersion] = useState('')
  const [modal,setModal] = useState<''|'create'|'edit'|'import'|'remove'>('')
  const [locator,setLocator] = useState(''), [kind,setKind] = useState<SkillSource['kind']>('directory'), [ref,setRef] = useState('HEAD')
  const [choices,setChoices] = useState<string[]>(), [subdirectory,setDirectory] = useState('')
  const [privatePackage,setPrivate] = useState(!!project)
  const [error,setError] = useState(''), [busy,setBusy] = useState(false)
  const [removeToken,setRemoveToken] = useState('')
  const [config,setConfig] = useState<{token:string;enabled:boolean;skill:string;file:string;affected:string[]}>()
  const [notice,setNotice] = useState('')
  const [upstream,setUpstream] = useState<{id:string;expected:string;source:SkillSource;fingerprint:string;added:string[];changed:string[];removed:string[];directoriesChanged:boolean}>()
  const changed = () => setRefresh(n => n + 1)
  const projectKey = JSON.stringify(projects.map(p => [p.id,p.agent,p.root]))
  useEffect(() => {
    let active = true
    api<SkillCatalog>('/api/skills/catalog').then(r => { if (active) setData(r) }).catch(e => { if (active) setError(message(e)) })
    const relevant = projects.filter(p => !project || p.id === project.id)
    if (!projects.length) {
      api<SkillInventory[]>('/api/skills/user-inventory').then(inventories => {
        if (active) setInventory(Object.fromEntries(inventories.map(inv => [inv.agent,inv])))
      }).catch(e => { if (active) setError(message(e)) })
    } else void Promise.all(relevant.map(async p => {
      try { return [p.id,await api<SkillInventory>('/api/skills/inventory?project=' + p.id + (native ? '&native=1' : ''))] as const }
      catch (e) { return [p.id,{ agent:p.agent, copies:[], issues:[message(e)] }] as const }
    })).then(result => { if (active) setInventory(Object.fromEntries(result)) })
    return () => { active = false }
  }, [refresh,projectKey,project?.id,native])
  const selected = data?.packages.find(p => p.id === id)
  const revisions = data?.revisions.filter(r => r.packageId === id) ?? []
  const revision = revisions.find(r => r.id === version) ?? revisions.find(r => r.id === selected?.latest)
  const matches = (text: string) => text.toLowerCase().includes(query.toLowerCase())
  const packages = data?.packages.filter(p => {
    if (p.removed || p.project && p.project !== project?.id) return false
    const r = data.revisions.find(r => r.id === p.latest && r.packageId === p.id)!
    const receipts = data.receipts.filter(i => i.packageId === p.id)
    const compatible = !agent || !r.restrictions?.[agent as keyof NonNullable<typeof r.restrictions>]
    return matches(r.name + ' ' + r.description) && (!category || p.category === category) && (!source || r.source.kind === source) &&
      compatible && (!status || (status === 'Installed') === !!receipts.length) &&
      (project || !projectFilter || data.assignments.some(a => a.project === projectFilter && a.packageId === p.id))
  }) ?? []
  async function run(fn: () => Promise<void>) {
    setError(''); setBusy(true)
    try { await fn() } catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  function saved(r: SkillRevision) { select(r.packageId); setVersion(r.id); setModal(''); changed() }
  const importRequest = useRef<AbortController | null>(null)
  useEffect(() => () => importRequest.current?.abort(),[])
  function closeImport() { importRequest.current?.abort(); setModal('') }
  function openImport() { setChoices(undefined); setError(''); setModal('import') }
  return <div className="skills-page">
    <div className="section-title"><h2>{project ? 'Project skills' : 'Skills Library'}</h2><div className="editor-tools">
      <button onClick={() => { setNative(true); changed() }}>Refresh discovery</button>
      <button onClick={openImport}>Import package</button><button className="primary" onClick={() => setModal('create')}>Create skill</button></div></div>
    <div className="skill-filters"><label>Search skills<input type="search" value={query} onChange={e => setQuery(e.target.value)} /></label>
      <label>Category<select value={category} onChange={e => setCategory(e.target.value)}><option value="">All categories</option>{[...new Set(data?.packages.map(p => p.category).filter(Boolean))].map(c => <option key={c}>{c}</option>)}</select></label>
      <label>Source<select value={source} onChange={e => setSource(e.target.value)}><option value="">All sources</option>{['directory','zip','git','editor'].map(k => <option key={k}>{k}</option>)}</select></label>
      {!project && <label>Project<select value={projectFilter} onChange={e => setProjectFilter(e.target.value)}><option value="">All projects</option>{projects.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
      <label>Package compatibility<select value={agent} onChange={e => setAgent(e.target.value)}><option value="">All agents</option>{['Codex','Claude Code','Devin CLI'].map(a => <option key={a}>{a}</option>)}</select></label>
      <label>Status<select value={status} onChange={e => setStatus(e.target.value)}><option value="">All statuses</option><option>Installed</option><option>Uninstalled</option></select></label>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className="page-grid"><section className="page-card"><h3>Packages</h3>
      {packages.map(p => { const r = data!.revisions.find(r => r.packageId === p.id && r.id === p.latest)!
        return <button className="skill-row" aria-pressed={p.id === id} key={p.id} onClick={() => { select(p.id); setVersion(p.latest) }}>
          <strong>{r.name}</strong><span>{r.description}</span><small>{p.category || r.source.kind} · {p.latest.slice(0,10)}</small></button> })}
      {!packages.length && <p>{data ? 'No matching packages.' : 'Loading packages…'}</p>}
    </section>
    {selected && revision && data && <section className="page-card"><h2>{revision.name}</h2><p>{revision.description}</p>
      <label>Package revision<select value={revision.id} onChange={e => setVersion(e.target.value)}>{revisions.map(r =>
        <option key={r.id} value={r.id}>{r.displayVersion && r.displayVersion + ' · '}{r.id.slice(0,12)} · {new Date(r.created).toLocaleString()}</option>)}</select></label>
      <p>{revision.source.kind} · {revision.source.locator} {revision.source.subdirectory} {revision.source.commit}</p>
      <details><summary>Agent compatibility</summary>{(['Codex','Claude Code','Devin CLI'] as const).map(agent =>
        <p key={agent}>{agent} · {revision.restrictions?.[agent] || 'Compatible package format. Check native discovery for invocation.'}</p>)}</details>
      <label>Package category<input key={id + selected.category} defaultValue={selected.category} onBlur={e => {
        const category = e.target.value
        if (category !== selected.category) void run(async () => { await skillPost('category',{ id,category }); changed() })
      }} /></label>
      <details><summary>Package tree ({revision.files.length} files)</summary><ul>{[...revision.directories.map(d => d + '/'),...revision.files.map(f => f.path)].sort().map(p => <li key={p}><code>{p}</code></li>)}</ul></details>
      <div className="editor-tools"><button disabled={selected.removed} onClick={() => setModal('edit')}>Edit package</button>
        {revisions.some(r => r.source.kind !== 'editor') && <button disabled={busy || selected.removed} onClick={() => void run(async () => {
          const result = await skillPost<NonNullable<typeof upstream>>('check-source',{id,expected:selected.latest})
          setUpstream({...result,id,expected:selected.latest})
        })}>Check source for updates</button>}
        <button onClick={() => void run(async () => { const result = await skillPost<{token:string}>('remove-library',{ id }); setRemoveToken(result.token); setModal('remove') })}>Remove library entry</button></div>
      <ProjectSkills key={id + revision.id} projects={projects} project={project} revision={revision} data={data} inventory={inventory} changed={changed} />
    </section>}</div>
    {Object.entries(inventory).filter(([id,inv]) => (!projectFilter || projectFilter === id) && (!agent || inv.agent === agent)).map(([key,inv]) =>
      <section className="page-card" key={key}><h3>{projects.find(p => p.id === key)?.name || 'User skills'} · {inv.agent}</h3>
        {inv.issues.map(issue => <p key={issue}>{issue}</p>)}
        {!inv.copies.length && <p>No skill copies observed.</p>}
        {inv.copies.filter(c => matches(c.name + ' ' + c.description) && status !== 'Uninstalled' && (!source && !category || packages.some(p => p.id === c.packageId))).map(c => <details key={c.destination}>
          <summary>{c.name} · {c.scope === 'user' ? 'Inherited' : 'Project'} · {c.owner} · {c.health}</summary>
          <p>{c.description}</p><code>{c.destination}</code><p>{c.reason}{c.hidden && ' Hidden from picker.'}</p>
          {c.nativeEnabled !== undefined && c.owner !== 'framework' && <button disabled={busy} onClick={() => void run(async () =>
            setConfig(await skillPost('config-preview',{project:key,destination:c.destination,enabled:!c.nativeEnabled})))}>
            Preview native {c.nativeEnabled ? 'disable' : 'enable'}</button>}
          {c.owner === 'framework' && openSetup && <button onClick={() => openSetup(key)}>Open Framework setup</button>}
          {c.owner === 'external' && <button onClick={() => { setKind('directory'); setLocator(c.destination); openImport() }}>Import this copy</button>}
          {c.owner === 'external' && c.fingerprint && <label className="check"><input type="checkbox" checked={c.hidden} onChange={e => {
            const hidden = e.target.checked
            void run(async () => { await skillPost('picker',{ project:key,agent:inv.agent,destination:c.destination,hidden }); changed() })
          }} />Hidden from picker</label>}
          {c.packageId && <button onClick={() => { select(c.packageId!); setVersion(c.revision || '') }}>Manage revision</button>}
          {c.health === 'modified' && c.scope === 'project' && c.packageId && <button onClick={() => void run(async () => saved(await skillPost('customize',{
            id:c.packageId,project:key,revision:c.revision,destination:c.destination,expected:data?.packages.find(p => p.id === c.packageId)?.latest,
          })))}>Save customized revision</button>}
        </details>)}</section>)}
    {notice && <p role="status">{notice}</p>}
    {upstream && <Dialog title="Review source revision" close={() => setUpstream(undefined)}><p>{upstream.source.locator} {upstream.source.commit}</p>
      {(['added','changed','removed'] as const).map(k => !!upstream[k].length && <p key={k}>{k} · {upstream[k].join(', ')}</p>)}
      {upstream.directoriesChanged && <p>Package directories changed.</p>}
      {!upstream.added.length && !upstream.changed.length && !upstream.removed.length && !upstream.directoriesChanged && <p>The source files match the current revision.</p>}
      <button disabled={busy} onClick={() => void run(async () => { const result = await skillPost<SkillRevision>('import',upstream); setUpstream(undefined); saved(result) })}>Publish library revision</button>
      <button onClick={() => setUpstream(undefined)}>Cancel</button>{error && <p role="alert">{error}</p>}</Dialog>}
    {config && <Dialog title="Review Codex configuration" close={() => setConfig(undefined)}>
      <p>{config.enabled ? 'Enable' : 'Disable'} native access to <code>{config.skill}</code></p>
      <p>User configuration · {config.file}</p><p>Projects sharing this configuration · {config.affected.map(id => projects.find(p => p.id === id)?.name || id).join(', ')}</p>
      <button disabled={busy} onClick={() => void run(async () => {
        const result = await skillPost<{message:string}>('config-apply',{token:config.token})
        setNotice(result.message); setConfig(undefined); changed()
      })}>Approve configuration change</button><button onClick={() => setConfig(undefined)}>Cancel</button>
      {error && <p role="alert">{error}</p>}
    </Dialog>}
    {(modal === 'edit' || modal === 'create') && <SkillEditor revision={modal === 'edit' ? revision : undefined} project={project?.id} close={() => setModal('')} saved={saved} />}
    {modal === 'remove' && <Dialog title="Remove library entry" close={() => setModal('')}><p>Existing installations and assignment history will be retained.</p>
      <ul>{data?.receipts.filter(r => r.packageId === id).map(r => <li key={r.destination}>{r.destination}</li>)}
        {data?.assignments.filter(a => a.packageId === id).map(a => <li key={a.project}>{projects.find(p => p.id === a.project)?.name}</li>)}</ul>
      <button disabled={busy} onClick={() => void run(async () => { await skillPost('remove-library',{ id,token:removeToken }); select(''); setModal(''); changed() })}>Confirm removal</button>
      {error && <p role="alert">{error}</p>}</Dialog>}
    {modal === 'import' && <Dialog title="Import skill package" close={closeImport}><fieldset disabled={busy}>
      <label>Source type<select value={kind} onChange={e => { setKind(e.target.value as SkillSource['kind']); setChoices(undefined) }}>
        <option value="directory">Local directory</option><option value="zip">ZIP archive</option><option value="git">Git repository</option></select></label>
      <label>{kind === 'git' ? 'Repository path or GitHub HTTPS URL' : 'Absolute source path'}<input value={locator} onChange={e => { setLocator(e.target.value); setChoices(undefined) }} /></label>
      {kind === 'git' && <label>Git ref<input value={ref} onChange={e => { setRef(e.target.value); setChoices(undefined) }} /></label>}
      {project && <label className="check"><input type="checkbox" checked={privatePackage} onChange={e => setPrivate(e.target.checked)} />Repository-only package</label>}
      {choices && <label>Package directory<select value={subdirectory} onChange={e => setDirectory(e.target.value)}>{choices.map(c => <option key={c} value={c}>{c || 'Source root'}</option>)}</select></label>}
      <button className="primary" onClick={() => void run(async () => {
        const source = { kind,locator,ref,subdirectory:choices ? subdirectory : undefined }
        const request = new AbortController()
        importRequest.current = request
        try {
          if (!choices) {
            const result = await api<{ choices:string[] }>('/api/skills/import','POST',{source,inspect:true},request.signal)
            setChoices(result.choices); setDirectory(result.choices[0])
          } else saved(await api('/api/skills/import','POST',{source,project:privatePackage ? project?.id : undefined},request.signal))
        } catch (err) { if (!request.signal.aborted) throw err }
      })}>{choices ? 'Import selected package' : 'Find packages'}</button>
      {error && <p role="alert">{error}</p>}
    </fieldset></Dialog>}
  </div>
}
