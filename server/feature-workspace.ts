import { discoverWorkspace, inspectFeature } from './frameworks.ts'
import { componentIndex } from '../shared/components.ts'
import { frameworkCommand } from './framework-cli.ts'
import { configurationPlan } from './framework-setup.ts'
import type { ToolPaths } from '../shared/environment.ts'
import { findTool } from './environment.ts'
import { localExecution } from './execution.ts'
import { checkNewDocument, readDocument, RequestError } from './repository.ts'
import type { WorkspaceStore } from './store.ts'
import { featureStatuses, type Feature, type FeatureStatus, type NativeFramework } from '../shared/workspace.ts'
import { sections } from '../shared/specification.ts'
import { taskFileFor, taskLinks } from '../shared/task-threads.ts'
import { inheritedContracts, requiredDocument, specddInstructions } from './stages.ts'
import { attachGuidance, evaluate } from './workflows.ts'
import { refreshStageCatalog } from './skill-inventory.ts'
import { observeDocument, unavailableDocument } from './document-review.ts'

export async function projectWorkspace(store: WorkspaceStore, id: string) {
  const project = store.project(id)
  const root = String(project.root), agent = String(project.agent)
  const paths = store.toolPaths()
  const completed = new Set(store.db.prepare("SELECT c.turn FROM feature_creations c JOIN turns t ON t.id=c.turn WHERE c.project=? AND c.scope IS NULL AND t.status='complete'").all(id).map(r => String(r.turn)))
  const remembered = store.db.prepare("SELECT scope FROM native_features WHERE project=? AND scope LIKE 'speckit:%'").all(id).map(r => String(r.scope).slice(8))
  const [workspace, branch] = await Promise.all([
    discoverWorkspace(root, agent, paths, remembered, false), localExecution.currentBranch(root, findTool('git', paths)),
  ])
  await refreshStageCatalog(store,id)
  if (store.project(id).agent !== agent) throw new RequestError(409, 'Project agent changed. Refresh the workspace.')
  const { reviews, unresolved } = store.transaction(() => {
    const reviews: Record<string,string> = Object.create(null)
    const unresolved: Record<string,number> = Object.create(null)
    const summary = store.db.prepare(`SELECT status, open_comments FROM document_reviews
      LEFT JOIN workflow_reviews USING (project, document) WHERE project=? AND document=?`)
    for (const row of store.db.prepare("SELECT document FROM document_reviews WHERE project=? AND status!='Draft'").all(id)) {
      const file = String(row.document)
      let disk
      try { disk = readDocument(root, file) }
      catch (e) {
        if (!(e instanceof RequestError) && !['ENOENT','EACCES','EPERM'].includes(String((e as NodeJS.ErrnoException).code))) throw e
        unavailableDocument(store, [id,file])
        continue
      }
      observeDocument(store, [id,file], disk)
      const review = summary.get(id, file)!
      reviews[file] = String(review.status)
      if (review.open_comments) unresolved[file] = Number(review.open_comments)
    }
    store.syncFeatures(id, workspace.frameworks, branch || '', completed)
    for (const fw of workspace.frameworks) attachGuidance(store, id, fw)
    store.ensureDefaults(id, ['', ...workspace.frameworks.flatMap(f => f.features.map(feature => feature.key))], agent)
    return { reviews, unresolved }
  })
  const preferred = String(project.framework || '')
  const frameworkReady = preferred ? configurationPlan(root, agent, preferred, workspace.frameworks).ready : null
  if (preferred) workspace.frameworks.sort((a, b) => Number(b.name === preferred) - Number(a.name === preferred))
  // The project lock allows one running turn. Its chat can be outside the open conversation.
  const running = store.db.prepare(`SELECT c.scope FROM turns t JOIN chats c ON c.id=t.chat AND c.project=t.project
    WHERE t.project=? AND t.status='running' AND c.scope<>''`).get(id)
  return { ...workspace, branch: branch || '', frameworkReady, reviews, unresolved, runningFeature: running && String(running.scope) }
}

const bootstrapContext = 'Read .specdd/bootstrap.md, enabled plugin instructions, bootstrap.project.md and bootstrap.local.md when present, in native order. Resolve inherited constraints and nearest write authority before editing.'

