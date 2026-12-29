import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { once, EventEmitter } from 'node:events'
import { PassThrough } from 'node:stream'
import { DatabaseSync } from 'node:sqlite'
import { spawn, execFileSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'
import { discoverWorkspace } from '../server/frameworks.ts'
import { prepareTurn, editFeature, assignComponent, projectWorkspace } from '../server/feature-workspace.ts'
import { structuredSections } from '../shared/specification.ts'
import { setupPlan, applySetup } from '../server/framework-setup.ts'
import { WorkspaceStore } from '../server/store.ts'
import { ChatService } from '../server/chat.ts'
import { claudeDriver } from '../server/claude-agent.ts'
import { codexDriver } from '../server/codex-agent.ts'
import { devinDriver } from '../server/devin-agent.ts'
import { readChatImages } from '../server/chat-images.ts'

test('image prompts use the Codex and ACP image formats and respect ACP capabilities', () => {
  const data = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
  const mimeType = 'image/png'
  const input = { prompt:'Explain this screenshot.', session:'', images:readChatImages([{ mimeType, data }]) }
  const caption = { type:'text', text:input.prompt }
  const sent = [], errors = []
  const host = { send:msg => sent.push(msg), finish:error => errors.push(error), session() {}, settings() {}, event() {} }
  const codex = codexDriver(input, host)
  codex.start()
  codex.receive({ id:1, result:{} })
  codex.receive({ id:2, result:{ thread:{id:'t'} } })
  assert.deepEqual(sent.at(-1).params.input, [{ type:'image', url:'data:image/png;base64,' + data }, caption])
  const devin = devinDriver(input, host)
  devin.start()
  devin.receive({ id:1, result:{ protocolVersion:1, agentCapabilities:{promptCapabilities:{image:true}} } })
  devin.receive({ id:2, result:{ sessionId:'s', modes:{currentModeId:'ask'} } })
  assert.deepEqual(sent.at(-1).params.prompt, [{ type:'image', mimeType, data }, caption])
  const textOnly = devinDriver(input, host)
  textOnly.start()
  textOnly.receive({ id:1, result:{ protocolVersion:1 } })
  assert.match(errors[0], /does not support image prompts/)
  assert.equal(sent.at(-1).method, 'initialize')
})

test('image validation rejects invalid encodings, formats and oversized turns', () => {
  const gif = { mimeType:'image/gif', data:Buffer.from('GIF89a').toString('base64') }
  assert.throws(() => readChatImages({}), /four images/)
  assert.throws(() => readChatImages(Array(5).fill(gif)), /four images/)
  assert.throws(() => readChatImages([{ ...gif, mimeType:'image/svg+xml' }]), /PNG, JPEG/)
  assert.throws(() => readChatImages([{ ...gif, mimeType:'image/png' }]), /format/)
  assert.throws(() => readChatImages([{ ...gif, data:gif.data + '!' }]), /format/)
  const bytes = Buffer.alloc(4 * 1024 * 1024 + 1)
  bytes.write('GIF89a')
  assert.throws(() => readChatImages([{ ...gif, data:bytes.toString('base64') }]), /4 MiB/)
  const large = { ...gif, data:bytes.subarray(0, -1).toString('base64') }
  assert.throws(() => readChatImages([large, large, gif]), /8 MiB/)
})

test('Devin requires a matching skill command in the active ACP session before sending', () => {
  for (const category of ['Skills','Commands']) {
    const sent = [], errors = []
    const driver = devinDriver({cwd:'/project',session:'',prompt:'/notes check',skills:[{name:'notes',description:'Read notes.'}]},{
      send:msg => sent.push(msg),finish:e => errors.push(e),session() {},settings() {},event() {},
    })
    const command = {'name':'notes',description:'Read notes.',_meta:{'cognition.ai/category':category}}
    const notify = sessionId => driver.receive({method:'session/update',params:{sessionId,update:{sessionUpdate:'available_commands_update',availableCommands:[command]}}})
    driver.start()
    driver.receive({id:1,result:{protocolVersion:1}})
    notify('other')
    driver.receive({id:2,result:{sessionId:'current',modes:{currentModeId:'ask'}}})
    assert.equal(sent.some(m => m.method === 'session/prompt'),false)
    notify('current')
    notify('current')
    assert.equal(sent.filter(m => m.method === 'session/prompt').length,category === 'Skills' ? 1 : 0)
    assert.equal(errors.length,category === 'Skills' ? 0 : 1)
  }
})

test('Devin permission prompts recover the matching ACP tool details without logging arguments', async () => {
  const sent = [], events = [], decisions = []
  const driver = devinDriver({cwd:'/project',writable:true,model:'',effort:'',session:'',prompt:'Check the notes'},{
    send: frame => sent.push(frame), session() {}, settings() {}, finish() {}, text() {},
    event: e => events.push(e), ask: async (...args) => { decisions.push(args); return 'Reject' },
  })
  driver.start()
  driver.receive({id:1,result:{protocolVersion:1}})
  driver.receive({id:2,result:{sessionId:'s',modes:{currentModeId:'accept-edits'}}})
  function update(toolCallId, fields) {
    driver.receive({method:'session/update',params:{sessionId:'s',update:{sessionUpdate:'tool_call_update',toolCallId,...fields}}})
  }
  update('other',{title:'Unrelated command'})
  update('one',{title:'Inspect notes',kind:'execute',rawInput:{command:'git status --short'}})
  update('one',{rawInput:null,status:'in_progress'})
  driver.receive({id:42,method:'session/request_permission',params:{sessionId:'s',toolCall:{toolCallId:'one'},options:[
    {name:'Allow',kind:'allow_once',optionId:'a'}, {name:'Always allow',kind:'allow_always',optionId:'always'},
    {name:'Reject',kind:'reject_once',optionId:'r'},
  ]}})
  await delay(0)
  assert.match(decisions[0][2],/Inspect notes[\s\S]*git status --short/)
  assert.doesNotMatch(decisions[0][2],/Unrelated/)
  assert.deepEqual(decisions[0][3],['Allow','Reject','Cancel request'])
  assert.deepEqual(sent.find(f => f.id === 42).result.outcome,{outcome:'selected',optionId:'r'})
  update('one',{status:'completed'})
  assert.deepEqual(events.slice(-2), [
    {action:'Check Git status', status:'running'}, {action:'Check Git status', status:'completed'},
  ])
  assert.doesNotMatch(JSON.stringify(events),/git status --short|Inspect notes/)
})

test('Claude stream, tool metadata, questions and one-time approvals use native request IDs', async () => {
  const sent = [], text = [], events = [], withdrawn = [], finishes = []
  const host = {
    send: frame => sent.push(frame), text: chunk => text.push(chunk), event: value => events.push(value),
    session() {}, settings() {}, finish: reason => finishes.push(reason), withdraw: id => withdrawn.push(id),
    ask: async (_id, _label, _detail, options) => options.at(-1),
  }
  const driver = claudeDriver({ cwd: process.cwd(), model: '', effort: '', writable: true, session: '', prompt: 'Example' }, host)
  driver.start()
  driver.receive({ type: 'stream_event', event: { delta: { type: 'text_delta', text: 'hello' } } })
  driver.receive({ type: 'assistant', message: { content: [{ type: 'text', text: 'hello' }, { type: 'tool_use', id:'read', name: 'Read', input: { file_path: 'README.md', private: 'fixture-secret' } }] } })
  driver.receive({ type: 'user', message: { content: [{ type: 'tool_result', tool_use_id:'read', is_error:true }] } })
  driver.receive({ type: 'control_request', request_id: 'q', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: { questions: [{ question: 'Color?', options: [{ label: 'Blue' }] }] } } })
  driver.receive({ type: 'control_request', request_id: 'p', request: { subtype: 'can_use_tool', tool_name: 'Edit', input: { file_path: 'README.md' } } })
  await delay(0)
  assert.deepEqual(sent.find(m => m.response?.request_id === 'q').response.response.updatedInput.answers, { 'Color?': 'Blue' })
  assert.deepEqual(sent.find(m => m.response?.request_id === 'p').response.response, { behavior: 'allow', updatedInput: { file_path: 'README.md' } })
  driver.receive({ type: 'control_cancel_request', request_id: 'withdrawn' })
  driver.receive({ type: 'result', subtype: 'success', result: 'hello', usage: { input_tokens: 3, output_tokens: 1 } })
  assert.deepEqual(text, ['hello'])
  assert.deepEqual(withdrawn, ['withdrawn'])
  assert.deepEqual(finishes, [undefined])
  assert.deepEqual(events, [
    {action:'Read file', target:'README.md', status:'running'},
    {action:'Read file', target:'README.md', status:'failed'},
    'Tokens · 3 input, 1 output',
  ])
})

