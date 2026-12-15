import { randomUUID } from 'node:crypto'
import type { NativeFramework, WorkflowStage, WorkflowTemplate } from '../shared/workspace.ts'
import { RequestError } from './repository.ts'
import type { WorkspaceStore } from './store.ts'

export type NativeStage = Pick<WorkflowStage, 'id'|'label'|'optional'|'needs'|'inputs'|'outputs'|'scope'> &
  { instruction?: string; readOnly?: boolean }

function editableStage(s: NativeStage): WorkflowStage {
  const kind = s.instruction ? 'prompt' : s.id === 'initialize' ? 'artifact' : 'command'
  return { ...s, description: '', enabled: true, kind, command: kind === 'command' ? s.id : '',
    instruction: s.instruction ?? '', readOnly: !!s.readOnly, next: [], validation: 'framework',
    completion: ['initialize','constitution','create','specify','plan','tasks','checklist'].includes(s.id) ? 'artifacts' : 'submission' }
}

export function loadTemplate(store: WorkspaceStore, project: string, fw: NativeFramework, workflow: string): WorkflowTemplate {
  const row = store.db.prepare(`SELECT d.label,d.stages,v.name FROM workflow_definitions d LEFT JOIN workflow_versions v
    ON v.project=d.project AND v.workflow=d.id WHERE d.project=? AND d.framework=? AND d.id=?`).get(project, fw.name, workflow)
  if (!row) throw new RequestError(409, 'Choose an available workflow version for ' + fw.name + '.')
  const stages = JSON.parse(String(row.stages))
  return { name: String(row.name ?? row.label), framework: fw.name, stages: row.name ? stages : stages.map(editableStage) }
}

// Dependencies determine evaluation order. The editor order remains the display order.
export function dependencyOrder(stages: WorkflowStage[]) {
  const result: WorkflowStage[] = []
  const done = new Set<string>()
  const path: string[] = []
  const byId = new Map(stages.map(s => [s.id, s]))
  function visit(s: WorkflowStage) {
    if (done.has(s.id)) return
    if (path.includes(s.id)) {
      const cycle = [...path.slice(path.indexOf(s.id)), s.id].map(id => byId.get(id)!.label)
      throw new RequestError(400, s.label + ': prerequisite cycle ' + cycle.join(' → ') + '.')
    }
    path.push(s.id)
    for (const id of s.needs) {
      const dependency = byId.get(id)
      if (!dependency) throw new RequestError(400, s.label + ': missing prerequisite ' + id + '.')
      visit(dependency)
    }
    path.pop()
    done.add(s.id)
    result.push(s)
  }
  stages.forEach(visit)
  return result
}