export async function documentContext(root: string, fw: NativeFramework, feature: Feature, files: string[], paths: ToolPaths = {}) {
  const docs = [...new Set([...feature.documents, ...(feature.linked ?? [])])]
  const missing = docs.filter(f => !files.includes(f))
  if (missing.length) throw new RequestError(409, 'Relink missing feature documents: ' + missing.join(', '))
  if (fw.name !== 'SpecDD') return [fw.name, feature.name, 'Selected native feature directory: ' + feature.key.slice(8),
    'Use this directory for every feature artifact. Stop if a native script resolves a different directory.', ...docs].join('\n')
  const resolver = findTool('specdd', paths)
  const parents = new Set(resolver ? [] : inheritedContracts(root, files, docs))
  if (resolver) {
    for (const doc of docs) {
      const result = JSON.parse(await frameworkCommand(root, paths, 'specdd', ['resolve', './' + doc, '--root', '.', '--format', 'json', '--sections', 'Owns,Can modify,Must not,Forbids']))
      for (const group of result.directories) for (const spec of group.specs) {
        if (files.includes(spec.path) && spec.reasons.some((r: { kind: string }) => r.kind === 'parent')) parents.add(spec.path)
      }
    }
  }
  const contracts = [...new Set([...parents, ...docs])]
  const boundaries = contracts.flatMap(p => sections(readDocument(root, p).content, true)
    .filter(s => /^(Owns|Can modify|Must not|Forbids)$/i.test(s.title))
    .map(s => p + ' — ' + s.title + '\n' + s.lines.join('\n')))
  return [
    bootstrapContext,
    'Selected contracts: ' + docs.join(', '),
    'Inherited context: ' + [...parents].join(', '),
    'Apply the bootstrap ownership rules to each proposed source change. Resolve paths relative to the declaring spec. Stop on conflicting ownership or missing permission. Selection authorizes spec edits only when the request calls for them.',
    ...boundaries,
  ].join('\n')
}

export type ActionRequest = { framework: string; id: string; name?: string; target?: string; workflow?: string; expectedWorkflow?: string; origin?: string }
export function discussionTask(root: string, feature: Feature | undefined, id: unknown) {
  const file = taskFileFor(feature)
  const task = file && taskLinks(readDocument(root, file).content).find(item => item.id === id)
  if (!task) throw new RequestError(409, 'The task is missing or its ID is ambiguous. Check the saved task list.')
  return { ...task, file }
}

