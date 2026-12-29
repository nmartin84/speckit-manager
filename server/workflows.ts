import { createHash } from 'node:crypto'
import type { WorkspaceStore } from './store.ts'
import { readDocument, RequestError } from './repository.ts'
import { inheritedContracts, kitAction, presetAction, requiredDocument } from './stages.ts'
import { documentLines } from '../shared/specification.ts'
import type { Feature, GuidedStage, NativeFramework, StageState, WorkflowDeletion, WorkflowStage, WorkflowTransition } from '../shared/workspace.ts'
import { dependencyOrder, loadTemplate, manageTemplate, validateTemplate, type NativeStage as Stage } from './workflow-templates.ts'
const labels: Record<string, string> = {
  initialize: 'Project initialization', constitution: 'Constitution', specify: 'Specification', create: 'Specification',
  clarify: 'Clarify requirements', refine: 'Refine specification', review: 'Review specification', plan: 'Generate implementation plan',
  checklist: 'Generate checklist', tasks: 'Generate tasks', analyze: 'Analyze consistency', implement: 'Implement feature',
  converge: 'Converge', verify: 'Verify implementation', update: 'Update specification',
}
import { stageInventory } from './skill-inventory.ts'
import { catalog } from './skill-library.ts'
import { usesSlashSkills, type SkillBinding } from '../shared/skills.ts'
const constitution = '.specify/memory/constitution.md'
const digest = (value: unknown) => createHash('sha256').update(JSON.stringify(value)).digest('hex')

function definition(fw: NativeFramework, reviewed: boolean): Stage[] {
  const sdd = fw.name === 'SpecDD'
  const spec = sdd ? '*.sdd' : 'spec.md'
  const first = sdd ? 'create' : 'specify'
  const ids = sdd ? ['initialize', first, 'refine', 'review', 'implement', 'verify', 'update'] :
    ['constitution', first, 'review', 'refine', 'clarify', 'plan', 'checklist', 'tasks', 'analyze', 'implement', 'converge']
  const stages: Stage[] = []
  for (const id of ids) {
    const native = fw.actions.find(a => a.id === id)
    if (!native && ['clarify','checklist','analyze','converge'].includes(id)) continue
    const kit = !sdd && !native ? presetAction(kitAction(id, '', ''), fw.name === 'Spec Kit Lean') : undefined
    const stage: Stage = {
      id, label: labels[id], optional: !['initialize','constitution',first,'plan','tasks','implement','verify'].includes(id),
      scope: ['initialize','constitution'].includes(id) ? 'project' : 'feature',
      inputs: [...(native?.requires ?? kit?.requires ?? [])], outputs: [...(native?.produces ?? kit?.produces ?? [])], needs: [],
    }
    if (id === 'initialize') stage.outputs = ['.specdd/bootstrap.md']
    if (sdd && id !== 'initialize') stage.needs.push('initialize')
    if (id === first) stage.instruction = 'Revise the existing feature specification in its native format. Work only on the selected feature.'
    if (id === 'review' || id === 'refine') {
      stage.inputs = [spec]
      if (!native) {
        stage.instruction = id === 'review' ? 'Review the specification for ambiguity, missing requirements and acceptance criteria. Report findings.' :
          'Refine the existing specification and address outstanding requirements.'
        stage.readOnly = id === 'review'
      }
      if (id === 'review') stage.optional = !reviewed
    }
    if (['plan','checklist','tasks','analyze','implement','converge','verify'].includes(id)) {
      stage.needs.push(first)
      if (reviewed && !['checklist'].includes(id)) stage.needs.push('review')
    }
    if (!sdd && ['plan','tasks','analyze','implement','converge'].includes(id)) {
      stage.needs.push('constitution')
      if (id !== 'plan') stage.needs.push('plan')
      if (['analyze','implement','converge'].includes(id)) stage.needs.push('tasks')
    }
    if (id === 'verify' || id === 'converge') stage.needs.push('implement')
    stages.push(stage)
  }
  return stages
}

