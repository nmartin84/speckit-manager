import fs from 'node:fs'
import { randomUUID } from 'node:crypto'
import { homedir } from 'node:os'
import path from 'node:path'
import type { WorkspaceStore } from './store.ts'
import { RequestError } from './repository.ts'
import { checkedPath, digest, readRegularFile } from './skill-packages.ts'
import { codexRequest } from './skill-adapters.ts'
import { effectiveInventory } from './skill-inventory.ts'

type Selection = { project:string; destination:string; enabled:boolean }
export function nativeSkillConfiguration(store: WorkspaceStore) {
  const approvals = new Map<string,{ selection:Selection; signature:string; expires:number }>()
  async function plan(selection: Selection) {
    const {project,destination,enabled} = selection
    const row = store.project(project), cwd = String(row.root)
    if (row.agent !== 'Codex' || typeof enabled !== 'boolean') throw new RequestError(409,'Path-specific configuration requires Codex.')
    const inv = await effectiveInventory(store,project)
    const copy = inv.copies.find(c => c.destination === destination)
    if (!copy?.fingerprint || typeof copy.nativeEnabled !== 'boolean' || copy.owner === 'framework' || copy.nativeEnabled === enabled)
      throw new RequestError(409,'Choose a change for a confirmed native copy. Framework actions use Framework setup.')
    const skill = checkedPath(destination,'SKILL.md'), paths = store.toolPaths()
    const config = await codexRequest(cwd,paths,'config/read',{cwd,includeLayers:true})
    const layer = config.layers?.find((l:{name:{type:string;profile?:string}}) => l.name.type === 'user' && !l.name.profile)
    const home = path.resolve(process.env.CODEX_HOME || path.join(homedir(),'.codex'))
    const file = checkedPath(home,'config.toml',true)
    if (!layer?.version || layer.disabledReason || typeof layer.name.file !== 'string' || path.relative(file,layer.name.file))
      throw new RequestError(409,'Codex did not confirm the writable user configuration layer.')
    const entries = layer.config?.skills?.config ?? []
    if (!Array.isArray(entries)) throw new RequestError(409,'Unrecognized Codex skill configuration.')
    const matches = entries.filter(e => typeof e?.path === 'string' && !path.relative(e.path,skill))
    if (matches.length > 1) throw new RequestError(409,'Codex configuration has duplicate selectors for this path.')
    const value = matches.length ? entries.map(e => e === matches[0] ? {...e,enabled} : e) : [...entries,{path:skill,enabled}]
    const affected = store.projects().filter(p => p.agent === 'Codex').map(p => String(p.id)).sort()
    const preview = {destination,skill,file,enabled,affected}
    const identity = fs.statSync(destination)
    const configStat = fs.lstatSync(file,{throwIfNoEntry:false})
    const configDigest = configStat ? digest(readRegularFile(home,'config.toml',configStat)) : ''
    const signature = digest(JSON.stringify([preview,project,cwd,copy.fingerprint,copy.owner,layer.version,configDigest,paths.codex,identity.dev,identity.ino]))
    return { preview,signature,cwd,paths,params:{filePath:file,expectedVersion:layer.version,keyPath:'skills.config',mergeStrategy:'replace',value} }
  }
  return {
    async preview(selection: Selection) {
      const result = await plan(selection), token = randomUUID()
      for (const [key,a] of approvals) if (a.expires < Date.now()) approvals.delete(key)
      if (approvals.size >= 500) approvals.delete(approvals.keys().next().value!)
      approvals.set(token,{selection,signature:result.signature,expires:Date.now()+300000})
      return {...result.preview,token}
    },
    async apply(token:string) {
      const a = approvals.get(token)
      approvals.delete(token)
      if (!a || a.expires < Date.now()) throw new RequestError(409,'Refresh the native configuration preview.')
      const {preview,signature,cwd,paths,params} = await plan(a.selection)
      if (signature !== a.signature || store.project(a.selection.project).agent !== 'Codex') throw new RequestError(409,'Native configuration changed. Preview again.')
      store.transaction(() => {
        for (const id of preview.affected) {
          store.assertIdle(id)
          store.db.prepare('INSERT INTO framework_setup(project,owner) VALUES(?,?)').run(id,process.pid)
        }
      })
      try {
        await codexRequest(cwd,paths,'config/value/write',params)
        const inv = await effectiveInventory(store,a.selection.project)
        const confirmed = inv.copies.find(c => c.destination === preview.destination)?.nativeEnabled === preview.enabled
        return { confirmed, message:confirmed ? 'Verified in a new Codex app-server. Existing native sessions may require a restart.' :
          'Configuration saved. Restart Codex and refresh discovery to verify its effect.' }
      } finally {
        store.transaction(() => { for (const id of preview.affected) store.db.prepare('DELETE FROM framework_setup WHERE project=? AND owner=?').run(id,process.pid) })
      }
    },
  }
}