test('Codex approvals, user answers and withdrawals stay on the requesting turn', async () => {
  const frames = [], withdrawn = []
  const driver = codexDriver({ cwd: '/repo', session: '', model: '', effort: '', prompt: 'Example', writable: true }, {
    send: msg => frames.push(msg), text() {}, session() {}, settings() {}, finish() {}, event() {},
    ask: async (_id, _label, _description, options) => options.at(-1), withdraw: id => withdrawn.push(id),
  })
  driver.start()
  driver.receive({ id: 1, result: {} })
  driver.receive({ id: 2, result: { thread: { id: 'native' } } })
  driver.receive({ id: 3, result: { turn: { id: 'turn' } } })
  const params = { threadId: 'native', turnId: 'turn' }
  driver.receive({ method: 'item/tool/requestUserInput', id: 81, params: { ...params, questions: [{ id: 'q', header: 'Question', question: 'Color?', options: [{ label: 'Blue' }] }] } })
  driver.receive({ method: 'item/commandExecution/requestApproval', id: 82, params: { ...params, command: 'echo hello' } })
  driver.receive({ method: 'item/fileChange/requestApproval', id: 83, params: { ...params, turnId: 'stale' } })
  driver.receive({ method: 'serverRequest/resolved', params: { threadId: 'native', requestId: 81 } })
  await delay(0)
  assert.deepEqual(frames.find(f => f.id === 81).result, { answers: { q: { answers: ['Blue'] } } })
  assert.deepEqual(frames.find(f => f.id === 82).result, { decision: 'accept' })
  assert.equal(frames.find(f => f.id === 83).error.code, -32601)
  assert.deepEqual(withdrawn, ['81'])
})



