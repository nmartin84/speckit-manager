import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { WorkspaceStore } from '../server/store.ts'
import { projectWorkspace, prepareTurn } from '../server/feature-workspace.ts'
import { changeWorkflow } from '../server/workflows.ts'
import { readDocument } from '../server/repository.ts'
import { ChatService } from '../server/chat.ts'
import { changeReview, observeDocument, reviewDetails } from '../server/document-review.ts'

test('deleting a custom workflow checks every version and preserves chats, built-ins and namesakes', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'workflow-delete-'))
  const file = path.join(root, 'state.sqlite')
  let store = new WorkspaceStore(file)
  t.after(async () => { store.db.close(); await fs.rm(root, { recursive: true, force: true }) })
  await fs.mkdir(path.join(root, '.specdd'))
  await fs.writeFile(path.join(root, '.specdd/bootstrap.md'), 'Version: 1.0')
  await fs.writeFile(path.join(root, 'search.sdd'), 'Spec: Search')
  const project = store.register(root, 'Search').id
  const workspace = async () => (await projectWorkspace(store, project)).frameworks[0]
  let fw = await workspace()
  const builtin = fw.defaultWorkflow
  const scope = fw.features[0].key
  const op = data => store.transaction(() => changeWorkflow(store, project, fw, data.scope ? fw.features[0] : undefined, data))
  const preview = workflow => op({ operation: 'previewDelete', workflow })
  const remove = (workflow, token) => op({ operation: 'delete', workflow, token })
  for (const option of fw.workflows) {
    assert.throws(() => preview(option.id), /Built-in workflows cannot be deleted/)
    assert.throws(() => remove(option.id, 'invalid'), /Built-in workflows cannot be deleted/)
  }
  const definition = { name: 'Review', framework: fw.name, stages: [{
    id: 'check', label: 'Read spec', scope: 'feature', description: '', kind: 'review', enabled: true, optional: true,
    command: '', instruction: 'Reviewed.', readOnly: true, needs: [], inputs: [], outputs: [], next: [],
    validation: 'none', completion: 'submission',
  }] }
  const first = op({ operation: 'publish', definition })
  const namesake = op({ operation: 'publish', definition })
  fw = await workspace()
  const initial = preview(first.id)
  const second = op({ operation: 'publish', parent: first.id, definition: { ...definition, name: 'Renamed' } })
  assert.throws(() => remove(first.id, initial.token), /Workflow changed/)
  fw = await workspace()
  const unused = preview(second.id)
  assert.deepEqual(unused.versions.map(v => v.id), [first.id, second.id])
  assert.throws(() => remove(second.id, undefined), /Workflow changed/)
  async function assign(scope, target) {
    const expected = scope ? fw.features[0].guidance.workflow : fw.defaultWorkflow
    const request = { scope, expected, target }
    const { token } = op({ ...request, operation: 'preview' })
    op({ ...request, operation: 'apply', token })
    fw = await workspace()
  }
  await assign(scope, first.id)
  assert.throws(() => remove(second.id, unused.token), /Reassign/)
  assert.ok(preview(second.id).assignments[0].includes(fw.features[0].name))
  const chat = store.chats(project, scope, 'Codex')[0].id
  const service = new ChatService(store, { startAgent() { assert.fail('Manual review launched an agent') } })
  await service.start(project, chat, 'Reviewed.', { framework: fw.name, workflow: first.id, id: 'check' })
  op({ operation: 'skip', scope, stage: 'check', expected: first.id })
  await assign('', second.id)
  await assign(scope, builtin)
  assert.throws(() => remove(first.id, unused.token), /Project default/)
  await assign('', builtin)
  const progress = () => store.db.prepare('SELECT count(*) AS n FROM custom_stage_progress WHERE project=?').get(project).n
  assert.equal(progress(), 1)
  remove(first.id, preview(first.id).token)
  assert.equal(progress(), 0)
  assert.throws(() => remove(first.id, unused.token), /no longer available/)
  store.db.close()
  store = new WorkspaceStore(file)
  fw = await workspace()
  assert.equal(fw.defaultWorkflow, builtin)
  assert.equal(fw.features[0].guidance.workflow, builtin)
  assert.deepEqual(fw.workflows.filter(w => w.template).map(w => w.id), [namesake.id])
  for (const w of [first, second]) assert.throws(() => op({ operation: 'export', workflow: w.id }), /available workflow/)
  assert.deepEqual(op({ operation: 'export', workflow: namesake.id }), definition)
  const [turn] = store.history(chat)
  assert.equal(turn.workflow, first.id)
  assert.equal(turn.deletedWorkflowLabel, first.label)
  assert.equal(turn.prompt, 'Reviewed.')
  assert.equal(await fs.readFile(path.join(root, 'search.sdd'), 'utf8'), 'Spec: Search')
})

