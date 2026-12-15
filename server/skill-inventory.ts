import fs from 'node:fs'
import { RequestError } from './repository.ts'
import path from 'node:path'
import { findTool } from './environment.ts'
import { frameworkOwnsSkill } from './frameworks.ts'
import { catalog } from './skill-library.ts'
import { checkedPath, digest, invocationRestriction, readTree } from './skill-packages.ts'
import { existingRoot, skillsAdapter, codexSkills, claudeSkills, devinSkills, type ClaudeCommand } from './skill-adapters.ts'
import type { WorkspaceStore } from './store.ts'
import type { SkillInventory, ObservedSkill } from '../shared/skills.ts'

const refreshDevin = 'Refresh discovery to check this skill in the Devin CLI catalog.'

export function userInventories(store: WorkspaceStore): SkillInventory[] {
  const receipts = catalog(store).receipts
  return ['Codex','Claude Code','Devin CLI'].map(agent => {
    const inv: SkillInventory = { agent,copies:[],issues:[] }
    const location = skillsAdapter(agent).location('','user')
    try {
      if (!existingRoot(location.base,location.relative)) return inv
      for (const entry of fs.readdirSync(location.root,{ withFileTypes:true })) {
        if (!entry.isDirectory()) continue
        const destination = checkedPath(location.root,entry.name)
        try {
          if (!fs.existsSync(checkedPath(destination,'SKILL.md',true))) continue
          const fields = readTree(destination).metadata(agent === 'Codex' ? undefined : entry.name)
          const receipt = receipts.find(r => !path.relative(r.destination,destination))
          inv.copies.push({ name:fields.name,description:fields.description,destination,scope:'user',owner:receipt ? 'managed' : 'external',
            packageId:receipt?.packageId,revision:receipt?.revision,health:'present',hidden:false,callable:false,reason:'Choose a project to verify native availability.' })
        } catch { inv.issues.push('Could not inspect ' + destination) }
      }
    } catch { inv.issues.push('Incomplete discovery at ' + location.root) }
    return inv
  })
}

export function diskInventory(store: WorkspaceStore, project: string, feature = ''): SkillInventory {
  const row = store.project(project)
  const root = String(row.root), agent = String(row.agent)
  const adapter = skillsAdapter(agent)
  const library = catalog(store)
  const copies: ObservedSkill[] = []
  const issues: string[] = []
  const hiddenPaths = new Set(store.db.prepare('SELECT destination FROM skill_picker_preferences WHERE project=? AND agent=?').all(project,agent).map(r => r.destination))
  for (const operation of store.db.prepare("SELECT destination FROM skill_operations, json_each(operation,'$.affected') AS affected WHERE affected.value=?").all(project))
    issues.push('Installation pending or recovering at ' + operation.destination)
  const settings = store.selections(project, feature).effective
  const exe = findTool(adapter.tool, store.toolPaths())
  let roots
  try { roots = adapter.roots(root) } catch {
    return { agent,copies,issues:['Unable to determine native skill roots. Check the agent configuration.'] }
  }
  for (const location of roots) {
    const { scope } = location
    try {
      if (!existingRoot(location.base, location.relative)) continue
      for (const entry of fs.readdirSync(location.root, { withFileTypes: true })) {
        if (!entry.isDirectory() && !entry.isSymbolicLink()) continue
        const dest = path.join(location.root, entry.name)
        try {
          checkedPath(location.base, location.relative + '/' + entry.name)
          if (!fs.existsSync(checkedPath(dest, 'SKILL.md', true))) continue
          const tree = readTree(dest)
          const framework = scope === 'project' && frameworkOwnsSkill(root,location.relative + '/' + entry.name,agent)
          const fields = framework ? { name:entry.name, description:'Installed framework action.' } as Record<string,unknown> & { name:string;description:string } : tree.metadata(agent === 'Codex' ? undefined : entry.name)
          const receipt = library.receipts.find(r => !path.relative(dest,r.destination))
          const assignment = library.assignments.find(a => a.project === project && a.packageId === receipt?.packageId)
          const revision = library.revisions.find(r => r.packageId === receipt?.packageId && r.id === receipt?.revision)
          const owner = framework ? 'framework' : receipt ? 'managed' : 'external'
          const name = agent === 'Devin CLI' ? entry.name : fields.name
          const restriction = invocationRestriction(agent,fields)
          const reason = !exe ? agent + ' executable unavailable.' : owner === 'framework' ? 'Use the framework action and Framework setup.' :
            restriction ? restriction :
            agent === 'Claude Code' ? row.writable ? 'Refresh the Claude command catalog.' : 'Restricted Claude sessions disable native slash skills.' :
            agent === 'Devin CLI' ? refreshDevin : 'Refresh native discovery to confirm this path.'
          const live = tree.manifest()
          const changed = revision && (revision.files.length !== live.length || revision.files.some((f,i) =>
            live[i]?.path !== f.path || live[i].digest !== f.digest || process.platform !== 'win32' && live[i].executable !== f.executable) ||
            JSON.stringify(revision.directories) !== JSON.stringify([...tree.directories].sort()))
          copies.push({ name, description: fields.description, destination: dest, scope, owner, packageId: receipt?.packageId, revision: receipt?.revision,
            health: changed ? 'modified' : 'present', callable: false, reason, hidden: !!assignment?.hidden || hiddenPaths.has(dest),
            fingerprint: digest(JSON.stringify([project, agent, dest, tree.fingerprint(), settings, !!row.writable, exe])) })
        } catch (error) {
          issues.push('Could not inspect ' + dest)
          const receipt = library.receipts.find(r => !path.relative(dest,r.destination))
          copies.push({ name:entry.name,description:'',destination:dest,scope,owner:receipt ? 'managed' : 'external',
            packageId:receipt?.packageId,revision:receipt?.revision,hidden:false,callable:false,health:'unreadable',
            reason:error instanceof Error ? error.message : 'Package could not be inspected.' })
        }
      }
    } catch { issues.push('Incomplete discovery at ' + location.root) }
  }
  for (const receipt of library.receipts.filter(r => r.agent === agent && (r.scope === 'user' || r.project === project))) {
    if (copies.some(c => !path.relative(c.destination,receipt.destination))) continue
    const revision = library.revisions.find(r => r.packageId === receipt.packageId && r.id === receipt.revision)
    const unknown = issues.some(issue => issue.includes(receipt.destination) || issue.includes(path.dirname(receipt.destination)))
    copies.push({ ...receipt, name: revision?.name || path.basename(receipt.destination), description: revision?.description || '',
      health: unknown ? 'unreadable' : 'missing', owner: 'managed', hidden: false, callable: false, reason: unknown ? 'Incomplete discovery.' : 'Installed files missing from discovery.' })
  }
  if (agent === 'Claude Code') for (const copy of copies) {
    if (copy.scope === 'project' && copies.some(c => c.name === copy.name && c.scope === 'user' && c.health === 'present'))
      copy.reason = 'A personal command shadows the project copy.'
  }
  if (agent === 'Devin CLI') {
    for (const copy of copies) if (copies.some(c => c !== copy && c.name === copy.name))
      copy.reason = 'Conflicting skill names. ACP has not confirmed an effective copy.'
  }
  return { agent, copies, issues }
}