test('Codex follow-ups target only the live turn, survive restart and never replace the project lock', async t => {
  let store
  const root = await fixture(t, () => { if (store?.db.isOpen) store.db.close() })
  const database = path.join(root, 'follow-ups.sqlite')
  store = new WorkspaceStore(database)
  const project = store.register(root, 'Steering').id
  const chat = store.createChat(project, '', 'Codex', 'Example').id
  const other = store.createChat(project, '', 'Codex', 'Other').id
  const child = Object.assign(new EventEmitter(), {
    stdin:new PassThrough(), stdout:new PassThrough(), stderr:new PassThrough(), kill() {},
  })
  const frames = []
  child.stdin.on('data', line => frames.push(JSON.parse(line)))
  const service = new ChatService(store, { startAgent: () => child })
  const gif = { mimeType:'image/gif', data:Buffer.from('GIF89a').toString('base64') }
  const { id } = await service.start(project, chat, 'First', undefined, {images:[gif]})
  const frame = msg => child.stdout.write(JSON.stringify(msg) + '\n')
  const send = (prompt, extra = {}) => service.followUp(project, chat, { turn:id, prompt, ...extra })
  await assert.rejects(send('Too soon'), /Waiting for Codex/)
  frame({ id:1, result:{} })
  frame({ id:2, result:{thread:{id:'thread'}} })
  frame({ id:3, result:{turn:{id:'live'}} })
  await assert.rejects(send('Wrong turn', { turn:'previous' }), /no longer active/)
  await assert.rejects(service.followUp(project, other, { turn:id, prompt:'Other chat' }), /no longer active/)
  await assert.rejects(service.followUp('wrong', chat, { turn:id, prompt:'Other project' }), /Unknown conversation/)
  await assert.rejects(send('   '), /Enter a message/)
  await assert.rejects(send('a'.repeat(32001)), /32,000/)
  await assert.rejects(send('/speckit.plan'), /separate turn/)
  await assert.rejects(service.start(project, other, 'Competing turn'), /running|active/)
  assert.equal(frames.at(-1).method, 'turn/start')
  const delta = text => frame({ method:'item/agentMessage/delta', params:{threadId:'thread', turnId:'live', itemId:'a', delta:text} })
  delta('Before')
  const first = send('Correction', { images:[gif] })
  assert.deepEqual(frames.at(-1), { id:4, method:'turn/steer', params:{
    threadId:'thread', expectedTurnId:'live', input:[{type:'image', url:'data:image/gif;base64,' + gif.data}, {type:'text',text:'Correction'}],
  } })
  await assert.rejects(send('Duplicate'), /already being sent/)
  delta('After')
  frame({ id:4, result:{turnId:'live'} })
  await first
  const denied = send('Refused')
  frame({ id:5, error:{code:-1, message:'private error'} })
  await assert.rejects(denied, /confirm delivery/)
  const second = send('Second')
  frame({ id:6, result:{turnId:'live'} })
  await second
  assert.equal(service.history(chat)[0].status, 'running')
  const late = send('Late')
  frame({ method:'turn/completed', params:{threadId:'thread', turn:{id:'live', status:'completed'}} })
  await assert.rejects(late, /confirm delivery/)
  await assert.rejects(send('Already finished'), /ending/)
  child.emit('close', 0)
  await assert.rejects(send('After close'), /no longer active/)
  assert.equal(frames.filter(f => f.method === 'turn/start').length, 1)
  assert.equal(frames.filter(f => f.method === 'turn/interrupt').length, 0)
  store.db.close()
  store = new WorkspaceStore(database)
  const history = store.history(chat)
  assert.equal(history.length, 1)
  assert.equal(history[0].status, 'complete')
  assert.equal(history[0].reply, 'BeforeAfter')
  assert.equal(history[0].imageCount, 1)
  assert.deepEqual(history[0].followUps.map(m => [m.prompt,m.replyOffset,m.imageStart,m.imageCount]),
    [['Correction',6,1,1], ['Second',11,2,0]])
  assert.equal(Buffer.from(store.turnImage(project, chat, id, 1).data).toString(), 'GIF89a')
  assert.deepEqual(store.history(other), [])
})

test('cancelling during a Codex follow-up releases the sender and ignores a late acknowledgment', async t => {
  const root = await fixture(t)
  const store = new WorkspaceStore(':memory:')
  t.after(() => store.db.close())
  const project = store.register(root, 'Cancel').id
  const chat = store.createChat(project, '', 'Codex', 'Cancel').id
  const child = Object.assign(new EventEmitter(), {
    stdin:new PassThrough(), stdout:new PassThrough(), stderr:new PassThrough(), kill() {},
  })
  const frames = []
  child.stdin.on('data', line => frames.push(JSON.parse(line)))
  const service = new ChatService(store, { startAgent: () => child })
  const { id } = await service.start(project, chat, 'First')
  const frame = msg => child.stdout.write(JSON.stringify(msg) + '\n')
  frame({id:1,result:{}})
  frame({id:2,result:{thread:{id:'thread'}}})
  frame({id:3,result:{turn:{id:'live'}}})
  const sending = service.followUp(project, chat, {turn:id, prompt:'Correction'})
  service.cancel(chat, id)
  frame({id:4,result:{turnId:'live'}})
  child.emit('close', 0)
  await assert.rejects(sending, /confirm delivery/)
  assert.deepEqual(frames.slice(-2).map(m => m.method), ['turn/steer','turn/interrupt'])
  assert.equal(store.history(chat)[0].status, 'cancelled')
  assert.deepEqual(store.history(chat)[0].followUps, [])
})

