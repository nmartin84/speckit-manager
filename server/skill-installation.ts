import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { SkillPreview, SkillReceipt, SkillScope } from '../shared/skills.ts'
import { frameworkOwnsSkill } from './frameworks.ts'
import { skillsAdapter } from './skill-adapters.ts'
import { checkedPath, digest, PackageTree, readTree, within } from './skill-packages.ts'
import { catalog, revisionFor, SkillLibrary } from './skill-library.ts'
import { RequestError } from './repository.ts'

type Request = { project: string; packageId: string; revision: string; scope: SkillScope; action: 'install' | 'remove' }
type Journal = { receipt: SkillReceipt; action: Request['action']; base: string; relative: string; scratch: string; before: string; after: string; keepBackup: boolean }
function conflict(message: string): never { throw new RequestError(409, message) }
function fingerprint(tree: PackageTree | undefined) {
  if (!tree) return ''
  return digest(JSON.stringify([tree.manifest().map(f => process.platform === 'win32' ? { ...f, executable: false } : f), [...tree.directories].sort()]))
}
function snapshot(file: string) { return fs.existsSync(file) ? readTree(file) : undefined }
export class SkillInstaller {
  library: SkillLibrary
  approvals = new Map<string, { request: Request; signature: string; expires: number }>()
  constructor(library: SkillLibrary) { this.library = library; this.recover() }
  private plan(input: Request, ownDestination = '') {
    const { store } = this.library
    if (!['install','remove'].includes(input.action) || !['project','user'].includes(input.scope)) conflict('Choose a native operation and scope.')
    const project = store.project(input.project)
    const agent = String(project.agent), root = String(project.root)
    const data = catalog(store)
    const pkg = data.packages.find(p => p.id === input.packageId)
    if (!pkg || pkg.removed && input.action !== 'remove' || pkg.project && (pkg.project !== project.id || input.scope !== 'project'))
      conflict('This package is unavailable for that scope.')
    const revision = revisionFor(store, pkg.id, input.revision)
    const assignment = data.assignments.find(a => a.project === project.id && a.packageId === pkg.id)
    if (input.action === 'install' && assignment?.pinned && assignment.revision !== revision.id) conflict('Unpin this assignment before changing its revision.')
    if (input.scope === 'project' && !project.writable) conflict('Enable workspace edits in Project settings.')
    const { base, relative } = skillsAdapter(agent).location(root, input.scope)
    const location = relative + '/' + revision.name
    const dest = checkedPath(base, location, true)
    for (const registered of store.projects()) {
      const ownerRoot = String(registered.root)
      if (within(ownerRoot,dest) && frameworkOwnsSkill(ownerRoot,path.relative(ownerRoot,dest).split(path.sep).join('/'),String(registered.agent)))
        conflict('Use Framework setup to maintain this package.')
    }
    if (within(this.library.root,dest) || within(dest,this.library.root)) conflict('Library storage overlaps the native destination.')
    const receipt = data.receipts.find(r => !path.relative(dest, r.destination))
    if (receipt && receipt.packageId !== pkg.id) conflict('Another library package owns this destination.')
    if (input.action === 'remove' && (!receipt || receipt.revision !== revision.id)) conflict('Choose the currently installed managed revision.')
    const live = snapshot(dest)
    const candidate = input.action === 'install' ? this.library.read(pkg.id, revision.id) : new PackageTree()
    const installed = receipt && revisionFor(store, receipt.packageId, receipt.revision)
    const owned = new Map(installed?.files.map(f => [f.path, f]) ?? [])
    const desired = new PackageTree()
    const affected = store.projects().filter(p => {
      if (p.id === project.id || within(String(p.root),dest)) return true
      if (input.scope !== 'user') return false
      try { return skillsAdapter(String(p.agent)).roots(String(p.root)).some(location => within(location.root,dest)) }
      catch { return true } // Include projects whose import configuration could not be inspected.
    }).map(p => String(p.id)).sort()
    for (const id of affected) store.assertIdle(id,ownDestination)
    const plan: Omit<SkillPreview,'token'> = { action: input.action, destination: dest, revision: revision.id, scope: input.scope,
      owner: receipt ? 'managed' : live ? 'external' : 'new', affected, add: [], remove: [], keep: [], replace: [], modified: [], pinned: !!assignment?.pinned }
    for (const dir of candidate.directories) desired.add(dir)
    for (const [file, entry] of candidate.files) desired.add(file, entry.bytes, entry.executable)
    for (const file of live?.manifest() ?? []) {
      const target = candidate.files.get(file.path)
      const previous = owned.get(file.path)
      const changed = !previous || previous.digest !== file.digest || process.platform !== 'win32' && file.executable !== previous.executable
      if (changed) plan.modified.push(file.path)
      if (target) {
        if (file.digest !== digest(target.bytes) || process.platform !== 'win32' && file.executable !== target.executable) plan.replace.push(file.path)
        else plan.keep.push(file.path)
      } else if (changed) {
        const entry = live!.files.get(file.path)!
        desired.add(file.path, entry.bytes, entry.executable)
        plan.keep.push(file.path)
      } else plan.remove.push(file.path)
    }
    for (const dir of live?.directories ?? []) if (!installed?.directories.includes(dir)) desired.add(dir)
    for (const file of candidate.files.keys()) if (!live?.files.has(file)) plan.add.push(file)
    if (input.scope === 'user' && input.action === 'install') {
      const otherPin = data.assignments.find(a => a.project !== input.project && affected.includes(a.project) &&
        a.packageId === pkg.id && a.pinned && a.revision !== input.revision &&
        !data.receipts.some(r => r.project === a.project && r.packageId === pkg.id && r.scope === 'project' && r.revision === a.revision))
      if (otherPin) conflict('This shared destination would change the pinned copy for ' + store.project(otherPin.project).name + '. Choose project scope.')
    }
    const before = fingerprint(live)
    const after = fingerprint(input.action === 'remove' && !desired.files.size && !desired.directories.size ? undefined : desired)
    const parents = [base, ...location.split('/').map((_,i) => path.join(base,...location.split('/').slice(0,i+1)))]
      .map(p => { const stat = fs.lstatSync(p, { throwIfNoEntry:false }); return stat && [stat.dev,stat.ino] })
    const signature = digest(JSON.stringify([input, agent, pkg, assignment, receipt, plan, before, after, parents]))
    const next: SkillReceipt = { destination: dest, agent, project: input.project, scope: input.scope, packageId: pkg.id, revision: revision.id }
    return { plan, signature, base, location, before, after, desired, next }
  }
  preview(input: Request): SkillPreview {
    const { plan, signature } = this.plan(input)
    const token = randomUUID()
    for (const [key,v] of this.approvals) if (v.expires < Date.now()) this.approvals.delete(key)
    if (this.approvals.size >= 500) this.approvals.delete(this.approvals.keys().next().value!)
    this.approvals.set(token, { request: { ...input }, signature, expires: Date.now() + 300000 })
    return { ...plan, token }
  }
  apply(token: string) {
    const approved = this.approvals.get(token)
    this.approvals.delete(token)
    if (!approved || approved.expires < Date.now()) conflict('Approval expired. Preview the destination again.')
    const { store } = this.library
    const { plan, base, location, before, after, desired, next, signature } = this.plan(approved.request)
    if (signature !== approved.signature) conflict('The destination or assignment changed. Refresh the preview.')
    const journal: Journal = { receipt: next, action: plan.action, base, relative: location, before, after,
      scratch: '.spec-manager-skill-' + randomUUID(), keepBackup: !!plan.modified.length }
    const scratch = checkedPath(base, journal.scratch, true)
    store.transaction(() => {
      if (store.db.prepare('SELECT 1 FROM skill_operations WHERE destination=?').get(next.destination)) conflict('An installation at this location needs recovery.')
      store.db.prepare('INSERT INTO skill_operations VALUES(?,?)').run(next.destination, JSON.stringify({ ...journal, affected:plan.affected, owner: process.pid }))
    })
    let moved = false, stagedHere = false
    try {
      store.transaction(() => {
        if (this.plan(approved.request,next.destination).signature !== signature) conflict('Destination changed. Preview again.')
        fs.mkdirSync(scratch, { mode: 0o700 })
        stagedHere = true
        const staged = path.join(scratch, 'next')
        if (after) {
          fs.mkdirSync(staged)
          desired.write(staged)
          if (fingerprint(readTree(staged)) !== after) conflict('Staged files failed verification.')
        }
        fs.writeFileSync(path.join(scratch,'ready'),signature,{flag:'wx'})
        const dest = checkedPath(base, location, true)
        if (fingerprint(snapshot(dest)) !== before) conflict('Files changed during staging.')
        fs.mkdirSync(path.dirname(dest), { recursive: true })
        checkedPath(base, location, true)
        if (before) {
          const previous = path.join(scratch,'previous')
          fs.renameSync(dest,previous)
          moved = true
          if (fingerprint(readTree(previous)) !== before) {
            if (!fs.existsSync(dest)) { fs.renameSync(previous,dest); moved = false }
            conflict('The original files changed. Refresh the preview.')
          }
        }
        if (after) { fs.renameSync(staged,dest); moved = true }
        if (fingerprint(snapshot(dest)) !== after) conflict('Installed files failed verification.')
        this.record(journal)
      })
    } catch (error) {
      if (moved) this.reconcile(journal)
      else {
        store.db.prepare('DELETE FROM skill_operations WHERE destination=?').run(next.destination)
        if (stagedHere) fs.rmSync(checkedPath(base,journal.scratch),{recursive:true,force:true})
      }
      throw error
    }
    if (!journal.keepBackup) fs.rmSync(scratch, { force: true, recursive: true })
    return { ...plan, backup: journal.keepBackup && before ? path.join(scratch,'previous') : undefined }
  }
  private record(j: Journal) {
    const { db } = this.library.store
    const r = j.receipt
    if (j.action === 'remove') db.prepare('DELETE FROM skill_receipts WHERE destination=?').run(r.destination)
    else {
      db.prepare('INSERT OR REPLACE INTO skill_receipts VALUES(?,?,?,?,?,?)').run(r.destination,r.project,r.agent,r.scope,r.packageId,r.revision)
      db.prepare('INSERT INTO skill_assignments VALUES(?,?,?,0,0) ON CONFLICT(project,packageId) DO UPDATE SET revision=excluded.revision').run(r.project,r.packageId,r.revision)
    }
    db.prepare('DELETE FROM skill_operations WHERE destination=?').run(r.destination)
  }
  private reconcile(j: Journal) {
    const { store } = this.library
    store.transaction(() => {
      const dest = checkedPath(j.base,j.relative,true)
      const scratch = checkedPath(j.base,j.scratch,true)
      const live = fingerprint(snapshot(dest))
      const backup = path.join(scratch,'previous')
      if (live === j.after && fs.existsSync(scratch) && !fs.existsSync(path.join(scratch,'next')) &&
          (j.before ? fs.existsSync(backup) : !!j.after)) this.record(j)
      else {
        if (!live && j.before && fs.existsSync(backup) && fingerprint(readTree(checkedPath(scratch,'previous'))) === j.before)
          fs.renameSync(backup,dest)
        else if (live !== j.before && (fs.existsSync(backup) ||
            fs.existsSync(path.join(scratch,'ready')) && !fs.existsSync(path.join(scratch,'next')))) return
        store.db.prepare('DELETE FROM skill_operations WHERE destination=?').run(dest)
      }
    })
  }
  recover() {
    for (const row of this.library.store.db.prepare('SELECT operation FROM skill_operations').all()) {
      const journal = JSON.parse(String(row.operation))
      try { process.kill(journal.owner, 0); continue } catch (e) { if ((e as NodeJS.ErrnoException).code !== 'ESRCH') continue }
      try { this.reconcile(journal) } catch { /* Keep conflicts for inspection and prevent a second writer. */ }
    }
  }
}