export function registerWorkflows(store: WorkspaceStore, project: string, fw: NativeFramework) {
  const add = store.db.prepare('INSERT OR IGNORE INTO workflow_definitions VALUES(?,?,?,?,?)')
  for (const reviewed of [false, true]) {
    const stages = definition(fw, reviewed)
    const label = fw.name + (reviewed ? ' with specification review' : '') + ' · ' + fw.workflowVersion
    const id = label + ' · ' + digest(stages).slice(0, 8)
    add.run(project, fw.name, id, label, JSON.stringify(stages))
    if (!reviewed) store.db.prepare('INSERT OR IGNORE INTO workflow_selections VALUES(?,?,?,?)').run(project, '', fw.name, id)
  }
  fw.workflows = store.db.prepare(`SELECT d.id,d.label,v.template,v.version FROM workflow_definitions d LEFT JOIN workflow_versions v
    ON v.project=d.project AND v.workflow=d.id WHERE d.project=? AND d.framework=? ORDER BY d.rowid DESC`).all(project, fw.name)
    .map(r => ({ id: String(r.id), label: String(r.label), template: r.template ? String(r.template) : undefined, version: Number(r.version) || undefined }))
  fw.defaultWorkflow = selection(store, project, '', fw)
  // Earlier versions recorded a stage on both native commands and ordinary, stage-labelled chat.
  // Import only turns whose creation record or submitted invocation identifies the action.
  const legacy = store.db.prepare(`SELECT t.id,t.prompt,t.stage,c.scope,fc.framework AS creation FROM turns t
    JOIN chats c ON c.id=t.chat LEFT JOIN feature_creations fc ON fc.turn=t.id
    WHERE t.project=? AND t.workflow='' AND t.stage!=''`).all(project)
  for (const turn of legacy) {
    const token = String(turn.prompt).trimStart().split(/\s+/, 1)[0]
    const invocation = token.match(/^[/\$](?:prompts:)?(speckit|specdd)[.-]([\w.-]+)$/)
    const namespace = fw.name === 'SpecDD' ? 'specdd' : 'speckit'
    if (turn.creation !== fw.name && !(invocation?.[1] === namespace && invocation[2] === turn.stage &&
      (!turn.scope || String(turn.scope).startsWith(namespace + ':')))) continue
    store.db.prepare('UPDATE turns SET workflow=? WHERE id=?').run(fw.defaultWorkflow, turn.id)
  }
}

function selection(store: WorkspaceStore, project: string, scope: string, fw: NativeFramework) {
  return String(store.db.prepare('SELECT workflow FROM workflow_selections WHERE project=? AND scope=? AND framework=?').get(project, scope, fw.name)?.workflow ?? '')
}

type Document = ReturnType<typeof readDocument>
function evidence(root: string) {
  const cache = new Map<string, Document | null>()
  return (file: string) => {
    if (!cache.has(file)) {
      try { cache.set(file, readDocument(root, file)) }
      catch (e) {
        if (!(e instanceof RequestError) && !['EACCES','EPERM','ENOENT'].includes(String((e as NodeJS.ErrnoException).code))) throw e
        cache.set(file, null)
      }
    }
    return cache.get(file)
  }
}

function pathsFor(pattern: string, fw: NativeFramework, f: Feature, projectScope = false) {
  const docs = [...new Set([...f.documents, ...(f.linked ?? [])])].sort()
  const dir = f.key.startsWith('specdd:file:') ? f.key.slice('specdd:file:'.length).split('/').slice(0,-1).join('/') :
    f.key.slice(f.key.indexOf(':') + 1)
  if (projectScope) return [pattern]
  if (pattern === '*.sdd') return docs.filter(d => d.toLowerCase().endsWith('.sdd'))
  if (pattern === 'checklists/*.md') return docs.filter(d => d.startsWith(dir + '/checklists/') && d.endsWith('.md'))
  const found = requiredDocument(pattern, [...fw.projectDocuments, ...docs], dir)
  if (pattern === '.specdd/bootstrap.md') return [pattern]
  if (docs.includes(pattern) || fw.projectDocuments.includes(pattern)) return [pattern]
  return [found ?? (dir && !pattern.startsWith('.specify/') ? dir + '/' + pattern : pattern)]
}