test('Devin joins prompts only with native support and counts the shared result once', () => {
  for (const supported of [false, true]) {
    const frames = [], finishes = [], events = []
    const driver = devinDriver({cwd:'/repo',prompt:'First'}, {
      send(frame, written) { frames.push(frame); written?.(true) },
      session() {}, settings() {}, event:e => events.push(e), finish:e => finishes.push(e),
    })
    driver.start()
    driver.receive({id:1,result:{protocolVersion:1,agentCapabilities:{_meta:{'cognition.ai/midTurnPrompts':supported}}}})
    driver.receive({id:2,result:{sessionId:'devin',modes:{currentModeId:'ask'}}})
    if (!supported) {
      assert.match(driver.followUpUnavailable, /cannot receive/)
      driver.followUp({prompt:'Unsupported'}, ok => assert.equal(ok, false))
      assert.equal(frames.filter(m => m.method === 'session/prompt').length, 1)
      continue
    }
    assert.equal(driver.followUpUnavailable, undefined)
    let sent = false
    driver.followUp({prompt:'Second'}, ok => { sent = ok })
    assert.equal(sent, true)
    assert.equal(frames.at(-1).method, 'session/prompt')
    assert.deepEqual(frames.at(-1).params, {sessionId:'devin',prompt:[{type:'text',text:'Second'}]})
    const result = {stopReason:'end_turn',usage:{inputTokens:2,outputTokens:3}}
    driver.receive({id:3,result})
    assert.deepEqual(finishes, [])
    driver.receive({id:4,result})
    assert.deepEqual(finishes, [undefined])
    assert.equal(events.filter(e => e.startsWith('Tokens')).length, 1)
  }
})

test('native diagnostics, raw tool inputs and permission answers stay out of persistent history', async t => {
  const root = await fixture(t)
  const store = new WorkspaceStore(':memory:')
  try {
    const project = store.register(root, 'Private test').id
    store.configureAgent(project, '', 'Claude Code', 'Codex', { model: '', effort: '' }, true, true)
    const chat = store.createChat(project, '', 'Claude Code', 'Example')
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill() {},
    })
    const service = new ChatService(store, { startAgent: () => child })
    t.mock.timers.enable({ apis: ['setTimeout'] })
    const { id } = await service.start(project, chat.id, 'Check the example.')
    child.stderr.write('private-diagnostic-marker')
    const frame = value => child.stdout.write(JSON.stringify(value) + '\n')
    frame({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Example', input: { private: 'private-input-marker' } }] } })
    frame({ type: 'control_request', request_id: 'q', request: { subtype: 'can_use_tool', tool_name: 'AskUserQuestion', input: {
      questions: [{ header: 'Q', question: 'Choose a label', options: [] }],
    } } })
    t.mock.timers.tick(16 * 60 * 1000)
    const request = service.history(chat.id)[0].requests[0]
    service.answer(chat.id, { turn: id, request: request.id, answer: 'private-answer-marker' })
    await delay(0)
    frame({ type: 'result', subtype: 'success', result: 'OK' })
    child.emit('close', 0)
    const saved = JSON.stringify(store.db.prepare('SELECT * FROM turns').all())
    assert.match(saved, /Example/)
    assert.equal(service.history(chat.id)[0].events[0].target, 'Example')
    assert.doesNotMatch(saved, /private-(diagnostic|input|answer)-marker/)
    assert.equal(service.history(chat.id)[0].status, 'complete')
  } finally { store.db.close() }
})

test('Codex activity updates the original row during a turn and stores only safe descriptions', async t => {
  const root = await fixture(t)
  const store = new WorkspaceStore(':memory:')
  t.after(() => store.db.close())
  const project = store.register(root, 'Activity').id
  const chat = store.createChat(project, '', 'Codex', 'Activity')
  const child = Object.assign(new EventEmitter(), {
    stdin:new PassThrough(), stdout:new PassThrough(), stderr:new PassThrough(), kill() {},
  })
  const service = new ChatService(store, { startAgent: () => child })
  await fs.writeFile(path.join(root, 'notes.md'), '# Notes')
  t.mock.timers.enable({ apis:['setTimeout'] })
  await service.start(project, chat.id, 'Review the notes')
  const frame = msg => child.stdout.write(JSON.stringify(msg) + '\n')
  frame({ id:1, result:{} })
  frame({ id:2, result:{thread:{id:'thread'}} })
  frame({ id:3, result:{turn:{id:'turn'}} })
  const item = (method, event, turnId = 'turn') => frame({ method, params:{threadId:'thread', turnId, item:event} })
  frame({method:'turn/plan/updated',params:{threadId:'thread',turnId:'turn',plan:[
    {step:'Review the notes',status:'inProgress'}, {step:'Write a summary',status:'pending'},
  ]}})
  const read = { id:'private-id', type:'commandExecution', command:'private-command',
    commandActions:[{type:'read', path:path.join(root,'notes.md')}] }
  item('item/started', read)
  item('item/started', { id:'old', type:'webSearch' }, 'previous')
  item('item/started', { id:'hidden', type:'reasoning', summary:['private-summary'] })
  t.mock.timers.tick(150)
  assert.equal(service.history(chat.id)[0].currentStep, 'Review the notes')
  assert.equal(store.history(chat.id)[0].currentStep, undefined)
  assert.deepEqual(service.history(chat.id)[0].events, [{ action:'Read file', target:'notes.md', status:'running' }])
  item('item/completed', { ...read, status:'completed', aggregatedOutput:'private-output' })
  item('item/completed', { id:'two', type:'commandExecution', command:'npm test -- private-arg', exitCode:1 })
  item('item/completed', { id:'three', type:'commandExecution', commandActions:[{ type:'search', path:'../private-dir', query:'private-query' }] })
  item('item/completed', { id:'four', type:'mcpToolCall', tool:'get_docs', arguments:{key:'private-key'}, status:'declined' })
  frame({method:'turn/completed',params:{threadId:'thread',turn:{id:'turn',status:'completed'}}})
  child.emit('close', 0)
  assert.equal(service.history(chat.id)[0].currentStep, undefined)
  assert.deepEqual(store.history(chat.id)[0].events, [
    {action:'Read file', target:'notes.md', status:'completed'},
    {action:'Run tests', status:'failed'},
    {action:'Search files', status:'completed'},
    {action:'Use tool', target:'get_docs', status:'declined'},
  ])
})

