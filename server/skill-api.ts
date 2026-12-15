import path from 'node:path'
import { findTool } from './environment.ts'
import { catalog, revisionFor, SkillLibrary } from './skill-library.ts'
import { SkillInstaller } from './skill-installation.ts'
import { nativeSkillConfiguration } from './skill-configuration.ts'
import { acquireSource } from './skill-sources.ts'
import { diskInventory, effectiveInventory, stageInventory, userInventories } from './skill-inventory.ts'
import { checkedPath, digest, invalid, PackageTree, readTree, safeName } from './skill-packages.ts'
import { RequestError } from './repository.ts'
import type { WorkspaceStore } from './store.ts'

export function skillsApi(store: WorkspaceStore, data: string) {
  const library = new SkillLibrary(store, data)
  const installer = new SkillInstaller(library)
  const config = nativeSkillConfiguration(store)
  return async (resource: string, method: string, query: URLSearchParams, input: Record<string, any>, signal?:AbortSignal) => {
    if (method === 'GET') {
      if (resource === 'catalog') return catalog(store)
      if (resource === 'user-inventory') return userInventories(store)
      if (resource === 'inventory') {
        const project = query.get('project') || '', scope = query.get('scope') || ''
        return query.has('native') ? effectiveInventory(store,project,scope) : diskInventory(store,project,scope)
      }
      if (resource === 'file') {
        const tree = library.read(query.get('id') || '', query.get('revision') || '')
        const entry = tree.files.get(query.get('path') || '')
        if (!entry) throw new RequestError(404, 'Choose a package file.')
        return { base64: entry.bytes.toString('base64'), executable: entry.executable }
      }
    }
    if (method !== 'POST') throw new RequestError(404, 'Unknown skill operation.')
    if (resource === 'check-source') {
      const current = revisionFor(store,input.id,input.expected)
      const imported = catalog(store).revisions.find(r => r.packageId === input.id && r.source.kind !== 'editor')
      if (!imported) invalid('This package has no import source.')
      const next = await acquireSource(imported.source,findTool('git',store.toolPaths()))
      if (!next.tree || !next.source) invalid('Select the package directory again.')
      const before = new Map(current.files.map(f => [f.path,f])), after = next.tree.manifest()
      return { source:next.source, fingerprint:next.tree.fingerprint(), added:after.filter(f => !before.has(f.path)).map(f => f.path),
        changed:after.filter(f => before.has(f.path) && (before.get(f.path)!.digest !== f.digest || before.get(f.path)!.executable !== f.executable)).map(f => f.path),
        removed:current.files.filter(f => !after.some(n => n.path === f.path)).map(f => f.path),
        directoriesChanged:JSON.stringify(current.directories) !== JSON.stringify([...next.tree.directories].sort()) }
    }
    if (resource === 'import') {
      const result = await acquireSource(input.source, findTool('git',store.toolPaths()),signal)
      signal?.throwIfAborted()
      if (!result.tree || !result.source || input.inspect === true) return { choices: result.choices }
      if (input.fingerprint && (input.fingerprint !== result.tree.fingerprint() || input.source.commit !== result.source.commit)) throw new RequestError(409,'The source changed. Check the revision again.')
      const provenance = result.source
      const data = catalog(store)
      const previous = input.id ? undefined : data.packages.find(p => !p.removed && p.project === (input.project || '') &&
        data.revisions.some(r => r.packageId === p.id && r.source.kind === provenance.kind &&
          r.source.locator === provenance.locator && r.source.subdirectory === provenance.subdirectory))
      return library.publish(result.tree,provenance,{ id:input.id || previous?.id, expected:input.expected ?? previous?.latest, project:input.project })
    }
    if (resource === 'save') {
      if (!Array.isArray(input.changes) || input.changes.length > 512) invalid('Provide up to 512 file changes.')
      const base = input.id ? library.read(input.id,input.expected) : new PackageTree()
      const changes = new Map<string, { data: Buffer; executable: boolean } | 'directory' | null>()
      for (const item of input.changes) {
        const file = safeName(item?.path)
        if (changes.has(file)) invalid('Duplicate edit: ' + file)
        if (item.remove === true) changes.set(file,null)
        else if (item.directory === true) changes.set(file,'directory')
        else {
          if (typeof item.base64 !== 'string' || item.base64.length > 5600000) invalid('Invalid file contents.')
          const data = Buffer.from(item.base64,'base64')
          if (data.toString('base64') !== item.base64) invalid('Invalid file encoding.')
          changes.set(file,{ data, executable: item.executable ?? base.files.get(file)?.executable ?? false })
        }
      }
      const tree = new PackageTree()
      const deleted = [...changes].filter(([,v]) => v === null).map(([k]) => k)
      const keep = (p: string) => !changes.has(p) && !deleted.some(dir => p.startsWith(dir + '/'))
      for (const dir of base.directories) if (keep(dir)) tree.add(dir)
      for (const [file,entry] of base.files) if (keep(file)) tree.add(file,entry.bytes,entry.executable)
      for (const [file,entry] of changes) {
        if (entry === 'directory') tree.add(file)
        else if (entry) tree.add(file,entry.data,entry.executable)
      }
      return library.publish(tree,{ kind:'editor', locator:input.id || '', subdirectory:'' },{ id:input.id, expected:input.expected, project:input.project })
    }
    if (resource === 'preview') return installer.preview({ project:input.project, packageId:input.packageId, revision:input.revision, scope:input.scope, action:input.action })
    if (resource === 'apply') return installer.apply(input.token)
    if (resource === 'config-preview') return config.preview({project:input.project,destination:input.destination,enabled:input.enabled})
    if (resource === 'config-apply') return config.apply(input.token)
    if (resource === 'picker') {
      const inv = stageInventory(store,input.project,'')
      if (inv.agent !== input.agent || !inv.copies.some(c => c.destination === input.destination) || typeof input.hidden !== 'boolean')
        throw new RequestError(409,'Refresh skill discovery before changing picker visibility.')
      if (input.hidden) store.db.prepare('INSERT OR IGNORE INTO skill_picker_preferences VALUES(?,?,?)').run(input.project,inv.agent,input.destination)
      else store.db.prepare('DELETE FROM skill_picker_preferences WHERE project=? AND agent=? AND destination=?').run(input.project,inv.agent,input.destination)
      return {}
    }
    if (resource === 'customize') {
      const row = diskInventory(store,input.project).copies.find(c => c.destination === input.destination && c.packageId === input.id && c.owner === 'managed')
      if (!row || row.scope !== 'project' || row.revision !== input.revision) throw new RequestError(409,'Refresh the installed location.')
      const root = String(store.project(input.project).root)
      const tree = readTree(checkedPath(root,path.relative(root,row.destination).split(path.sep).join('/')))
      return library.publish(tree,{ kind:'directory', locator:row.destination, subdirectory:'' },{ id:input.id, expected:input.expected })
    }
    return store.transaction(() => {
      const data = catalog(store)
      const pkg = data.packages.find(p => p.id === input.id)
      if (!pkg) throw new RequestError(404,'Choose a library package.')
      if (resource === 'category') {
        if (typeof input.category !== 'string' || input.category.length > 100) invalid('Enter a category of up to 100 characters.')
        store.db.prepare('UPDATE skill_packages SET category=? WHERE id=?').run(input.category.trim(),pkg.id)
      } else if (resource === 'remove-library') {
        const assignments = data.assignments.filter(a => a.packageId === pkg.id)
        const receipts = data.receipts.filter(r => r.packageId === pkg.id)
        const token = digest(JSON.stringify([pkg,assignments,receipts]))
        if (!input.token) return { token, assignments, receipts }
        if (input.token !== token) throw new RequestError(409,'Library dependencies changed. Preview removal again.')
        store.db.prepare('UPDATE skill_packages SET removed=1 WHERE id=?').run(pkg.id)
      } else if (resource === 'assignment') {
        store.project(input.project)
        if (pkg.project && pkg.project !== input.project) invalid('Repository-only package.')
        if (input.unassign === true) store.db.prepare('DELETE FROM skill_assignments WHERE project=? AND packageId=?').run(input.project,pkg.id)
        else {
          if (pkg.removed || typeof input.pinned !== 'boolean' || typeof input.hidden !== 'boolean') invalid('Invalid assignment.')
          revisionFor(store,pkg.id,input.revision)
          store.db.prepare('INSERT OR REPLACE INTO skill_assignments VALUES(?,?,?,?,?)').run(input.project,pkg.id,input.revision,+input.pinned,+input.hidden)
        }
      } else throw new RequestError(404,'Unknown skill operation.')
      return {}
    })
  }
}
