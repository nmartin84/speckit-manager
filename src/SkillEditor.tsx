import { useEffect, useState } from 'react'
import { isMap, parseDocument } from 'yaml'
import type { SkillRevision } from '../shared/skills'
import { api, message } from './api'
import { Dialog } from './Dialog'
import { ChatMessage } from './ChatMessage'

type Edit = { base64?: string; remove?: boolean; directory?: boolean }
function encode(bytes: Uint8Array) {
  let text = ''
  for (let i = 0; i < bytes.length; i += 16384) text += String.fromCharCode(...bytes.subarray(i,i+16384))
  return btoa(text)
}
const encoded = (text: string) => encode(new TextEncoder().encode(text))
const initial = '---\nname: new-skill\ndescription: Describe when to use this skill.\n---\n\n'
export function SkillEditor({ revision, project, close, saved }: {
  revision?: SkillRevision; project?: string; close(): void; saved(revision: SkillRevision): void
}) {
  const [file, select] = useState('SKILL.md')
  const [cache, setCache] = useState<Record<string,string>>({})
  const [changes, setChanges] = useState<Record<string,Edit>>(revision ? {} : { 'SKILL.md': { base64: encoded(initial) } })
  const [newPath, setPath] = useState('')
  const [preview, setPreview] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const dirs = new Set([...(revision?.directories ?? []), ...Object.keys(changes).filter(p => changes[p].directory)])
  const files = [...new Set([...(revision?.files.map(f => f.path) ?? []), ...dirs, ...Object.keys(changes)])].sort()
    .filter(p => !Object.entries(changes).some(([dir,change]) => change.remove && (p === dir || p.startsWith(dir + '/'))))
  const base64 = changes[file]?.base64 ?? cache[file]
  useEffect(() => {
    let active = true
    if (revision && base64 === undefined && revision.files.some(f => f.path === file))
      api<{ base64:string }>('/api/skills/file?' + new URLSearchParams({ id: revision.packageId, revision:revision.id, path:file }))
        .then(r => { if (active) setCache(c => ({ ...c,[file]:r.base64 })) }).catch(e => { if (active) setError(message(e)) })
    return () => { active = false }
  }, [revision, file, base64])
  let text: string | undefined
  if (base64 !== undefined) try {
    text = new TextDecoder('utf-8',{ fatal:true, ignoreBOM:true }).decode(Uint8Array.from(atob(base64),c => c.charCodeAt(0)))
    if (text.includes('\0')) text = undefined
  } catch { /* Binary asset. */ }
  function change(path: string, value: Edit) { setChanges(c => ({ ...c,[path]:value })) }
  const header = file === 'SKILL.md' && text?.match(/^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/)
  const doc = header ? parseDocument(header[2]) : undefined
  async function save() {
    setBusy(true); setError('')
    try { saved(await api<SkillRevision>('/api/skills/save','POST',{ id:revision?.packageId, expected:revision?.id, project,
      changes:Object.entries(changes).map(([path,edit]) => ({ path,...edit })) })) }
    catch (e) { setError(message(e)) } finally { setBusy(false) }
  }
  function add(path: string, edit: Edit) {
    if (!path.trim() || files.includes(path)) { setError('Enter a new package-relative path.'); return }
    change(path, edit); select(path); setPath(''); setError('')
  }
  return <Dialog title={revision ? 'Edit skill package' : 'Create skill package'} close={close}>
    <fieldset disabled={busy} className="skill-editor">
      <label>Package tree<select value={file} onChange={e => select(e.target.value)}>{files.map(p => <option key={p} value={p}>{p}{dirs.has(p) ? '/' : ''}</option>)}</select></label>
      <label>New package path<input value={newPath} onChange={e => setPath(e.target.value)} placeholder="references/example.md" /></label>
      <div className="editor-tools"><button onClick={() => add(newPath,{ base64:'' })}>Add file</button>
        <button onClick={() => add(newPath,{ directory:true })}>Add directory</button>
        {file !== 'SKILL.md' && <button onClick={() => { change(file,{ remove:true }); select('SKILL.md') }}>Remove selected</button>}</div>
      <label>Import asset<input type="file" onChange={async e => {
        const asset = e.target.files?.[0]; e.target.value = ''
        if (!asset) return
        if (asset.size > 4*1024*1024) return setError('Choose an asset of up to 4 MiB.')
        try { add(newPath || asset.name,{ base64:encode(new Uint8Array(await asset.arrayBuffer())) }) } catch (err) { setError(message(err)) }
      }} /></label>
      {doc && isMap(doc.contents) && !doc.errors.length && header && (['name','description'] as const).map(key =>
        <label key={key}>Skill {key}<input value={String(doc.get(key) ?? '')} onChange={e => {
          doc.set(key,e.target.value); change(file,{ base64:encoded('---\n' + doc.toString() + '---\n' + text!.slice(header[0].length)) })
        }} /></label>)}
      {text !== undefined && <><label>{file}<textarea rows={10} value={text} spellCheck={false}
        onChange={e => change(file,{ base64:encoded(e.target.value) })} /></label>
        {/\.md$/i.test(file) && <><button aria-pressed={preview} onClick={() => setPreview(!preview)}>Markdown preview</button>
          {preview && <ChatMessage inert source={header ? text.slice(header[0].length) : text} />}</>}</>}
      {base64 !== undefined && <a download={file.split('/').pop()} href={'data:application/octet-stream;base64,' + base64}>Download selected file</a>}
      <div className="editor-tools"><button className="primary" onClick={() => void save()}>Save revision</button><button onClick={close}>Cancel</button></div>
      {error && <p role="alert">{error}</p>}
    </fieldset>
  </Dialog>
}