test('custom command bindings follow the installed adapter and project checkpoints follow the originating feature pin', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'custom-bindings-'))
  let store = new WorkspaceStore(path.join(root, 'state.sqlite'))
  t.after(async () => { store.db.close(); await fs.rm(root, { recursive: true, force: true }) })
  for (const folder of ['.specify/memory','.agents/skills/speckit-analyze','specs/search'])
    await fs.mkdir(path.join(root,folder), { recursive: true })
  await fs.writeFile(path.join(root,'.specify/memory/constitution.md'), '# Ratified')
  await fs.writeFile(path.join(root,'.agents/skills/speckit-analyze/SKILL.md'), '# Analyze')
  for (const doc of ['spec','plan','tasks']) await fs.writeFile(path.join(root,'specs/search',doc + '.md'), '# Search')
  const id = store.register(root,'Search').id
  const workspace = async () => (await projectWorkspace(store,id)).frameworks[0]
  let fw = await workspace()
  const scope = fw.features[0].key
  const operate = data => store.transaction(() => changeWorkflow(store,id,fw,data.scope ? fw.features.find(f => f.key === data.scope) : undefined,data))
  const source = operate({ operation: 'export', workflow: fw.defaultWorkflow })
  const command = { ...source.stages.find(s => s.id === 'analyze'), id: 'audit', label: 'Audit the design',
    needs: ['gate'], validation: 'approved' }
  const gate = { ...command, id: 'gate', label: 'Approve project policy', scope: 'project', kind: 'review', readOnly: true,
    command: '', instruction: 'Policy reviewed.', validation: 'none', needs: [], inputs: ['.specify/memory/constitution.md'] }
  const disabled = { ...gate, id: 'later', enabled: false }
  const definition = { name: 'Design audit', framework: fw.name, stages: [command,gate,disabled] }
  assert.throws(() => operate({ operation: 'import', definition: { ...definition, framework: 'SpecDD' } }), /Audit the design.*SpecDD/)
  const v1 = operate({ operation: 'publish', definition })
  fw = await workspace()
  function apply(scope, target) {
    const expected = scope ? fw.features.find(f => f.key === scope).guidance.workflow : fw.defaultWorkflow
    const request = { scope, target, expected }
    const { token } = operate({ ...request, operation: 'preview' })
    operate({ ...request, operation: 'apply', token })
  }
  apply(scope, v1.id)
  fw = await workspace()
  assert.deepEqual(fw.features[0].guidance.stages.map(s => s.id), ['audit','gate'])
  const blocked = fw.features[0].guidance.stages[0]
  assert.equal(blocked.state, 'blocked')
  assert.match(blocked.reason, /Approve project policy/)
  assert.deepEqual(blocked.reviewDocuments, command.inputs.map(file => 'specs/search/' + file))
  assert.deepEqual(fw.features[0].guidance.stages[1].reviewDocuments, ['.specify/memory/constitution.md'])
  const selected = { framework: fw.name, workflow: v1.id, id: 'audit' }
  await assert.rejects(prepareTurn(store,id,scope,'Audit',selected), /Approve project policy/)
  store.ensureDefaults(id,[''],'Codex')
  const chat = store.chats(id,'','Codex')[0].id
  const checkpoint = { ...selected, id: 'gate', origin: scope }
  await assert.rejects(prepareTurn(store,id,'','Confirm',{ ...checkpoint, origin: undefined }), /Workflow changed/)
  const service = new ChatService(store, { startAgent() { assert.fail('Manual review launched an agent') } })
  await service.start(id,chat,'Reviewed the policy.',checkpoint)
  assert.equal(store.history(chat)[0].workflow,v1.id)
  await assert.rejects(prepareTurn(store,id,scope,'Audit',selected), /Approve the current revision/)
  for (const doc of command.inputs) {
    const file = 'specs/search/' + doc
    store.transaction(() => {
      const key = [id,file]
      observeDocument(store,key,readDocument(root,file))
      changeReview(store,key,{ ...reviewDetails(store,key), operation:'approve' })
    })
  }
  fw = await workspace()
  const guided = fw.features[0].guidance.stages
  assert.ok(!guided.some(s => s.id === disabled.id))
  assert.match(guided.find(s => s.id === 'audit').prompt, /\$speckit-analyze/)
  for (const prepared of [await prepareTurn(store,id,scope,'Review this design.',selected), await prepareTurn(store,id,scope,'$speckit-analyze')]) {
    assert.equal(prepared.stage,'audit')
    assert.equal(prepared.readOnly,true)
    assert.match(prepared.context,/\.agents\/skills\/speckit-analyze\/SKILL.md/)
  }
  await assert.rejects(prepareTurn(store,id,'','Confirm',{ ...checkpoint, id: disabled.id }), /current workflow/)
  const v2 = operate({ operation: 'publish', parent: v1.id, definition })
  assert.throws(() => operate({ operation: 'publish', parent: v1.id, definition }), /newer version/)
  fw = await workspace()
  apply('',v2.id)
  await assert.rejects(prepareTurn(store,id,'','Confirm',{ framework: fw.name, id: 'gate', expectedWorkflow: v1.id }), /Workflow changed/)
  await fs.mkdir(path.join(root,'specs/new'))
  await fs.writeFile(path.join(root,'specs/new/spec.md'),'# New')
  store.db.close()
  store = new WorkspaceStore(path.join(root,'state.sqlite'))
  fw = await workspace()
  assert.equal(fw.features.find(f => f.key === scope).guidance.workflow,v1.id)
  const newer = fw.features.find(f => f.key === 'speckit:specs/new').guidance
  assert.equal(newer.workflow,v2.id)
  assert.notEqual(newer.stages.find(s => s.id === gate.id).state,'completed')
  assert.equal(store.history(chat)[0].workflow,v1.id)
  apply(scope,v2.id)
  store.db.close()
  store = new WorkspaceStore(path.join(root, 'state.sqlite'))
  fw = await workspace()
  assert.equal(fw.features.find(f => f.key === scope).guidance.workflow,v2.id)
  assert.equal(store.history(chat)[0].workflow,v1.id)
})