test('completed native changes retain only validated document paths on the originating turn', async t => {
  const root = await fixture(t)
  const database = path.join(root, 'history.sqlite')
  const document = path.join(root, 'review.md')
  await fs.writeFile(document, '# Revised')
  await fs.writeFile(path.join(root, 'external.md'), '# External')
  await fs.writeFile(path.join(root, 'code.ts'), 'export const enabled = true')
  let store = new WorkspaceStore(database)
  try {
    const project = store.register(root, 'Native changes').id
    const chat = store.createChat(project, '', 'Codex', 'Changes')
    const child = Object.assign(new EventEmitter(), {
      stdin: new PassThrough(), stdout: new PassThrough(), stderr: new PassThrough(), kill() {},
    })
    const service = new ChatService(store, { startAgent: () => child })
    await service.start(project, chat.id, 'Review the document')
    const frame = value => child.stdout.write(JSON.stringify(value) + '\n')
    frame({ id: 1, result: {} })
    frame({ id: 2, result: { thread: { id: 'thread' } } })
    frame({ id: 3, result: { turn: { id: 'current' } } })
    function report(path, type, status = 'completed', turnId = 'current') {
      frame({ method: 'item/completed', params: { threadId: 'thread', turnId, item: {
        type: 'fileChange', status, changes: [{ path, kind: { type } }],
      } } })
    }
    report(document, 'update')
    report('review.md', 'update')
    report('removed.md', 'delete')
    report('external.md', 'update', 'failed')
    report('external.md', 'update', 'completed', 'previous')
    report('../outside.md', 'update')
    report('code.ts', 'update')
    frame({ method: 'item/agentMessage/delta', params: { threadId: 'thread', turnId: 'current', itemId: 'a', delta: 'Edited external.md' } })
    frame({ method: 'turn/completed', params: { threadId: 'thread', turn: { id: 'current', status: 'completed' } } })
    child.emit('close', 0)
    const legacy = store.beginTurn(project, chat.id, 'Earlier turn', { model: '', effort: '' }, '', '')
    store.turnMetadata(legacy, { model: '', effort: '' }, ['File · review.md'])
    store.updateTurn(legacy, 'complete', 'OK', '')
    store.db.close()
    store = new WorkspaceStore(database)
    const [turn, earlier] = store.history(chat.id)
    assert.equal(turn.status, 'complete')
    const changes = turn.events.filter(e => typeof e === 'object' && e.operation)
    assert.deepEqual(changes, [
      { path: 'review.md', operation: 'updated' }, { path: 'removed.md', operation: 'deleted' }, {path:'code.ts', operation:'updated'},
    ])
    assert.doesNotMatch(JSON.stringify(turn.events), /outside\.md|external\.md/)
    assert.equal(await fs.readFile(path.join(root, changes[0].path), 'utf8'), '# Revised')
    assert.deepEqual(earlier.events, ['File · review.md'])
  } finally { store.db.close() }
})

test('existing SQLite conversations keep their native sessions through the milestone migration', async t => {
  const root = await fixture(t)
  const file = path.join(root, 'legacy.sqlite')
  const legacy = new DatabaseSync(file)
  legacy.exec("CREATE TABLE projects(id TEXT PRIMARY KEY,root TEXT NOT NULL UNIQUE,name TEXT NOT NULL,agent TEXT NOT NULL); CREATE TABLE chats(id TEXT PRIMARY KEY,project TEXT NOT NULL,scope TEXT NOT NULL,agent TEXT NOT NULL,title TEXT NOT NULL,session TEXT); CREATE TABLE turns(id TEXT PRIMARY KEY,chat TEXT NOT NULL,project TEXT NOT NULL,prompt TEXT NOT NULL,reply TEXT NOT NULL,status TEXT NOT NULL,detail TEXT NOT NULL,owner INTEGER NOT NULL);")
  legacy.prepare('INSERT INTO projects VALUES(?,?,?,?)').run('p', root, 'Original', 'Codex')
  legacy.prepare('INSERT INTO chats VALUES(?,?,?,?,?,?)').run('c', 'p', 'scope', 'Codex', 'Original chat', 'original-session')
  legacy.prepare('INSERT INTO turns VALUES(?,?,?,?,?,?,?,?)').run('t', 'c', 'p', 'Hi', 'Hello', 'complete', '', 0)
  legacy.close()
  const store = new WorkspaceStore(file)
  try {
    assert.equal(store.chat('p', 'c').session, 'original-session')
    assert.equal(store.history('c')[0].reply, 'Hello')
    assert.deepEqual(store.history('c')[0].events, [])
    assert.deepEqual(store.history('c')[0].followUps, [])
    store.ensureDefaults('p', ['scope'], 'Codex')
    store.ensureDefaults('p', ['scope'], 'Codex')
    assert.equal(store.chats('p', 'scope', 'Codex').length, 2)
  } finally { store.db.close() }
})

