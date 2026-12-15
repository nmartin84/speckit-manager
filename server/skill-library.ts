import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import type { SkillCatalog, SkillPackage, SkillRevision, SkillSource } from '../shared/skills.ts'
import { RequestError, verifyRoot } from './repository.ts'
import type { WorkspaceStore } from './store.ts'
import { checkedPath, digest, inNativeSkillDirectory, invalid, invocationRestriction, PackageTree, readTree } from './skill-packages.ts'

export function catalog(store: WorkspaceStore): SkillCatalog {
  const db = store.db
  return {
    packages: db.prepare('SELECT * FROM skill_packages').all().map(p => ({ ...p, removed: !!p.removed })) as SkillPackage[],
    revisions: db.prepare('SELECT metadata FROM skill_revisions ORDER BY rowid DESC').all().map(r => JSON.parse(String(r.metadata))),
    assignments: db.prepare('SELECT * FROM skill_assignments').all().map(r => ({ ...r, pinned: !!r.pinned, hidden: !!r.hidden })) as SkillCatalog['assignments'],
    receipts: db.prepare('SELECT * FROM skill_receipts').all() as SkillCatalog['receipts'],
  }
}
export function revisionFor(store: WorkspaceStore, id: string, revision: string) {
  const row = store.db.prepare('SELECT metadata FROM skill_revisions WHERE packageId=? AND id=?').get(id, revision)
  if (!row) throw new RequestError(404, 'Skill revision not found.')
  return JSON.parse(String(row.metadata)) as SkillRevision
}
export class SkillLibrary {
  store: WorkspaceStore
  root: string
  constructor(store: WorkspaceStore, data: string) {
    this.store = store
    verifyRoot(data)
    if (inNativeSkillDirectory(data)) invalid('Choose application storage outside native skills directories.')
    this.root = checkedPath(data, 'skill-library', true)
    fs.mkdirSync(this.root, { recursive: true, mode: 0o700 })
  }
  publish(tree: PackageTree, source: SkillSource, options: { id?: string; expected?: string; project?: string }) {
    const fields = tree.metadata()
    const { name, description } = fields
    const restrictions = Object.fromEntries(['Codex','Claude Code','Devin CLI'].map(agent => [agent,invocationRestriction(agent,fields)]).filter(([,v]) => v))
    const id = options.id ?? randomUUID()
    const revision = digest(JSON.stringify([tree.fingerprint(), source]))
    const sourceVersion = fields.version ?? (fields.metadata as {version?:unknown} | null)?.version
    const displayVersion = typeof sourceVersion === 'string' || typeof sourceVersion === 'number' ? String(sourceVersion).slice(0,128) : undefined
    const metadata: SkillRevision = { id: revision, packageId: id, source, name, description, restrictions, ...(displayVersion && {displayVersion}),
      created: new Date().toISOString(), files: tree.manifest(), directories: [...tree.directories].sort() }
    return this.store.transaction(() => {
      if (options.project) this.store.project(options.project)
      const existing = this.store.db.prepare('SELECT * FROM skill_packages WHERE id=?').get(id)
      if (options.id && (!existing || existing.removed)) throw new RequestError(404, 'Library entry no longer exists.')
      if (existing && existing.latest !== options.expected && existing.latest !== revision)
        throw new RequestError(409, 'A newer revision exists. Your draft is still open.')
      const folder = checkedPath(this.root, id, true)
      fs.mkdirSync(folder, { recursive: true, mode: 0o700 })
      const target = checkedPath(folder, revision, true)
      if (!fs.existsSync(target)) {
        const stage = fs.mkdtempSync(path.join(folder, '.draft-'))
        try { tree.write(stage); fs.renameSync(stage, target) } finally { fs.rmSync(stage, { force: true, recursive: true }) }
      }
      this.store.db.prepare('INSERT OR IGNORE INTO skill_revisions VALUES(?,?,?)').run(id, revision, JSON.stringify(metadata))
      this.store.db.prepare("INSERT INTO skill_packages(id,category,project,latest) VALUES(?,'',?,?) ON CONFLICT(id) DO UPDATE SET latest=excluded.latest").run(id, options.project || '', revision)
      return revisionFor(this.store, id, revision)
    })
  }
  read(id: string, version: string) {
    const revision = revisionFor(this.store, id, version)
    const tree = readTree(checkedPath(this.root, id + '/' + version))
    if (process.platform === 'win32') for (const file of revision.files) {
      const entry = tree.files.get(file.path)
      if (entry) entry.executable = file.executable
    }
    if (tree.fingerprint() !== digest(JSON.stringify([revision.files, revision.directories]))) invalid('Stored skill revision failed verification.')
    return tree
  }
}