test('implementation can resume with the existing task list after a quickstart edit and timeout', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'resume-implementation-'))
  const database = path.join(root, 'workspace.sqlite')
  let store = new WorkspaceStore(database)
  t.after(async () => { store.db.close(); await fs.rm(root, { recursive: true, force: true }) })
  const dir = 'specs/search'
  const scope = 'speckit:' + dir
  const taskFile = path.join(root, dir, 'tasks.md')
  const quickstart = path.join(root, dir, 'quickstart.md')
  await fs.mkdir(path.join(root, dir), { recursive: true })
  await fs.mkdir(path.join(root, '.specify/memory'), { recursive: true })
  await fs.writeFile(path.join(root, '.specify/memory/constitution.md'), '# Ratified')
  for (const name of ['tasks', 'implement']) {
    const skill = path.join(root, '.agents/skills/speckit-' + name)
    await fs.mkdir(skill, { recursive: true })
    await fs.writeFile(path.join(skill, 'SKILL.md'), name)
  }
  for (const file of ['spec', 'plan', 'data-model', 'research', 'quickstart'])
    await fs.writeFile(path.join(root, dir, file + '.md'), '# ' + file)
  await fs.writeFile(taskFile, '- [ ] Build\n- [ ] Verify')
  const id = store.register(root, 'Search').id
  store.configureAgent(id, '', 'Codex', 'Codex', { model: '', effort: '' }, true, false)
  const workspace = async () => (await projectWorkspace(store, id)).frameworks[0]
  let fw = await workspace()
  const tasks = () => fw.features[0].guidance.stages.find(s => s.id === 'tasks')
  const chat = store.chats(id, scope, 'Codex')[0].id
  async function record(stage, status, prompt = '$speckit-' + stage) {
    const request = await prepareTurn(store, id, scope, prompt)
    const turn = store.beginTurn(id, chat, prompt, { model: '', effort: '' }, stage, 'Workspace edits enabled')
    store.db.prepare('UPDATE turns SET workflow=?,stage_inputs=? WHERE id=?').run(request.workflow, request.inputs, turn)
    store.updateTurn(turn, status, '', status === 'failed' ? 'Agent exceeded the 15-minute run limit.' : '')
  }
  await record('tasks', 'complete')
  await record('implement', 'failed', '$speckit-implement Only build the first task.')
  const partial = '- [x] Build\n- [ ] Verify'
  await fs.writeFile(taskFile, partial)
  fw = await workspace()
  assert.equal(tasks().state, 'completed')
  await fs.appendFile(quickstart, '\nFirst launch verified.')
  const implementation = () => fw.features[0].guidance.stages.find(s => s.id === 'implement')
  fw = await workspace()
  assert.equal(tasks().stale, true)
  assert.equal(implementation().resume, true)
  assert.doesNotMatch(implementation().prompt, /Only build the first task/)
  assert.match(implementation().reason, /1 unfinished tasks?\./)
  store.db.close()
  store = new WorkspaceStore(database)
  fw = await workspace()
  const selected = { framework: fw.name, id: 'implement', workflow: fw.features[0].guidance.workflow }
  for (const action of [undefined, selected]) {
    const request = await prepareTurn(store, id, scope, '$speckit-implement Resume verification', action)
    assert.equal(request.stage, 'implement')
    assert.match(request.context, /Preserve checked tasks/)
  }
  const planFile = dir + '/plan.md'
  store.setWorkflowReview(id, planFile, { approvalRequired: true, openComments: 1, approvedRevision: null })
  await assert.rejects(prepareTurn(store, id, scope, '$speckit-implement'), /outstanding review comments/)
  store.setWorkflowReview(id, planFile, { approvalRequired: true, openComments: 0, approvedRevision: readDocument(root, planFile).revision })
  await fs.writeFile(taskFile, '# Tasks pending')
  await assert.rejects(prepareTurn(store, id, scope, '$speckit-implement'), /Generate tasks/)
  await fs.writeFile(taskFile, partial)
  // The explicit planning action is still available independently of resuming the turn.
  function keep(token) {
    return store.transaction(() => changeWorkflow(store, id, fw, fw.features[0], {
      operation: 'keepTasks', expected: fw.features[0].guidance.workflow, token,
    }))
  }
  assert.deepEqual(tasks().reviewDocuments, [dir + '/tasks.md'])
  const oldToken = tasks().keepTasksToken
  await fs.appendFile(taskFile, '\n')
  assert.throws(() => keep(oldToken), /changed/)
  fw = await workspace()
  keep(tasks().keepTasksToken)
  store.db.close()
  store = new WorkspaceStore(database)
  fw = await workspace()
  assert.equal(tasks().state, 'completed')
  assert.equal((await prepareTurn(store, id, scope, '$speckit-implement ')).stage, 'implement')
  assert.equal(await fs.readFile(taskFile, 'utf8'), partial + '\n')
  assert.deepEqual(store.history(chat).map(turn => turn.status), ['complete', 'failed'])
  await fs.appendFile(quickstart, '\nNew deployment requirements.')
  await fs.appendFile(path.join(root, dir, 'spec.md'), '\nApproved new requirement.')
  fw = await workspace()
  assert.equal(tasks().state, 'blocked')
  assert.equal(implementation().resume, true)
  await record('implement', 'complete')
  fw = await workspace()
  assert.equal(implementation().resume, true)
  await fs.writeFile(taskFile, '- [X] Build\n- [X] Verify')
  await record('implement', 'complete')
  fw = await workspace()
  assert.equal(implementation().state, 'completed')
  assert.equal(implementation().resume, false)
})