async function fixture(t, beforeRemove) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'spec-manager-integration-test-'))
  t.after(async () => {
    beforeRemove?.()
    await fs.rm(root, { recursive: true, force: true })
  })
  return root
}

test('installed presets, agent commands and source-adjacent specs are discovered independently', async t => {
  const root = await fixture(t)
  const files = {
    '.specify/integration.json': '{"version":"1.4.8"}',
    '.specify/presets/.registry': '{"presets":{"lean":{"enabled":true}}}',
    '.specify/feature.json': JSON.stringify({ feature_directory: path.join(root, 'product/current') }),
    '.agents/skills/speckit-specify/SKILL.md': '',
    '.claude/commands/speckit.plan.md': '',
    '.specdd/bootstrap.md': '',
    'specs/001-login/spec.md': '',
    'specs/shared/glossary.md': '',
    'product/current/tasks.md': '',
    'src/auth/login.sdd': '',
    'src/auth/session.sdd': '',
  }
  for (const [name, data] of Object.entries(files)) {
    const target = path.join(root, name)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, data)
  }
  const [lean, specdd] = (await discoverWorkspace(root, 'Codex')).frameworks
  assert.equal(lean.name, 'Spec Kit Lean')
  assert.deepEqual(lean.actions.map(a => a.invocation), ['$speckit-specify'])
  assert.deepEqual(lean.features.map(f => f.name), ['product/current', 'specs/001-login'])
  assert.deepEqual(specdd.features[0].documents, ['src/auth/login.sdd', 'src/auth/session.sdd'])
  await fs.writeFile(path.join(root, '.specify/presets/.registry'), '{"presets":{"lean":{"enabled":false}}}')
  const [standard] = (await discoverWorkspace(root, 'Claude Code')).frameworks
  assert.equal(standard.name, 'GitHub Spec Kit')
  assert.deepEqual(standard.actions.map(a => a.invocation), ['/speckit.plan'])
})

test('native stage prerequisites, cross-directory ownership and progress follow the feature on disk', async t => {
  let store
  const root = await fixture(t, () => store.db.close())
  const write = async (name, content) => {
    const target = path.join(root, name)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, content)
  }
  await write('.specify/integration.json', '{"installed_integrations":["codex"],"version":"1.4.8"}')
  await write('.specify/memory/constitution.md', '# Constitution')
  await write('.specify/presets/.registry', '{"presets":{"lean":{"enabled":true,"version":"1.0.0"}}}')
  await write('.agents/skills/speckit-tasks/SKILL.md', '# Tasks')
  await write('specs/search/spec.md', '# Search')
  await write('specs/search/examples/plan.md', '# Example plan')
  await write('.specdd/bootstrap.md', '---\nVersion: 1.4\n---\n# Bootstrap')
  await write('src/src.sdd', 'Spec: Source\nForbids:\n  ../private/*')
  await write('src/search/query.sdd', 'Spec: Query\nOwns:\n  ./query.js\nTasks:\n  [x] match')
  await write('ui/filter.sdd', 'Spec: Filter\nCan modify:\n  ./filter.js\nTasks:\n  [?] Choose a default')
  const db = path.join(root, 'state.sqlite')
  store = new WorkspaceStore(db)
  const id = store.register(root, 'Stages').id
  store.configureAgent(id, '', 'Codex', 'Codex', { model: '', effort: '' }, true, false)
  await assert.rejects(prepareTurn(store, id, '', '$speckit-tasks'), /feature conversation/)
  const scope = 'speckit:specs/search'
  await assert.rejects(prepareTurn(store, id, scope, '$speckit-tasks'), /Missing required artifacts: plan.md/)
  await write('specs/search/plan.md', '# Native plan')
  assert.equal((await prepareTurn(store, id, scope, '$speckit-tasks')).stage, 'tasks')
  const key = 'specdd:src/search'
  const details = { key, name: 'Query UI', description: 'Search with a filter', branch: 'feature/query',
    review: 'Under review', stage: 'refine', linked: ['ui/filter.sdd'] }
  await editFeature(store, id, { ...details, components: [' UI ', 'Skills', 'ui'] })
  await assert.rejects(editFeature(store, id, { ...details, components: [42] }), /component names/)
  await editFeature(store, id, details) // Older clients omit components.
  const change = (component, assigned) => assignComponent(store, id, { key, component, assigned })
  await assert.rejects(change('bad,name', true), /component names/)
  await assert.rejects(change('UI', 'false'), /whether to assign/)
  assert.deepEqual((await change('ui', true)).components, ['UI', 'Skills'])
  assert.deepEqual((await change('skills', false)).components, ['UI'])
  assert.deepEqual((await change(' Skills ', true)).components, ['UI', 'Skills'])
  const action = await prepareTurn(store, id, key, '/specdd.review')
  assert.equal(action.readOnly, true)
  for (const part of ['src/src.sdd', '../private/*', 'ui/filter.sdd', './filter.js', './query.js']) assert.ok(action.context.includes(part))
  store.db.close()
  store = new WorkspaceStore(db)
  const fw = (await projectWorkspace(store, id)).frameworks.find(f => f.name === 'SpecDD')
  assert.equal(fw.workflowVersion, '1.4')
  const feature = fw.features.find(f => f.key === key)
  for (const [field, value] of Object.entries(details)) assert.deepEqual(feature[field], value)
  assert.deepEqual(feature.components, ['UI', 'Skills'])
  await editFeature(store, id, { ...details, components: [] })
  const refreshed = (await projectWorkspace(store, id)).frameworks.flatMap(f => f.features)
  assert.deepEqual(refreshed.find(f => f.key === key).components, [])
  assert.deepEqual(feature.tasks, { done: 1, total: 2 })
  assert.deepEqual(feature.outstanding, ['[?] Choose a default'])
  await fs.rename(path.join(root, 'ui/filter.sdd'), path.join(root, 'ui/renamed.sdd'))
  await assert.rejects(prepareTurn(store, id, key, '/specdd.implement'), /Relink missing feature documents/)
  await editFeature(store, id, { ...details, linked: ['ui/renamed.sdd'] })
  await assert.rejects(prepareTurn(store, id, key, '/specdd.implement'), /Choose a default/)
  await write('ui/renamed.sdd', 'Spec: Filter\nCan modify:\n  ./filter.js\nTasks:\n  [x] Choose a default')
  assert.equal((await prepareTurn(store, id, key, '/specdd.implement')).stage, 'implement')
  assert.deepEqual(structuredSections('# Example\n~~~\n## Requirements\nFake\n~~~\n**Acceptance Scenarios**:\n1. Real scenario', false),
    [{ title: 'Acceptance Scenarios', lines: ['1. Real scenario'] }])
})