const artifactPath = /^(?!\/)(?!.*(?:^|\/)\.{1,2}(?:\/|$))[^\\:*?"<>|\x00-\x1f]+\.(?:md|markdown|sdd)$/i
const fields = new Set('id label description enabled optional scope kind command instruction readOnly needs inputs outputs next validation completion skills skillInstructions'.split(' '))
export function validateTemplate(value: unknown, fw: NativeFramework): WorkflowTemplate {
  if (!value || typeof value !== 'object') throw new RequestError(400, 'Import a workflow definition object.')
  const def = value as WorkflowTemplate
  if (Object.keys(def).some(k => !['framework','name','stages'].includes(k))) throw new RequestError(400, 'Use only framework, name and stages in a workflow definition.')
  if (typeof def.name !== 'string' || !def.name.trim() || def.name.length > 120) throw new RequestError(400, 'Enter a workflow name of up to 120 characters.')
  if (!Array.isArray(def.stages) || !def.stages.length || def.stages.length > 100) throw new RequestError(400, 'Define between 1 and 100 stages.')
  if (def.framework !== fw.name) throw new RequestError(400, 'Stages in ' + def.name + ' (' + def.stages.map(s => s?.label).join(', ') +
    ') require ' + def.framework + '. Import into a compatible project.')
  const ids = new Set<string>()
  for (const [index,s] of def.stages.entries()) {
    const fail = (why: string): never => { throw new RequestError(400, (s?.label || 'Stage ' + (index + 1)) + ': ' + why) }
    if (!s || typeof s !== 'object' || Object.keys(s).some(k => !fields.has(k))) fail('use the supported stage fields. Agent selection belongs to project settings.')
    if (typeof s.id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(s.id) || ids.has(s.id)) fail('use a unique stage ID with letters, numbers, dashes or underscores.')
    ids.add(s.id)
    if (s.skillInstructions !== undefined && (typeof s.skillInstructions !== 'string' || s.skillInstructions.length > 4000)) fail('check the skill invocation instructions.')
    if (s.skills !== undefined && (!Array.isArray(s.skills) || s.skills.length > 16 || s.skills.some(ref => !ref ||
        !['required','recommended'].includes(ref.level) || typeof ref.name !== 'string' || !ref.name.trim() || ref.name.length > 128 ||
        typeof ref.packageId !== 'string' || ref.packageId.length > 128 || typeof ref.source !== 'string' || ref.source.length > 4096 ||
        Object.keys(ref).some(k => !['level','name','packageId','source'].includes(k))) ||
        new Set(s.skills.map(ref => ref.packageId || ref.source + ' ' + ref.name)).size !== s.skills.length)) fail('choose distinct required or recommended skills.')
    if (typeof s.label !== 'string' || !s.label.trim() || s.label.length > 120) fail('enter a stage name of up to 120 characters.')
    if (typeof s.description !== 'string' || s.description.length > 4000 || typeof s.instruction !== 'string' || s.instruction.length > 16000 ||
        typeof s.command !== 'string' || [s.enabled,s.optional,s.readOnly].some(v => typeof v !== 'boolean')) fail('check the description, instruction and stage options.')
    if (!['feature','project'].includes(s.scope) || !['command','prompt','review','artifact'].includes(s.kind) ||
        !['none','framework','resolved','approved','tasks'].includes(s.validation) || !['artifacts','submission'].includes(s.completion)) fail('choose a supported execution type, scope, validation and completion condition.')
    for (const key of ['needs','inputs','outputs','next'] as const) {
      if (!Array.isArray(s[key]) || s[key].length > 100 || s[key].some(v => typeof v !== 'string' || !v.trim() || v.length > 512) ||
          new Set(s[key]).size !== s[key].length) fail('check the entries in ' + key + '.')
    }
    for (const file of [...s.inputs,...s.outputs]) {
      if (s.scope === 'project' && file.includes('*')) fail('choose an exact project-relative artifact path.')
      if (!['*.sdd','checklists/*.md'].includes(file) && (!artifactPath.test(file) || file.split('/').some(p => !p || ['.git','node_modules'].includes(p)))) fail('choose a relative Markdown or .sdd artifact: ' + file)
    }
    if (s.kind === 'command') {
      const action = fw.actions.find(a => a.id === s.command)
      if (!action) fail('unknown command "' + s.command + '" for ' + fw.name + '. Choose an installed framework command.')
      if (action?.scope !== s.scope) fail('choose a command for the ' + s.scope + ' scope.')
    }
    if (s.kind === 'prompt' && !s.instruction.trim()) fail('enter a reusable prompt.')
    if (s.kind === 'review' && s.completion !== 'submission') fail('a manual review requires explicit submission.')
    if (s.kind === 'artifact' && s.completion !== 'artifacts') fail('choose validated artifacts for this checkpoint.')
    if (s.completion === 'artifacts' && !s.outputs.length) fail('specify the output artifacts to validate.')
    if (s.validation === 'approved' && !s.inputs.length) fail('specify the input documents requiring approval.')
    if (s.scope === 'project' && ['tasks','resolved'].includes(s.validation)) fail('feature validation requires a feature-scoped stage.')
  }
  for (const s of def.stages) {
    for (const id of [...s.needs, ...s.next]) {
      const target = def.stages.find(d => d.id === id)
      if (!target || (s.enabled && !target.enabled)) throw new RequestError(400, s.label + ': ' + (s.needs.includes(id) ? 'prerequisite' : 'suggested action') + ' "' + id + '" is missing or disabled.')
      if (s.scope === 'project' && s.needs.includes(id) && target.scope === 'feature') throw new RequestError(400, s.label + ': project stages require project-scoped prerequisites.')
    }
  }
  if (!def.stages.some(s => s.enabled)) throw new RequestError(400, 'Enable at least one stage.')
  dependencyOrder(def.stages)
  return { ...def, name: def.name.trim() }
}

export function manageTemplate(store: WorkspaceStore, project: string, fw: NativeFramework, data: Record<string, unknown>) {
  if (data.operation === 'export') return loadTemplate(store, project, fw, String(data.workflow))
  const def = validateTemplate(data.definition, fw)
  if (data.operation === 'import') return def
  const parent = data.parent ? fw.workflows?.find(w => w.id === data.parent) : undefined
  if (data.parent && !parent?.template) throw new RequestError(409, 'Choose a published custom version to update.')
  const template = parent?.template ?? randomUUID()
  const latest = store.db.prepare('SELECT MAX(version) AS version FROM workflow_versions WHERE project=? AND template=?').get(project, template)
  if (Number(latest?.version) !== (parent?.version ?? 0)) throw new RequestError(409, 'A newer version exists. Open it before publishing further changes.')
  const version = Number(latest?.version) + 1
  const id = template + '@' + version
  const label = def.name + ' · v' + version
  store.db.prepare('INSERT INTO workflow_definitions VALUES(?,?,?,?,?)').run(project, fw.name, id, label, JSON.stringify(def.stages))
  store.db.prepare('INSERT INTO workflow_versions VALUES(?,?,?,?,?)').run(project, template, version, id, def.name)
  return { id, label, template, version }
}