for (const lean of [false, true]) test((lean ? 'Lean' : 'Standard') + ' checks prerequisites, approvals, skips and upstream revisions across restart', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'guided-workflow-'))
  const state = path.join(root, 'workspace.sqlite')
  let store = new WorkspaceStore(state)
  t.after(async () => { store.db.close(); await fs.rm(root, { recursive: true, force: true }) })
  async function write(file, content) {
    await fs.mkdir(path.dirname(path.join(root, file)), { recursive: true })
    await fs.writeFile(path.join(root, file), content)
  }
  const spec = 'specs/search/spec.md'
  await write('.specify/memory/constitution.md', '# Constitution')
  await write('.specify/integration.json', '{"version":"1.0"}')
  if (lean) await write('.specify/presets/.registry', '{"presets":{"lean":{"enabled":true,"version":"1.0"}}}')
  for (const id of ['specify','clarify','plan','tasks','implement']) await write('.agents/skills/speckit-' + id + '/SKILL.md', '# ' + id)
  await write(spec, '[NEEDS CLARIFICATION: ordering]')
  await write('specs/search/plan.md', '# Indexed search')
  await write('specs/search/tasks.md', '- [ ] Implement sorting')
  const id = store.register(root, 'Search').id
  store.configureAgent(id, '', 'Codex', 'Codex', { model: '', effort: '' }, true, false)
  const scope = 'speckit:specs/search'
  const workspace = async () => (await projectWorkspace(store, id)).frameworks[0]
  const stage = (fw, key) => fw.features.find(f => f.key === scope).guidance.stages.find(s => s.id === key)
  let fw = await workspace()
  assert.equal(stage(fw, 'specify').state, 'outstanding')
  assert.equal(stage(fw, 'plan').state, 'blocked')
  await assert.rejects(prepareTurn(store, id, scope, '$speckit-plan'), /ordering/)
  assert.equal((await prepareTurn(store, id, scope, '$speckit-clarify')).stage, 'clarify')
  await write(spec, '# Search\nReturn matches in title order.')
  fw = await workspace()
  if (!lean) {
    assert.match(stage(fw, 'plan').reason, /research.md/)
    for (const file of ['research','data-model','quickstart']) await write('specs/search/' + file + '.md', '# ' + file)
    fw = await workspace()
  }
  const plan = stage(fw, 'plan')
  assert.ok(plan.prompt.includes('$speckit-plan'))
  const request = await prepareTurn(store, id, scope, plan.prompt, { framework: fw.name, id: 'plan', workflow: fw.defaultWorkflow })
  // Record a completed plan at the same boundary used by ChatService.
  const chat = store.chats(id, scope, 'Codex')[0].id
  const turn = store.beginTurn(id, chat, plan.prompt, { model: '', effort: '' }, 'plan', 'Workspace edits enabled')
  store.db.prepare('UPDATE turns SET workflow=?,stage_inputs=? WHERE id=?').run(request.workflow, request.inputs, turn)
  store.updateTurn(turn, 'complete', 'Plan updated.', '')
  assert.equal(stage(await workspace(), 'plan').state, 'completed')
  const review = { approvalRequired: true, openComments: 1, approvedRevision: readDocument(root, spec).revision }
  store.setWorkflowReview(id, spec, review)
  await assert.rejects(prepareTurn(store, id, scope, '$speckit-tasks'), /outstanding review comments/)
  store.setWorkflowReview(id, spec, { ...review, openComments: 0 })
  await write('specs/search/checklists/readiness.md', '- [ ] Confirm acceptance criteria')
  // With fresh planning inputs the native implementation command asks about unchecked checklists.
  fw = await workspace()
  const taskStage = stage(fw, 'tasks')
  store.transaction(() => changeWorkflow(store, id, fw, fw.features[0], {
    operation: 'keepTasks', expected: fw.defaultWorkflow, token: taskStage.keepTasksToken,
  }))
  assert.match((await prepareTurn(store, id, scope, '$speckit-implement')).context, /ask whether to proceed/)
  await write('specs/search/checklists/readiness.md', '- [x] Confirm acceptance criteria')
  fw = await workspace()
  assert.match(stage(fw, 'implement').reason, /unfinished task/)
  const feature = fw.features[0]
  const expected = feature.guidance.workflow
  store.transaction(() => changeWorkflow(store, id, fw, feature, { expected, operation: 'skip', stage: 'clarify' }))
  assert.equal(stage(await workspace(), 'clarify').state, 'skipped')
  assert.throws(() => changeWorkflow(store, id, fw, feature, { expected, operation: 'skip', stage: 'plan' }), /optional feature stage/)
  const target = fw.workflows.find(w => w.id !== expected).id
  const proposed = { expected, target, operation: 'preview' }
  const preview = changeWorkflow(store, id, fw, feature, proposed)
  await write(spec, '# Search\nReturn matches by date.')
  assert.throws(() => changeWorkflow(store, id, fw, feature, { ...proposed, operation: 'apply', token: preview.token }), /Preview the transition again/)
  await assert.rejects(prepareTurn(store, id, scope, '$speckit-plan'), /Approval required for the current revision/)
  store.setWorkflowReview(id, spec, { ...review, openComments: 0, approvedRevision: readDocument(root, spec).revision })
  store.db.close()
  store = new WorkspaceStore(state)
  fw = await workspace()
  assert.equal(stage(fw, 'plan').stale, true)
  assert.equal(stage(fw, 'tasks').state, 'blocked')
  assert.equal(stage(fw, 'tasks').stale, true)
  assert.equal(store.history(chat)[0].workflow, expected)
  const defaultPreview = changeWorkflow(store, id, fw, undefined, proposed)
  changeWorkflow(store, id, fw, undefined, { ...proposed, operation: 'apply', token: defaultPreview.token })
  await write('specs/second/spec.md', '# Second')
  fw = await workspace()
  assert.equal(fw.features.find(f => f.key === scope).guidance.workflow, expected)
  assert.equal(fw.features.find(f => f.key.endsWith('/second')).guidance.workflow, target)
  if (lean) await write('.specify/presets/.registry', '{"presets":{"lean":{"enabled":true,"version":"2.0"}}}')
  else await write('.specify/integration.json', '{"version":"2.0"}')
  fw = await workspace()
  const nextVersion = fw.workflows.find(w => w.label === fw.name + ' · 2.0')
  assert.ok(nextVersion)
  const first = fw.features.find(f => f.key === scope)
  assert.equal(first.guidance.workflow, expected)
  const upgrade = { expected, target: nextVersion.id, operation: 'preview' }
  const versionPreview = changeWorkflow(store, id, fw, first, upgrade)
  changeWorkflow(store, id, fw, first, { ...upgrade, operation: 'apply', token: versionPreview.token })
  fw = await workspace()
  assert.equal(fw.features.find(f => f.key === scope).guidance.workflow, nextVersion.id)
  assert.equal(fw.features.find(f => f.key.endsWith('/second')).guidance.workflow, target)
  assert.equal(store.history(chat)[0].workflow, expected)
})