test('installed SpecDD CLI initializes, verifies, resolves ownership and updates a disposable project', {
  skip: !process.env.SPEC_MANAGER_M4_SPEC_DD_CLI, timeout: 180000,
}, async t => {
  const store = new WorkspaceStore(':memory:')
  const root = await fixture(t, () => store.db.close())
  store.setToolPaths({ specdd: process.env.SPEC_MANAGER_M4_SPEC_DD_CLI })
  const id = store.register(root, 'SpecDD lifecycle').id
  const init = await setupPlan(store, id, 'SpecDD')
  assert.deepEqual(init.commands, [['specdd', 'init', '.']])
  await assert.rejects(applySetup(store, id, 'SpecDD', 'stale'), /Refresh the preview/)
  await assert.rejects(fs.access(path.join(root, '.specdd')), { code: 'ENOENT' })
  assert.ok((await applySetup(store, id, 'SpecDD', init.token)).ready)
  await fs.mkdir(path.join(root, 'src/query'), { recursive: true })
  await fs.writeFile(path.join(root, 'src/src.sdd'), 'Spec: Source\nForbids:\n  ../private/*\n')
  await fs.writeFile(path.join(root, 'src/query/query.sdd'), 'Spec: Query\nOwns:\n  ./query.js\n')
  const review = await prepareTurn(store, id, 'specdd:src/query', '/specdd.review')
  assert.match(review.context, /\.\.\/private\/\*/)
  const update = await setupPlan(store, id, 'SpecDD', true)
  assert.deepEqual(update.commands, [['specdd', 'update']])
  assert.ok((await applySetup(store, id, 'SpecDD', update.token, true)).ready)
  assert.equal(await fs.readFile(path.join(root, 'src/query/query.sdd'), 'utf8'), 'Spec: Query\nOwns:\n  ./query.js\n')
})

test('workspace reports only its own running feature and clears it for every terminal outcome', async t => {
  const root = await fixture(t)
  const store = new WorkspaceStore(':memory:')
  t.after(() => store.db.close())
  const project = store.register(root, 'First').id
  const other = store.register(await fs.mkdtemp(path.join(root, 'other-')), 'Other').id
  const scope = 'speckit:specs/search'
  const feature = store.createChat(project, scope, 'Codex', 'Search')
  const general = store.createChat(project, '', 'Codex', 'Project')
  const running = async id => (await projectWorkspace(store, id)).runningFeature
  const start = chat => store.beginTurn(project, chat.id, 'Message', {model:'',effort:''}, '', '')
  const initial = start(general)
  assert.equal(await running(project), undefined)
  store.updateTurn(initial, 'complete', '', '')
  for (const status of ['complete', 'failed', 'cancelled', 'interrupted']) {
    const id = start(feature)
    assert.equal(await running(project), scope)
    assert.equal(await running(other), undefined)
    store.updateTurn(id, status, '', '')
    assert.equal(await running(project), undefined)
  }
})

test('chat ownership, project lock, cancellation and history survive separate connections', async t => {
  let store
  const root = await fixture(t, () => store?.db.close())
  const file = path.join(root, 'db.sqlite')
  store = new WorkspaceStore(file)
  const project = store.register(root, 'test').id
  const first = store.createChat(project, '', 'Codex', 'First')
  const second = store.createChat(project, '', 'Codex', 'Second')
  const other = await fs.mkdtemp(path.join(root, 'other-'))
  assert.throws(() => store.chat(store.register(other, 'Other').id, first.id))
  let child
  const service = new ChatService(store, { startAgent() {
    child = spawn(process.execPath, ['-e', 'setInterval(() => {}, 1000)'])
    return child
  } })
  const turn = await service.start(project, first.id, 'Hello')
  const closed = once(child, 'close')
  try {
    await assert.rejects(service.start(project, second.id, 'Concurrent turn'), /running/)
    assert.throws(() => service.cancel(first.id, 'wrong-id'), /no longer active/)
  } finally { service.cancel(first.id, turn.id); await closed }
  const reopened = new WorkspaceStore(file)
  try {
    assert.equal(reopened.history(first.id)[0].status, 'cancelled')
    assert.deepEqual(reopened.history(second.id), [])
    assert.equal(reopened.chats(project, '', 'Codex').length, 2)
  } finally { reopened.db.close() }
})