export async function prepareTurn(store: WorkspaceStore, project: string, scope: string, prompt: string, selected?: ActionRequest, genericSkill = false, taskId?: string) {
  const createRequest = /^(?:(?:can|could|would) you\s+)?(?:please\s+)?(?:create|start|add)\s+(?:a\s+|an\s+)?(?:new\s+)?feature\b[\s:-]*/i
  const naturalCreate = !genericSkill && !scope && createRequest.test(prompt.trimStart())
  const token = prompt.trim().split(/\s+/, 1)[0]
  const typed = !genericSkill && /^[/\$](?:prompts:)?(?:speckit|specdd)[.-]/.test(token)
  if (!scope && !selected && !naturalCreate && !typed) {
    let context = ''
    try {
      readDocument(String(store.project(project).root), '.specdd/bootstrap.md')
      context = bootstrapContext
    } catch (e) { if (!(e instanceof RequestError && e.status === 404)) throw e }
    return { context, stage: '', readOnly: false }
  }
  const { frameworks, files } = await projectWorkspace(store, project)
  const row = store.project(project)
  const fw = selected ? frameworks.find(f => f.name === selected.framework) :
    scope ? frameworks.find(f => f.features.some(feature => feature.key === scope)) : typed ? frameworks.find(f => f.actions.some(a => a.invocation === token)) : frameworks.find(f => f.name === row.framework) ?? (frameworks.length === 1 ? frameworks[0] : undefined)
  if (!fw) {
    if (naturalCreate && !frameworks.length) return { context: '', stage: '', readOnly: false }
    throw new RequestError(409, 'Select an installed framework and an available feature or action.')
  }
  const feature = fw.features.find(f => f.key === scope)
  if (scope && !feature) throw new RequestError(409, 'Select a feature belonging to this framework.')
  const details = () => store.db.prepare('SELECT details FROM native_features WHERE project=? AND scope=?').get(project, scope)?.details
  const initialDetails = feature && details()
  let context = feature ? await documentContext(String(row.root), fw, feature, files, store.toolPaths()) : fw.projectDocuments.join('\n')
  if (taskId) {
    const task = discussionTask(String(row.root), feature, taskId)
    context += '\nPinned task in ' + task.file + ' (line ' + (task.line + 1) + '): ' + task.id + ' ' + task.text
  }
  const origin = selected?.origin ? fw.features.find(f => f.key === selected.origin) : undefined
  if (selected?.origin && (!origin || scope || !selected.workflow)) throw new RequestError(409, 'Prepare the project stage from its feature again.')
  const boundFeature = origin ?? feature
  const workflow = boundFeature?.guidance?.workflow ?? fw.defaultWorkflow!
  if ((selected?.workflow && selected.workflow !== workflow) || (selected?.expectedWorkflow && selected.expectedWorkflow !== workflow))
    throw new RequestError(409, 'Workflow changed. Prepare the request again.')
  let action = selected ? fw.actions.find(a => a.id === selected.id) : typed ? fw.actions.find(a => a.invocation === token) : naturalCreate ? fw.actions.find(a => a.scope === 'create') : undefined
  if ((selected || action) && feature) {
    // Native context resolution can await a CLI process while the repository or feature is edited.
    if (details() !== initialDetails) throw new RequestError(409, 'Feature details changed. Prepare the request again.')
    inspectFeature(String(row.root), feature, fw.name === 'SpecDD')
  }
  const custom = fw.workflows?.some(w => w.id === workflow && w.template)
  const evaluationFeature = boundFeature ?? fw.features[0] ?? { key: '', name: '', documents: [] }
  const creating = !scope && !selected?.workflow && action?.scope === 'create'
  const stages = !creating && (selected || action) ? evaluate(store, project, fw, evaluationFeature, workflow) : []
  const matches = stages.filter(s => action && s.command === action.id)
  if (custom && !selected?.workflow && action && action.scope !== 'create' && matches.length !== 1)
    throw new RequestError(409, 'Choose an enabled stage for this command in the selected workflow.')
  const guided = selected?.workflow ? stages.find(s => s.id === selected.id) :
    custom ? matches[0] : stages.find(s => s.id === (selected?.id ?? action?.id))
  if (feature && action?.scope === 'feature' && !guided && ['clarify','checklist','analyze','converge'].includes(action.id))
    throw new RequestError(409, 'Select a workflow version that includes this installed stage.')
  if (guided && (selected?.workflow || (feature && action?.scope === 'feature') || (custom && action?.scope === 'project'))) {
    if (!guided.prompt) throw new RequestError(409, guided.reason)
    if ((guided.scope === 'feature') !== !!scope) throw new RequestError(409, 'Choose the ' + guided.scope + ' conversation for this stage.')
    if (guided.manual || guided.instruction) {
      if (!guided.manual && !guided.readOnly && !row.writable) throw new RequestError(409, 'Enable workspace edits in Settings for this stage.')
      return { context: [context, !feature && fw.name === 'SpecDD' && bootstrapContext, !custom && guided.instruction,
        'Execute only this requested stage.'].filter(Boolean).join('\n'), stage: guided.id, manual: guided.manual,
        readOnly: guided.manual || !!guided.readOnly, workflow, bindingScope: boundFeature?.key ?? '', inputs: guided.inputs,
        skillBindings: guided.skillBindings, inputFiles: guided.inputFiles, framework: fw.name, refreshInputs: !guided.readOnly && (custom || guided.id === 'refine') }
    }
    action = fw.actions.find(a => a.id === guided.command)
  } else if (selected?.workflow) throw new RequestError(409, 'Select a stage in the current workflow.')
  if (!action) {
    if (selected || naturalCreate || typed) throw new RequestError(409, 'The selected agent has no installed action for this request.')
    return { context, stage: '', readOnly: false }
  }
  if ((action.scope === 'feature') !== !!feature) throw new RequestError(409, 'Choose the ' + (action.scope === 'feature' ? 'feature' : 'project') + ' conversation for this action.')
  if (action.writes && !row.writable) throw new RequestError(409, 'Enable workspace edits in Settings to run ' + action.invocation + '.')
  const docs = [...fw.projectDocuments, ...(feature?.documents ?? []), ...(feature?.linked ?? [])]
  const missing = action.requires.filter(name => {
    const document = requiredDocument(name, docs, feature?.key.startsWith('speckit:') ? feature.key.slice(8) : undefined)
    return !document || !readDocument(String(row.root), document).content.trim()
  })
  if (missing.length) throw new RequestError(409, 'Missing required artifacts: ' + missing.join(', '))
  const instruction = fw.name === 'SpecDD' ? specddInstructions[action.id as keyof typeof specddInstructions] :
    'Execute the installed ' + action.invocation + ' action by reading and following ' + action.document + '. Use the active preset, its effective templates and native scripts.'
  let creation
  if (action.scope === 'create') {
    const name = selected?.name ?? (typed ? prompt.slice(token.length).trim() : prompt.trimStart()).replace(createRequest, '').slice(0, 100)
    if (typeof name !== 'string' || !name.trim() || name.length > 160) throw new RequestError(400, 'Enter a feature name of up to 160 characters.')
    const target = selected?.target ?? ''
    if (typeof target !== 'string' || target.length > 512 || (target && !(fw.name === 'SpecDD' ? target.endsWith('.sdd') : target.endsWith('/spec.md'))))
      throw new RequestError(400, 'Choose a repository-relative native specification path.')
    if (target && target.split('/').some(part => part.startsWith('.'))) throw new RequestError(400, 'Choose a feature path outside framework configuration.')
    if (target) checkNewDocument(String(row.root), target)
    creation = { framework: fw.name, name: name.trim(), target, description: prompt,
      baseline: files.filter(f => fw.name === 'SpecDD' ? f.endsWith('.sdd') : f.endsWith('/spec.md')) }
  }
  return { context: [context, fw.name === 'SpecDD' && !feature && bootstrapContext,
    instruction, fw.name !== 'SpecDD' && action.id === 'implement' &&
      'Read the current tasks.md. Preserve checked tasks and continue with the remaining unchecked tasks in dependency order within the requested scope. If all tasks are checked, verify completion. If a requirements checklist has unchecked items, ask whether to proceed and wait for the answer before implementing.',
    creation && 'Feature name: ' + creation.name, creation?.target && 'Requested native specification path: ' + creation.target,
    'Execute only this requested stage. Limit edits to the artifacts and source authorized by the stage and the request.'].filter(Boolean).join('\n'), stage: guided?.id ?? action.id, readOnly: !action.writes, creation,
    skillBindings: guided?.skillBindings, workflow, bindingScope: boundFeature?.key ?? '', inputs: guided?.inputs, inputFiles: guided?.inputFiles, framework: fw.name,
    refreshInputs: ['refine','clarify','implement','converge','update'].includes(action.id) }
}