type Carry = { turn: string | null; inputs: string | null; skipped: number }
function taskInputBaseline(workflow: string, evidence: Carry, inputs: string) {
  return digest([workflow, evidence.turn, evidence.inputs, inputs])
}
type Evaluation = GuidedStage & { inputs: string; inputFiles: string[]; instruction?: string; readOnly?: boolean; evidence: Carry }
export function evaluate(store: WorkspaceStore, project: string, fw: NativeFramework, f: Feature, workflow: string, remember = false, carry = new Map<string, Carry>()): Evaluation[] {
  const stages = loadTemplate(store, project, fw, workflow).stages.filter(s => s.enabled)
  const custom = fw.workflows?.some(w => w.id === workflow && w.template)
  const projectRow = store.project(project)
  const doc = evidence(String(projectRow.root))
  const results: Evaluation[] = []
  const reusableArtifacts = new Set<string>()
  const runs = store.db.prepare(`SELECT t.id,t.status,t.stage,t.stage_inputs,t.workflow,v.template,COALESCE(fc.scope,c.scope) AS scope,t.detail,
    CASE WHEN t.status IN ('failed','cancelled','interrupted') THEN t.prompt END AS retry FROM turns t JOIN chats c ON c.id=t.chat
    LEFT JOIN feature_creations fc ON fc.turn=t.id
    JOIN workflow_definitions w ON w.project=t.project AND w.id=t.workflow
    LEFT JOIN workflow_versions v ON v.project=t.project AND v.workflow=t.workflow
    WHERE t.project=? AND w.framework=? AND (v.template IS NULL OR fc.turn IS NULL)
    AND (COALESCE(fc.scope,c.scope)=? OR (c.scope='' AND fc.turn IS NULL)) ORDER BY t.rowid DESC`).all(project, fw.name, f.key)
  const progress = custom ? store.db.prepare("SELECT * FROM custom_stage_progress WHERE project=? AND workflow=? AND (scope=? OR scope='')").all(project, workflow, f.key) :
    store.db.prepare("SELECT * FROM stage_progress WHERE project=? AND framework=? AND (scope=? OR scope='')").all(project, fw.name, f.key)
  const reviews = store.db.prepare('SELECT * FROM workflow_reviews WHERE project=?').all(project)
  const files = (pattern: string) => pathsFor(pattern, fw, f)
  const contextFiles = fw.name === 'SpecDD' ? [...fw.projectDocuments, ...inheritedContracts(
    String(projectRow.root), fw.features.flatMap(feature => feature.documents), files('*.sdd'),
  ).filter(file => !files('*.sdd').includes(file))] : []
  const missing = (patterns: string[], resolve: (p: string) => string[]) => patterns.filter(pattern => {
    const paths = resolve(pattern)
    return !paths.length || paths.some(file => !doc(file)?.content.trim())
  })
  const hasSkills = stages.some(s => s.skills?.length)
  const library = hasSkills ? catalog(store) : undefined
  const inventories = new Map<string, ReturnType<typeof stageInventory>>()
  for (const stage of dependencyOrder(stages)) {
    const id = stage.id
    const scope = stage.scope === 'project' ? '' : f.key
    const native = stage.kind === 'command' ? fw.actions.find(a => a.id === stage.command) : undefined
    const rule = stage.validation === 'framework' ? stage.command || id : ''
    const saved = progress.find(p => p.stage === id && p.scope === scope)
    const inherited = saved ? undefined : carry.get(id)
    const run = runs.find(r => r.stage === id && r.scope === scope && (custom ? r.workflow === workflow : !r.template)) ??
      runs.find(r => r.id === (saved?.inherited_turn ?? inherited?.turn))
    const skipped = Number(saved?.skipped ?? inherited?.skipped ?? 0)
    const stageFiles = (pattern: string) => pathsFor(pattern, fw, f, !scope)
    const inputPatterns = [...new Set([...stage.inputs, ...(native?.requires ?? [])])]
    const inputFiles = [...new Set([
      ...inputPatterns.flatMap(stageFiles), ...stages.filter(dep => stage.needs.includes(dep.id)).flatMap(dep =>
        dep.outputs.flatMap(pattern => pathsFor(pattern, fw, f, dep.scope === 'project'))),
      ...(scope ? contextFiles : []),
      ...(rule === 'implement' ? files('checklists/*.md') : []),
    ])].sort()
    const inputs = digest(inputFiles.map(file => [file, doc(file)?.revision]))
    const previous = (run?.status === 'complete' && run.stage_inputs) || saved?.inputs || inherited?.inputs
    const stageEvidence = { turn: run ? String(run.id) : null, inputs: previous ? String(previous) : null, skipped }
    const taskBaseline = !custom && fw.name !== 'SpecDD' && id === 'tasks'
      ? taskInputBaseline(workflow, stageEvidence, inputs) : undefined
    const stale = stage.kind !== 'artifact' && !!previous && inputs !== previous &&
      !(taskBaseline && saved?.accepted_task_inputs === taskBaseline)
    const absent = missing(stage.outputs, stageFiles)
    const required = missing(inputPatterns, stageFiles)
    const nativeImplementation = !custom && fw.name !== 'SpecDD' && rule === 'implement'
    const resumeFromTasks = nativeImplementation && !!f.tasks?.total &&
      (f.tasks.done > 0 || run?.workflow === workflow)
    const blocked: string[] = []
    const skillBindings: SkillBinding[] = [], skillIssues: string[] = []
    let missingPackage: string | undefined
    const references = [...(stage.skills ?? [])].sort((a,b) => Number(b.level === 'required') - Number(a.level === 'required'))
    for (const ref of references) {
      if (!inventories.has(scope)) inventories.set(scope,stageInventory(store,project,scope))
      const registered = library!.packages.find(p => p.id === ref.packageId)
      const portable = registered ? [registered.id] : [...new Set(library!.revisions
        .filter(r => r.name === ref.name && (!ref.source || r.source.locator === ref.source)).map(r => r.packageId))]
      const identity = portable.length === 1 ? portable[0] : undefined
      const assignment = library!.assignments.find(a => a.project === project && a.packageId === identity)
      const candidates = inventories.get(scope)!.copies.filter(c => identity && c.packageId === identity)
      const ready = candidates.filter(c => c.callable && !c.hidden && c.fingerprint && (!assignment?.pinned || c.revision === assignment.revision))
      const slash = usesSlashSkills(String(projectRow.agent))
      const unsupported = projectRow.agent === 'Claude Code' && (stage.kind === 'prompt' ? stage.readOnly : !native?.writes) ? 'Restricted stages cannot submit Claude slash skills.' :
        slash && skillBindings.length ? 'Prepare additional slash skills in separate turns.' : ''
      if (ready.length === 1 && !unsupported && !['review','artifact'].includes(stage.kind))
        skillBindings.push({ name:ready[0].name,destination:ready[0].destination,fingerprint:ready[0].fingerprint!,required:ref.level === 'required' })
      else {
        const reason = ref.level + ' skill ' + ref.name + ' · ' + (unsupported || (ready.length > 1 ? 'Choose a unique installation.' :
          ready.length ? 'This checkpoint does not submit an agent turn.' : portable.length > 1 ? 'Resolve the ambiguous package reference in the workflow editor.' :
          candidates.some(c => c.hidden) ? 'Show this copy in the picker from Project skills.' :
          assignment?.pinned && !candidates.some(c => c.revision === assignment.revision) ? 'Install the pinned revision in Project skills.' :
          candidates[0]?.reason || 'Assign or install in Project skills.'))
        skillIssues.push(reason)
        missingPackage ??= identity ?? ref.packageId
        if (ref.level === 'required') blocked.push(reason)
      }
    }
    if (required.length) blocked.push('Missing required artifacts: ' + required.join(', '))
    const dependencies = results.filter(r => stage.needs.includes(r.id) && !['completed','skipped'].includes(r.state) &&
      !(resumeFromTasks && reusableArtifacts.has(r.id)))
    const reviewDocuments = new Set<string>()
    const pendingReview = new Set<string>()
    if (stage.kind === 'review' || stage.validation === 'approved') {
      for (const file of stage.inputs.flatMap(stageFiles)) {
        if (doc(file)) reviewDocuments.add(file)
        if (stage.validation !== 'approved') continue
        const review = reviews.find(r => r.document === file)
        if (!review || review.open_comments || review.approved_revision !== doc(file)?.revision) {
          blocked.push('Approve the current revision of ' + file + ' and resolve open comments.')
          if (doc(file)) pendingReview.add(file)
        }
      }
    }
    if (['plan','tasks','implement','verify','converge'].includes(rule)) {
      if (['Changes requested','Needs re-review'].includes(f.review || '')) blocked.push('Feature review: ' + f.review)
      for (const review of reviews.filter(r => inputFiles.includes(String(r.document)))) {
        if (Number(review.open_comments)) {
          blocked.push(review.document + ' has outstanding review comments.')
          pendingReview.add(String(review.document))
        }
        if (review.approval_required && review.approved_revision !== doc(String(review.document))?.revision) {
          blocked.push('Approval required for the current revision of ' + review.document + '.')
          pendingReview.add(String(review.document))
        }
      }
    }
    if (rule === 'implement' && !nativeImplementation) {
      for (const file of files('checklists/*.md')) {
        const checklist = doc(file)
        if (!checklist || documentLines(checklist.content, false).some(l => /^\s*[-*+]\s+\[ \]/.test(l)))
          blocked.push('Complete the required checks in ' + file + '.')
      }
    }
    let issue = ''
    if (rule === 'create' && files('*.sdd').some(f => !/^Spec:[ \t]*\S/im.test(doc(f)?.content ?? ''))) issue = 'Add the native Spec: declaration to each selected contract.'
    if (rule === 'constitution' && /\[PROJECT_NAME\]/i.test(doc(constitution)?.content ?? '')) issue = 'Ratify the project constitution template.'
    if ((['specify','create'].includes(rule) || stage.validation === 'resolved') && f.outstanding?.length) issue = f.outstanding[0]
    if (rule === 'tasks' && !absent.length && !f.tasks?.total) issue = 'Add native task checkboxes to tasks.md.'
    if (stage.validation === 'tasks' && !f.tasks?.total) issue = 'Define tasks for this feature.'
    if ((rule === 'implement' || stage.validation === 'tasks') && f.tasks && f.tasks.done < f.tasks.total) {
      const remaining = f.tasks.total - f.tasks.done
      issue = remaining + (remaining === 1 ? ' unfinished task.' : ' unfinished tasks.')
    }
    const outputStage = stage.completion === 'artifacts'
    const complete = !absent.length && !issue && (run?.status === 'complete' || (outputStage && !run))
    // Existing planning documents can support a resume even if their generation inputs changed.
    // Keep genuine validation failures and non-artifact checkpoints as prerequisites.
    if (outputStage && complete && !blocked.length && dependencies.every(d => reusableArtifacts.has(d.id)))
      reusableArtifacts.add(id)
    if (dependencies.length) blocked.unshift(dependencies[0].label + ' — ' + dependencies[0].reason)
    const keepTasksToken = taskBaseline && stale && complete && !blocked.length
      ? digest([taskBaseline, doc(stageFiles('tasks.md')[0])?.revision]) : undefined
    if (keepTasksToken) reviewDocuments.add(stageFiles('tasks.md')[0])
    const invocation = stage.kind === 'review' ? stage.instruction || 'I reviewed ' + stage.label + '.' :
      stage.kind === 'prompt' ? stage.instruction : native?.invocation
    const available = !!invocation
    let state: StageState, reason: string
    if (run?.status === 'running') { state = 'active'; reason = 'Execution in progress.' }
    else if (blocked.length) { state = 'blocked'; reason = blocked.join(' ') }
    else if (skipped && stage.optional) { state = 'skipped'; reason = 'Skipped by user.' }
    else if (resumeFromTasks && (run?.retry || issue)) {
      state = 'outstanding'
      reason = issue ? 'Resume from tasks.md. ' + issue : 'All tasks are checked. Resume final validation.'
    }
    else if (run && run.status !== 'complete') { state = 'outstanding'; reason = String(run.detail || ('Last execution ' + run.status + '.')) }
    else if (stale) { state = 'outstanding'; reason = keepTasksToken
      ? 'Planning inputs changed. Open Generate tasks to keep the existing task list or prepare a new one.'
      : 'Upstream artifacts changed. Revisit this stage.' }
    else if (issue) { state = 'outstanding'; reason = issue }
    else if (complete) { state = 'completed'; reason = run ? 'Execution and current checks passed.' : 'Validated repository artifacts.' }
    else if (stage.kind === 'artifact' && absent.length) { state = 'blocked'; reason = 'Missing outputs: ' + absent.join(', ') }
    else if (!available) { state = 'blocked'; reason = 'Check framework setup for this stage.' }
    else if (absent.length && run) { state = 'outstanding'; reason = 'Missing outputs: ' + absent.join(', ') }
    else { state = stage.optional ? 'optional' : 'active'; reason = absent.length ? 'Expected output: ' + absent.join(', ') : 'Ready to run.' }
    if (remember && complete && !previous && !required.length) {
      if (custom) store.db.prepare(`INSERT INTO custom_stage_progress(project,scope,workflow,stage,inputs) VALUES(?,?,?,?,?)
        ON CONFLICT(project,scope,workflow,stage) DO UPDATE SET inputs=excluded.inputs`).run(project, scope, workflow, id, inputs)
      else store.db.prepare(`INSERT INTO stage_progress(project,scope,framework,stage,inputs) VALUES(?,?,?,?,?)
        ON CONFLICT(project,scope,framework,stage) DO UPDATE SET inputs=excluded.inputs`).run(project, scope, fw.name, id, inputs)
    }
    const resume = resumeFromTasks && state === 'outstanding' && !blocked.length && available
    const prompt = !blocked.length && invocation && run?.status !== 'running' ?
      String((!resume && run?.retry) || [...(usesSlashSkills(String(projectRow.agent)) ? skillBindings.map(s => '/' + s.name) : []),
        invocation,...(projectRow.agent === 'Codex' ? skillBindings.map(s => '$' + s.name) : []),stage.skillInstructions, resume && 'Resume from the current tasks.md.', 'Project: ' + projectRow.name, scope && 'Feature: ' + f.name,
        scope && (fw.name === 'SpecDD' ? files('*.sdd').join(', ') : f.key.slice(8)),
        custom && stage.inputs.length && 'Inputs: ' + stage.inputs.join(', '), custom && stage.outputs.length && 'Expected outputs: ' + stage.outputs.join(', ')].filter(Boolean).join('\n')) : undefined
    results.push({ id, label: stage.label, optional: stage.optional, scope: stage.scope, state, reason, retry: !!run?.retry,
      resume, skillBindings, skillIssues, missingPackage,
      stale: stale || dependencies.some(d => d.stale), prompt, inputs, inputFiles, instruction: stage.kind === 'prompt' ? stage.instruction : undefined,
      readOnly: stage.readOnly, manual: stage.kind === 'review', command: native?.id, description: stage.description, next: stage.next,
      outputs: stage.outputs, keepTasksToken, reviewDocuments: [...new Set([...pendingReview, ...reviewDocuments])],
      evidence: stageEvidence })
  }
  return stages.map(s => results.find(r => r.id === s.id)!)
}