const observations = new WeakMap<WorkspaceStore,Map<string, { rows: Awaited<ReturnType<typeof codexSkills>>; time: number }>>()
const claudeObservations = new WeakMap<WorkspaceStore,Map<string,{ commands:ClaudeCommand[]; time:number }>>()
const devinObservations = new WeakMap<WorkspaceStore,Map<string,{ commands:Awaited<ReturnType<typeof devinSkills>>; time:number }>>()
function confirmDevin(inventory: SkillInventory, commands: Awaited<ReturnType<typeof devinSkills>>) {
  for (const copy of inventory.copies) {
    if (copy.reason !== refreshDevin) continue
    const matches = commands.filter(c => c.name === copy.name)
    const entry = matches[0]
    copy.callable = matches.length === 1 && entry.user && !!entry.destination &&
      !path.relative(entry.destination,copy.destination) && entry.description === copy.description
    copy.reason = copy.callable ? 'Available as /' + copy.name + ' in Devin chat.' : 'Devin could not confirm a unique user command at this location.'
  }
}
function confirmClaude(inventory: SkillInventory, commands: ClaudeCommand[]) {
  for (const copy of inventory.copies) {
    if (copy.reason !== 'Refresh the Claude command catalog.') continue
    const matches = commands.filter(c => c.name === copy.name)
    const scope = copy.scope === 'project' ? 'project' : 'user'
    const duplicates = inventory.copies.filter(c => c.scope === copy.scope && c.name === copy.name)
    copy.callable = matches.length === 1 && duplicates.length === 1 && matches[0].description === copy.description + ' (' + scope + ')'
    copy.reason = copy.callable ? 'Confirmed single slash command in Claude stream-JSON.' : 'Claude could not confirm this command and source.'
  }
}
export function stageInventory(store: WorkspaceStore, project: string, feature: string) {
  const inventory = diskInventory(store,project,feature)
  const saved = observations.get(store)?.get(project)
  if (inventory.agent === 'Codex' && saved && Date.now() - saved.time < 60000) confirmCopies(store,project,feature,inventory,saved.rows)
  const claude = claudeObservations.get(store)?.get(project)
  if (inventory.agent === 'Claude Code' && claude && Date.now() - claude.time < 60000) confirmClaude(inventory,claude.commands)
  const devin = devinObservations.get(store)?.get(project)
  if (inventory.agent === 'Devin CLI' && devin && Date.now() - devin.time < 60000) confirmDevin(inventory,devin.commands)
  return inventory
}
function confirmCopies(store: WorkspaceStore, project: string, feature: string, inventory: SkillInventory, rows: Awaited<ReturnType<typeof codexSkills>>) {
  const settings = store.selections(project,feature).effective
  const writable = !!store.project(project).writable
  for (const row of rows) {
    if (inventory.copies.some(c => !path.relative(row.path,path.join(c.destination,'SKILL.md')))) continue
    const destination = path.dirname(row.path)
    const scope = row.scope === 'repo' ? 'project' : 'user'
    const hidden = !!store.db.prepare('SELECT 1 FROM skill_picker_preferences WHERE project=? AND agent=? AND destination=?').get(project,'Codex',destination)
    const copy: ObservedSkill = { name:row.name,description:row.description,destination,scope,owner:'external',health:'present',hidden,
      callable:false,reason:'Native catalog location could not be verified.' }
    try {
      if (path.basename(row.path) === 'SKILL.md') {
        const tree = readTree(destination)
        const fields = tree.metadata()
        if (fields.name === row.name) {
          copy.reason = 'Refresh native discovery to confirm this path.'
          copy.fingerprint = digest(JSON.stringify([project,'Codex',destination,tree.fingerprint(),settings,writable,findTool('codex',store.toolPaths())]))
        }
      }
    } catch { copy.health = 'unreadable' }
    inventory.copies.push(copy)
  }
  for (const copy of inventory.copies) {
    if (!copy.reason.startsWith('Refresh native discovery')) continue
    const match = rows.find(r => r.name === copy.name && !path.relative(r.path,path.join(copy.destination,'SKILL.md')))
    copy.nativeEnabled = typeof match?.enabled === 'boolean' ? match.enabled : undefined
    copy.callable = match?.enabled === true
    copy.reason = copy.callable ? 'Confirmed by Codex app-server.' : match ? 'Disabled in Codex configuration.' : 'Absent from the current native catalog.'
  }
}
export async function refreshStageCatalog(store: WorkspaceStore, project: string) {
  const agent = store.project(project).agent
  const saved = (agent === 'Codex' ? observations : agent === 'Devin CLI' ? devinObservations : claudeObservations).get(store)?.get(project)
  if (saved && Date.now() - saved.time < 30000) return
  if (store.db.prepare("SELECT 1 FROM workflow_definitions WHERE project=? AND stages LIKE '%\"skills\":[{%' LIMIT 1").get(project))
    await effectiveInventory(store,project)
}
export async function effectiveInventory(store: WorkspaceStore, project: string, feature = '') {
  const inventory = diskInventory(store, project, feature)
  if (inventory.agent === 'Devin CLI' && inventory.copies.some(c => c.reason === refreshDevin)) {
    try {
      const commands = await devinSkills(String(store.project(project).root),store.toolPaths())
      const cache = devinObservations.get(store) ?? new Map()
      devinObservations.set(store,cache)
      cache.set(project,{commands,time:Date.now()})
      confirmDevin(inventory,commands)
    } catch (err) {
      devinObservations.get(store)?.delete(project)
      const reason = err instanceof RequestError ? err.message : 'Devin skill discovery failed. Run devin skills list in the project and refresh discovery.'
      inventory.issues.push(reason)
      for (const copy of inventory.copies) if (copy.reason === refreshDevin) copy.reason = reason
    }
  }
  if (inventory.agent === 'Claude Code' && inventory.copies.some(c => c.reason === 'Refresh the Claude command catalog.')) {
    try {
      const commands = await claudeSkills(String(store.project(project).root),store.toolPaths())
      const cache = claudeObservations.get(store) ?? new Map()
      claudeObservations.set(store,cache)
      cache.set(project,{ commands,time:Date.now() })
      confirmClaude(inventory,commands)
    } catch (err) {
      claudeObservations.get(store)?.delete(project)
      inventory.issues.push(err instanceof Error ? err.message : 'Claude command discovery incomplete.')
    }
  }
  if (inventory.agent !== 'Codex') return inventory
  try {
    const rows = await codexSkills(String(store.project(project).root), store.toolPaths())
    const cache = observations.get(store) ?? new Map()
    observations.set(store,cache)
    cache.set(project,{ rows,time:Date.now() })
    confirmCopies(store,project,feature,inventory,rows)
  } catch (error) {
    observations.get(store)?.delete(project)
    inventory.issues.push(error instanceof Error ? error.message : 'Native discovery incomplete.')
  }
  return inventory
}