function normalizeComponents(features: Feature[], components: unknown) {
  if (!Array.isArray(components) || components.length > 24 || components.some(value =>
    typeof value !== 'string' || !value.trim() || value.trim().length > 48 || /[,\u0000-\u001f\u007f]/.test(value)))
    throw new RequestError(400, 'Use up to 24 component names of 1 to 48 characters each, without commas or control characters.')
  const known = componentIndex(features)
  const selected = new Map<string, string>()
  for (const value of components) {
    const label = value.trim(), key = label.toLowerCase()
    if (!selected.has(key)) selected.set(key, known.get(key)?.name ?? label)
  }
  return [...selected.values()]
}

export async function assignComponent(store: WorkspaceStore, project: string, input: Record<string, unknown>) {
  if (typeof input.assigned !== 'boolean') throw new RequestError(400, 'Choose whether to assign this component.')
  const workspace = await projectWorkspace(store, project)
  const features = workspace.frameworks.flatMap(f => f.features)
  const feature = features.find(item => item.key === input.key)
  if (!feature) throw new RequestError(404, 'Unknown feature.')
  const [name] = normalizeComponents(features, [input.component])
  const current = feature.components ?? []
  const components = input.assigned ? [...new Set([...current, name])] : current.filter(value => value !== name)
  if (components.length > 24) throw new RequestError(400, 'A feature can have up to 24 components.')
  store.transaction(() => store.saveFeatureComponents(project, feature.key, components))
  return { components }
}

function isFeatureStatus(value: unknown): value is FeatureStatus {
  return featureStatuses.some(status => status === value)
}

export async function updateFeatureStatus(store: WorkspaceStore, project: string, input: Record<string, unknown>) {
  const { key, review } = input
  if (!isFeatureStatus(review) || Object.keys(input).some(field => field !== 'key' && field !== 'review'))
    throw new RequestError(400, 'Choose a valid feature status without changing other details.')
  const workspace = await projectWorkspace(store, project)
  const feature = workspace.frameworks.flatMap(f => f.features).find(item => item.key === key)
  if (!feature) throw new RequestError(404, 'Unknown feature.')
  store.transaction(() => store.saveFeatureStatus(project, feature.key, review))
  return { review }
}

export async function editFeature(store: WorkspaceStore, project: string, input: Record<string, unknown>) {
  const workspace = await projectWorkspace(store, project)
  const framework = workspace.frameworks.find(f => f.features.some(x => x.key === input.key))
  if (!framework) throw new RequestError(404, 'Unknown feature.')
  const feature = framework.features.find(item => item.key === input.key)!
  const { name, description, branch, review, stage, linked, components = feature.components ?? [] } = input
  const selected = normalizeComponents(workspace.frameworks.flatMap(f => f.features), components)
  if (typeof name !== 'string' || !name.trim() || name.length > 160 || typeof description !== 'string' || description.length > 32000 ||
      typeof branch !== 'string' || branch.length > 240 || typeof stage !== 'string' || (stage && !framework.actions.some(a => a.id === stage) &&
        !feature.guidance?.stages.some(s => s.id === stage)) ||
      !isFeatureStatus(review) ||
      !Array.isArray(linked) || linked.length > 100 || linked.some(p => typeof p !== 'string' || !workspace.files.includes(p) || !p.endsWith('.sdd') || p.startsWith('.specdd/')) ||
      (linked.length && framework.name !== 'SpecDD')) throw new RequestError(400, 'Check the feature details and linked specifications.')
  store.transaction(() => store.saveFeature(project, feature.key, {
    name: name.trim(), description, branch, stage, review, linked: [...new Set(linked)],
    components: selected,
  }))
  return {}
}