export function attachGuidance(store: WorkspaceStore, project: string, fw: NativeFramework) {
  registerWorkflows(store, project, fw)
  for (const feature of fw.features) {
    store.db.prepare('INSERT OR IGNORE INTO workflow_selections VALUES(?,?,?,?)').run(project, feature.key, fw.name, fw.defaultWorkflow!)
    const workflow = selection(store, project, feature.key, fw)
    const stages = evaluate(store, project, fw, feature, workflow, true).map(({ inputs, inputFiles, instruction, readOnly, evidence, ...stage }) => stage)
    feature.guidance = { workflow, stages }
  }
}

function deleteWorkflow(store: WorkspaceStore, project: string, fw: NativeFramework, data: Record<string, unknown>) {
  // Only custom versions have a template. Resolve the whole family again inside the write transaction.
  const template = fw.workflows?.find(w => w.id === data.workflow)?.template
  if (!template) throw new RequestError(409, 'Choose an existing custom workflow. Built-in workflows cannot be deleted.')
  const versions = store.db.prepare(`SELECT d.id,d.label FROM workflow_versions v JOIN workflow_definitions d
    ON d.project=v.project AND d.id=v.workflow WHERE v.project=? AND v.template=? AND d.framework=? ORDER BY v.version`)
    .all(project, template, fw.name).map(row => ({ id: String(row.id), label: String(row.label) }))
  if (!versions.some(v => v.id === data.workflow)) throw new RequestError(409, 'This workflow is no longer available.')
  const assignments = store.db.prepare(`SELECT s.scope,d.label FROM workflow_selections s JOIN workflow_versions v
    ON v.project=s.project AND v.workflow=s.workflow JOIN workflow_definitions d ON d.project=v.project AND d.id=v.workflow
    WHERE v.project=? AND v.template=? ORDER BY s.scope`).all(project, template).map(row => {
      const feature = fw.features.find(f => f.key === row.scope)
      const owner = row.scope ? feature?.name || String(row.scope) : 'Project default for future features'
      return owner + ' · ' + row.label
    })
  const preview: WorkflowDeletion = { versions, assignments, token: digest([project, fw.name, template, versions, assignments]) }
  if (data.operation === 'previewDelete') return preview
  if (assignments.length) throw new RequestError(409, 'Reassign this workflow before deleting it. ' + assignments.join(', '))
  if (data.token !== preview.token) throw new RequestError(409, 'Workflow changed. Review the deletion again.')
  store.assertIdle(project)
  const preserve = store.db.prepare('UPDATE turns SET deleted_workflow_label=? WHERE project=? AND workflow=?')
  const progress = store.db.prepare('DELETE FROM custom_stage_progress WHERE project=? AND workflow=?')
  const definition = store.db.prepare('DELETE FROM workflow_definitions WHERE project=? AND id=?')
  const version = store.db.prepare('DELETE FROM workflow_versions WHERE project=? AND workflow=?')
  for (const { id, label } of versions) {
    preserve.run(label, project, id)
    progress.run(project, id)
    definition.run(project, id)
    version.run(project, id)
  }
  return {}
}