test('portable required and recommended skill references round-trip and gate only the affected stage', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'workflow-skills-'))
  const store = new WorkspaceStore(path.join(root,'state.sqlite'))
  t.after(async () => { store.db.close(); await fs.rm(root,{recursive:true,force:true}) })
  for (const folder of ['.specify/memory','specs/notes']) await fs.mkdir(path.join(root,folder),{recursive:true})
  await fs.writeFile(path.join(root,'.specify/memory/constitution.md'),'# Ratified')
  await fs.writeFile(path.join(root,'specs/notes/spec.md'),'# Notes')
  const project = store.register(root,'Notes','Claude Code').id
  const workspace = async () => (await projectWorkspace(store,project)).frameworks[0]
  let fw = await workspace()
  const op = data => store.transaction(() => changeWorkflow(store,project,fw,fw.features[0],data))
  const old = op({operation:'export',workflow:fw.defaultWorkflow})
  const reference = {packageId:'from-another-library',source:'portable-source',name:'review-notes',level:'required'}
  const base = {...old.stages[0],kind:'prompt',instruction:'Check notes',scope:'feature',needs:[],inputs:[],outputs:[],next:[],
    command:'',completion:'submission',validation:'none',readOnly:true,enabled:true,optional:false}
  const definition = {name:'Notes',framework:fw.name,stages:[
    {...base,id:'required',skills:[reference],skillInstructions:'Check headings.'},
    {...base,id:'advisory',skills:[{...reference,level:'recommended'}]},
    {...base,id:'legacy'},
  ]}
  assert.deepEqual(op({operation:'import',definition}),definition)
  const v = op({operation:'publish',definition})
  assert.deepEqual(op({operation:'export',workflow:v.id}),definition)
  fw = await workspace()
  const selection = {scope:fw.features[0].key,target:v.id,expected:fw.features[0].guidance.workflow}
  const plan = op({operation:'preview',...selection})
  assert.equal(plan.rows.find(r => r.id === 'required').after,'blocked')
  op({operation:'apply',...selection,token:plan.token})
  fw = await workspace()
  const [required,recommended,legacy] = fw.features[0].guidance.stages
  assert.match(required.reason,/required skill review-notes/)
  assert.equal(required.prompt,undefined)
  assert.ok(recommended.prompt)
  assert.match(recommended.skillIssues[0],/recommended/)
  assert.ok(legacy.prompt)
  assert.equal(store.db.prepare('SELECT count(*) AS n FROM turns').get().n,0)
})