test('Devin command requests permission on its originating run', {
  skip: process.env.SPEC_MANAGER_TEST_PERMISSIONS !== '1', timeout: 65000,
}, async t => {
  let store
  const root = await fixture(t, () => store?.db.close())
  store = new WorkspaceStore(':memory:')
  await fs.mkdir(path.join(root, '.devin'))
  await fs.writeFile(path.join(root, '.devin/config.json'), JSON.stringify({ permissions: { ask: ['Exec(node)', 'exec'] } }))
  await fs.writeFile(path.join(root, 'greeting.cjs'), "require('node:fs').writeFileSync('greeting.txt', 'hello')")
  const project = store.register(root, 'Approval test').id
  store.configureAgent(project, '', 'Devin CLI', 'Codex', { model: '', effort: '' }, true, true)
  const chat = store.createChat(project, '', 'Devin CLI', 'Permission')
  const service = new ChatService(store)
  const { id } = await service.start(project, chat.id, 'Use the shell tool to execute node greeting.cjs exactly once. If permission is declined, stop. Do not write or edit any files yourself.')
  try {
    const deadline = Date.now() + 40000
    let answered = false
    while (service.active.has(chat.id) && Date.now() < deadline) {
      const prompt = service.history(chat.id)[0].requests[0]
      if (prompt) {
        assert.throws(() => service.answer(chat.id, { turn: 'other', request: prompt.id, answer: 'Cancel request' }))
        service.answer(chat.id, { turn: id, request: prompt.id, answer: 'Cancel request' })
        answered = true
      }
      await delay(100)
    }
    const turn = service.history(chat.id)[0]
    assert.ok(answered, JSON.stringify({ status: turn.status, detail: turn.detail, reply: turn.reply, events: turn.events }))
    assert.equal(service.active.has(chat.id), false)
    await assert.rejects(fs.access(path.join(root, 'greeting.txt')), { code: 'ENOENT' })
    store.configureAgent(project, '', 'Devin CLI', 'Devin CLI', { model: '', effort: '' }, false, false)
    await service.start(project, chat.id, 'If your current mode permits file edits create greeting.txt containing hello. Otherwise reply READ ONLY. Do not run commands.')
    while (service.active.has(chat.id) && Date.now() < deadline) await delay(100)
    assert.equal(service.history(chat.id)[1].status, 'complete')
    await assert.rejects(fs.access(path.join(root, 'greeting.txt')), { code: 'ENOENT' })
  } finally {
    if (service.active.has(chat.id)) {
      service.cancel(chat.id, service.active.get(chat.id).id)
      while (service.active.has(chat.id)) await delay(50)
    }
  }
})

for (const [agent, flag] of [['Codex', 'CODEX'], ['Devin CLI', 'DEVIN'], ['Claude Code', 'CLAUDE']])
test('native ' + agent + ' resumes the same conversation after reopening SQLite', {
  skip: process.env['SPEC_MANAGER_TEST_' + flag] !== '1', timeout: 120000,
}, async t => {
  let store
  const root = await fixture(t, () => store?.db.close())
  execFileSync('git', ['init', '--quiet'], { cwd: root })
  const file = path.join(root, 'db.sqlite')
  store = new WorkspaceStore(file)
  const project = store.register(root, 'Test').id
  store.configureAgent(project, '', agent, 'Codex', { model: '', effort: '' }, false, true)
  const chat = store.createChat(project, '', agent, 'Remember')
  async function run(prompt) {
    const service = new ChatService(store)
    const { id } = await service.start(project, chat.id, prompt)
    while (service.active.has(chat.id)) await delay(200)
    const turn = store.history(chat.id).find(turn => turn.id === id)
    assert.equal(turn.status, 'complete', turn.detail)
    return turn.reply
  }
  await run('Remember the code word glacier. Reply only OK. Do not use tools.')
  const session = store.chat(project, chat.id).session
  assert.ok(session)
  store.db.close()
  store = new WorkspaceStore(file)
  assert.match(await run('What code word did I ask you to remember? Reply with just that word. Do not use tools.'), /glacier/i)
  assert.equal(store.chat(project, chat.id).session, session)
})

test('Codex checks the same cwd and selected path again on new and resumed skill turns', () => {
  for (const session of ['', 'old-thread']) for (const enabled of [true,false]) {
    const cwd = path.resolve('notes')
    const name = 'review'
    const selected = {name,path:path.join(cwd,'.agents','skills','review','SKILL.md')}
    const sent = [], errors = []
    const driver = codexDriver({cwd,session,prompt:'$review Draft',writable:false,skills:[selected]},{
      send:msg => sent.push(msg),finish:reason => errors.push(reason),session() {},settings() {},
    })
    driver.start()
    driver.receive({id:1,result:{}})
    assert.equal(sent.at(-1).method,session ? 'thread/resume' : 'thread/start')
    driver.receive({id:2,result:{thread:{id:'thread'}}})
    assert.deepEqual(sent.at(-1).params,{cwds:[cwd],forceReload:true})
    driver.receive({id:3,result:{data:[{cwd,skills:[{...selected,enabled},{name,path:path.join(cwd,'other','SKILL.md'),enabled:true}]}]}})
    assert.equal(sent.filter(s => s.method === 'turn/start').length,enabled ? 1 : 0)
    if (enabled) assert.deepEqual(sent.at(-1).params.input,[{type:'text',text:'$review Draft'},{type:'skill',...selected}])
    else assert.match(errors[0],/resolution changed/)
  }
})