export function changeWorkflow(store: WorkspaceStore, project: string, fw: NativeFramework, feature: Feature | undefined, data: Record<string, unknown>) {
  if (data.operation === 'previewDelete' || data.operation === 'delete') return deleteWorkflow(store, project, fw, data)
  if (['export','import','publish'].includes(String(data.operation))) return manageTemplate(store, project, fw, data)
  store.assertIdle(project)
  const scope = feature?.key ?? ''
  const current = selection(store, project, scope, fw)
  if (data.expected !== current) throw new RequestError(409, 'Workflow changed. Refresh and review again.')
  if (data.operation === 'keepTasks') {
    const stage = feature && evaluate(store, project, fw, feature, current).find(s => s.id === 'tasks')
    if (!stage?.keepTasksToken || stage.keepTasksToken !== data.token)
      throw new RequestError(409, 'The task list or its prerequisites changed. Review the current tasks again.')
    const baseline = taskInputBaseline(current, stage.evidence, stage.inputs)
    store.db.prepare(`INSERT INTO stage_progress(project,scope,framework,stage,accepted_task_inputs) VALUES(?,?,?,'tasks',?)
      ON CONFLICT(project,scope,framework,stage) DO UPDATE SET accepted_task_inputs=excluded.accepted_task_inputs`)
      .run(project, scope, fw.name, baseline)
    return {}
  }
  if (data.operation === 'skip') {
    const stage = feature && evaluate(store, project, fw, feature, current).find(s => s.id === data.stage)
    if (!stage || !stage.optional || stage.scope !== 'feature') throw new RequestError(409, 'Choose an optional feature stage.')
    if (fw.workflows?.find(w => w.id === current)?.template) store.db.prepare(`INSERT INTO custom_stage_progress(project,scope,workflow,stage,skipped) VALUES(?,?,?,?,1)
      ON CONFLICT(project,scope,workflow,stage) DO UPDATE SET skipped=1`).run(project, scope, current, stage.id)
    else store.db.prepare(`INSERT INTO stage_progress(project,scope,framework,stage,skipped) VALUES(?,?,?,?,1)
      ON CONFLICT(project,scope,framework,stage) DO UPDATE SET skipped=1`).run(project, scope, fw.name, stage.id)
    return {}
  }
  const target = String(data.target)
  if (!fw.workflows?.some(w => w.id === target)) throw new RequestError(409, 'Choose a compatible workflow version.')
  const targetOption = fw.workflows.find(w => w.id === target)!
  const targetDef = loadTemplate(store, project, fw, target)
  if (targetOption.template) validateTemplate(targetDef, fw)
  const before = feature ? evaluate(store, project, fw, feature, current) : []
  const currentDef = loadTemplate(store, project, fw, current)
  const prior = signatures(currentDef.stages)
  const proposed = signatures(targetDef.stages)
  const carry = new Map<string, Carry>()
  if (targetOption.template && targetOption.template === fw.workflows.find(w => w.id === current)?.template) {
    for (const s of before) {
      if (s.scope === 'feature' && prior.get(s.id) === proposed.get(s.id)) carry.set(s.id, s.evidence)
    }
  }
  const after = feature ? evaluate(store, project, fw, feature, target, false, carry) : []
  const ordered = targetDef.stages.filter(s => s.enabled)
  const previous = currentDef.stages.filter(s => s.enabled)
  const rows = [...new Set([...ordered,...previous].map(s => s.id))].map(id => {
    const old = previous.find(s => s.id === id), next = ordered.find(s => s.id === id)
    return { id, label: (next || old)!.label, before: before.find(s => s.id === id)?.state, after: after.find(s => s.id === id)?.state,
      skills:after.find(s => s.id === id)?.skillIssues ?? next?.skills?.map(ref => ref.level + ' skill ' + ref.name),
      beforeRequirement: old && (old.optional ? 'Optional' : 'Required'), changed: prior.get(id) !== proposed.get(id),
      requirement: next ? next.optional ? 'Optional' : 'Required' : 'Removed' }
  })
  const preview: WorkflowTransition = { token: digest([project, scope, current, target, before, after]), rows }
  if (data.operation === 'preview') return preview
  if (data.operation !== 'apply' || data.token !== preview.token) throw new RequestError(409, 'Progress changed. Preview the transition again.')
  for (const [stage, evidence] of carry) store.db.prepare(`INSERT OR IGNORE INTO custom_stage_progress
    (project,scope,workflow,stage,inputs,skipped,inherited_turn) VALUES(?,?,?,?,?,?,?)`).run(project, scope, target, stage, evidence.inputs, evidence.skipped, evidence.turn)
  store.db.prepare('UPDATE workflow_selections SET workflow=? WHERE project=? AND scope=? AND framework=?').run(target, project, scope, fw.name)
  return {}
}

function signatures(stages: WorkflowStage[]) {
  const values = new Map<string,string>()
  for (const s of dependencyOrder(stages.filter(s => s.enabled))) {
    values.set(s.id, digest([s.kind,s.scope,s.command,s.instruction,s.readOnly,s.inputs,s.outputs,s.validation,s.completion,
      s.skills ?? [], s.skillInstructions ?? '', s.needs.map(id => [id,values.get(id)])]))
  }
  return values
}

export function finishedInputs(root: string, files: string[]) {
  const doc = evidence(root)
  return digest(files.map(file => [file, doc(file)?.revision]))
}
