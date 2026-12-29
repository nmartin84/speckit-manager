import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'
import { execFileSync } from 'node:child_process'
import { startServer } from './local-server.mjs'
import { listenHost } from '../server/listen-host.ts'
import { answerPermission } from './native-permission.mjs'
import { chromium } from 'playwright'
import { WorkspaceStore } from '../server/store.ts'
import { projectWorkspace } from '../server/feature-workspace.ts'
import { changeReview, observeDocument, reviewDetails } from '../server/document-review.ts'
import {
  directory,
  listDocuments,
  readDocument,
  saveDocument,
} from '../server/repository.ts'

function projectSwitcher(page) {
  return page.getByRole('button', { name: /^Switch project,/ })
}

async function chooseProject(page, name) {
  await projectSwitcher(page).click()
  await page.getByRole('group', { name: 'Projects', exact: true }).getByRole('button', { name, exact: true }).click()
}

function featureRow(page, scope) {
  return page.locator('button[data-scope=' + JSON.stringify(scope) + ']')
}

async function chooseFeatureChat(page, name) {
  await page.getByRole('combobox', { name: 'Feature conversation' }).click()
  await page.getByRole('option', { name, exact: true }).click()
}

async function openProjectChat(page) {
  await page.getByRole('button', {name:'Project chat', exact:true}).click()
  const picker = page.locator('#project-chat [role=combobox]:enabled')
  await picker.waitFor()
  await page.locator('#project-chat').evaluate(el => Promise.all(el.getAnimations().map(a => a.finished)))
  return picker
}

async function prepareStage(page, name) {
  const stage = page.getByRole('navigation', {name:'Workflow stages'}).getByRole('button', {name: new RegExp('^' + name + ' stage,')})
  if (await stage.getAttribute('aria-expanded') !== 'true') await stage.click()
  await page.locator('.stage-detail').getByRole('button', {name:'Prepare in feature chat'}).click()
  await page.locator('.chat-panel .composer').getByText('Prepared stage', {exact:false}).waitFor()
}

async function fixture(t) {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'spec-manager-test-'))
  t.after(() => fs.rm(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }))
  const project = path.join(tmp, 'Project with spaces')
  await fs.mkdir(project)
  await fs.writeFile(path.join(project, 'spec.md'), '# Original\r\n')
  return { tmp, project }
}

test('host flag enables LAN access and retains host and origin checks', async t => {
  const { tmp, project } = await fixture(t)
  const lan = Object.values(os.networkInterfaces()).flat().find(nic => nic?.family === 'IPv4' && !nic.internal)?.address
  assert.equal(listenHost([]), '127.0.0.1')
  assert.equal(listenHost(['--host=localhost']), 'localhost')
  assert.throws(() => listenHost(['--host=']), /Usage/)
  for (const args of [[], ['--host'], ['--host', lan ?? '127.0.0.1']]) {
    const server = await startServer(path.join(tmp, 'metadata'), 0, undefined, { args })
    try {
      const url = new URL('/api/state', server.url)
      if (lan) url.hostname = lan
      if (!args.length && lan) {
        await assert.rejects(fetch(url))
        url.hostname = '127.0.0.1'
      }
      assert.equal((await fetch(url)).status, 200)
      const forbidden = await new Promise((resolve, reject) => {
        http.get(url, { headers: { Host: 'unrelated.invalid:' + url.port } }, res => {
          res.resume()
          resolve(res.statusCode)
        }).on('error', reject)
      })
      assert.equal(forbidden, 403)
      const register = origin => fetch(new URL('/api/projects', url), {
        method: 'POST', headers: { Origin: origin, 'Content-Type': 'application/json' }, body: JSON.stringify({ root: project }),
      })
      assert.equal((await register('http://unrelated.invalid')).status, 403)
      assert.equal((await register(url.origin)).status, 200)
    } finally { await server.stop() }
  }
})

test('metadata defaults to the home profile across launches and honors directory overrides', async t => {
  const { tmp, project } = await fixture(t)
  const profile = path.join(tmp, 'Home profile')
  await fs.mkdir(profile)
  const defaultDir = path.join(profile, '.spec-manager')
  const env = { HOME: profile, USERPROFILE: profile, SPEC_MANAGER_CONFIG: '' }
  let projectId
  for (const [cwd, configDir, data, expectedDir] of [
    [tmp, undefined, undefined, defaultDir],
    [project, undefined, undefined, defaultDir],
    [project, 'configured', undefined, path.join(project, 'configured')],
    [project, 'configured', 'override', path.join(project, 'override')],
  ]) {
    if (configDir) await fs.writeFile(path.join(cwd, 'spec-manager.local.json'), JSON.stringify({ dataDir: configDir }))
    const server = await startServer(data, 0, undefined, { cwd, env })
    try {
      const state = await (await fetch(new URL('/api/state', server.url))).json()
      assert.equal(state.dataDir, expectedDir)
      assert.ok((await fs.stat(path.join(expectedDir, 'workspace.sqlite'))).isFile())
      await assert.rejects(fs.stat(path.join(cwd, '.spec-manager')), { code: 'ENOENT' })
      if (!projectId) {
        const response = await fetch(new URL('/api/projects', server.url), {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ root: project }),
        })
        assert.equal(response.status, 200)
        projectId = (await response.json()).id
        assert.ok(projectId)
      } else {
        assert.deepEqual(state.projects.map(p => p.id), expectedDir === defaultDir ? [projectId] : [])
      }
    } finally { await server.stop() }
  }
})

test('repository writes require a current revision and a contained regular document', async (t) => {
  const { tmp, project } = await fixture(t)
  const root = directory(project)
  const outside = path.join(tmp, 'other')
  await fs.mkdir(outside)
  await fs.writeFile(path.join(outside, 'spec.md'), 'Outside')
  await fs.symlink(
    outside,
    path.join(root, 'linked'),
    process.platform === 'win32' ? 'junction' : 'dir',
  )
  assert.deepEqual(await listDocuments(root), ['spec.md'])
  for (const name of [
    '../other/spec.md',
    'linked/spec.md',
    outside + '/spec.md',
  ]) {
    assert.throws(() => readDocument(root, name))
    assert.throws(() => saveDocument(root, name, 'edit', null))
    assert.throws(() => saveDocument(root, name, 'edit', 'wrong'))
  }
  assert.equal(
    await fs.readFile(path.join(outside, 'spec.md'), 'utf8'),
    'Outside',
  )
  const initial = readDocument(root, 'spec.md')
  await fs.writeFile(path.join(root, 'spec.md'), 'changed')
  assert.throws(
    () => saveDocument(root, 'spec.md', 'stale', initial.revision),
    /changed on disk/,
  )
  assert.equal(readDocument(root, 'spec.md').content, 'changed')
  saveDocument(root, 'new.sdd', 'new', null)
  assert.throws(() => saveDocument(root, 'new.sdd', 'duplicate', null))
})


test('formal document review bundles anchored feedback, compares revisions and invalidates approval on disk edits', { timeout: 90000 }, async t => {
  const { tmp, project } = await fixture(t)
  const folder = 'specs/search', file = folder + '/spec.md', scope = 'speckit:' + folder
  const sibling = 'speckit:specs/sort'
  const original = '# Search\r\nReturn **matches**.\r\n\r\n## Results\r\nReturn **matches**.\r\n\r\n## Ordering\r\nSort by title.\r\n'
  await fs.mkdir(path.join(project, folder), { recursive: true })
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Ratified')
  await fs.writeFile(path.join(project,file), '# Search draft\r\n')
  await fs.mkdir(path.join(project,'specs/sort'))
  await fs.writeFile(path.join(project,'specs/sort/spec.md'), '# Sort requirements')
  const git = (...args) => execFileSync('git', args, {cwd:project, windowsHide:true, encoding:'utf8'})
  git('init','-q')
  git('config','core.autocrlf','false')
  git('add','--',file)
  git('-c','user.name=Reviewer','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-qm','Search draft')
  await fs.mkdir(path.join(project,'.claude/commands'), { recursive: true })
  await fs.writeFile(path.join(project,'.claude/commands/speckit.plan.md'), 'Generate a plan.')
  await fs.writeFile(path.join(project,'.claude/commands/speckit.clarify.md'), 'Clarify requirements.')
  const win = process.platform === 'win32'
  const executable = path.join(tmp, win ? 'claude.cmd' : 'claude')
  const script = win ? path.join(tmp,'node_modules/@anthropic-ai/claude-code/cli.js') : executable
  await fs.mkdir(path.dirname(script), { recursive: true })
  if (win) await fs.writeFile(executable,'')
  await fs.writeFile(script, `#!/usr/bin/env node
const fs = require('node:fs')
if (!process.argv.includes('-p')) process.exit(0)
require('node:readline').createInterface({input: process.stdin}).once('line', line => {
  const request = JSON.parse(line).message.content
  fs.appendFileSync('received.jsonl', JSON.stringify({request, args: process.argv.slice(2)}) + '\\n')
  if (request.includes('Expand the search draft.')) {
    const file = 'specs/search/spec.md'
    fs.writeFileSync(file, ${JSON.stringify(original)})
    console.log(JSON.stringify({type:'assistant',message:{content:[{type:'tool_use',name:'Edit',id:'spec',input:{file_path:file}}]}}))
    console.log(JSON.stringify({type:'user',message:{content:[{type:'tool_result',tool_use_id:'spec',content:'OK'}]}}))
    console.log(JSON.stringify({type:'result',subtype:'success',result:'Search draft expanded.'}))
    return
  }
  const timer = setInterval(() => {
    if (!fs.existsSync('release-feedback')) return
    clearInterval(timer)
    fs.appendFileSync('specs/search/spec.md', 'Use the record ID for ties.\\r\\n')
    console.log(JSON.stringify({type:'stream_event',event:{delta:{type:'text_delta',text:'Added the tie breaker.'}}}))
    console.log(JSON.stringify({type:'result',subtype:'success'}))
  }, 25)
})
`, { mode: 0o755 })
  const metadata = path.join(tmp,'metadata')
  await fs.mkdir(metadata)
  const database = path.join(metadata,'workspace.sqlite')
  const store = new WorkspaceStore(database)
  const other = path.join(tmp,'Inbox')
  await fs.mkdir(other)
  store.register(other,'Inbox','Claude Code')
  const id = store.register(project,'Search workspace','Claude Code').id
  store.setToolPaths({claude: executable})
  store.configureAgent(id,'','Claude Code','Claude Code',{model:'',effort:''},true,false)
  store.configureAgent(id,scope,'Claude Code','Claude Code',{model:'sonnet',effort:'high'},true,false)
  const chat = store.createChat(id,scope,'Claude Code','Search discussion')
  const siblingChat = store.createChat(id,sibling,'Claude Code','Sort discussion')
  store.editChat(id,chat.id,{title:chat.title,stage:'refine',archived:false})
  store.db.close()
  let server = await startServer(metadata)
  const base = server.url.origin + '/api/projects/' + id
  const reviewUrl = base + '/review?path=' + encodeURIComponent(file)
  const review = async () => (await fetch(reviewUrl)).json()
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage({viewport:{width:390,height:844}})
    page.setDefaultTimeout(10000)
    await page.goto(server.url.href)
    const button = name => page.getByRole('button',{name,exact:true})
    const history = async () => (await fetch(base+'/chats/'+chat.id)).json()
    const framework = async () => (await (await fetch(base+'/workspace')).json()).frameworks[0]
    const installed = await framework()
    const target = installed.workflows.find(w => w.id !== installed.defaultWorkflow).id
    const assignSibling = (operation, token) => fetch(base+'/workflows', {method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({operation, token, scope:sibling, framework:installed.name, expected:installed.defaultWorkflow, target})})
    const previewPin = await assignSibling('preview')
    assert.equal(previewPin.status,200)
    assert.equal((await assignSibling('apply',(await previewPin.json()).token)).status,200)
    const pins = async () => (await framework()).features.map(f => [f.key, f.guidance.workflow]).sort()
    const initialPins = await pins()
    assert.deepEqual(initialPins,[[scope,installed.defaultWorkflow],[sibling,target]])
    async function checkSearchState(status, turnStates) {
      assert.equal(await page.locator('[data-scope][aria-current=true]').getAttribute('data-scope'),scope)
      assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'),chat.id)
      const head = await review()
      assert.equal(head.revision,readDocument(project,file).revision)
      assert.equal(head.status,status)
      assert.deepEqual((await history()).map(t => t.status),turnStates)
      assert.deepEqual(await pins(),initialPins)
    }
    await page.locator('.inline-feature h1').getByText('Inbox').waitFor()
    await button('Menu').click()
    await chooseProject(page, 'Search workspace')
    await button('Menu').click()
    await featureRow(page, scope).click()
    await chooseFeatureChat(page, chat.title)
    await button('Commands').click()
    await button('/speckit.clarify').click()
    const draft = page.getByLabel('Message',{exact:true})
    assert.match(await draft.inputValue(), /^\/speckit\.clarify/)
    await draft.fill((await draft.inputValue()) + ' Expand the search draft.')
    await checkSearchState('Draft',[])
    assert.equal(await fs.readFile(path.join(project,file),'utf8'), '# Search draft\r\n')
    await button('Send to Claude Code').click()
    await page.getByText('Search draft expanded.',{exact:true}).waitFor()
    await button('Open document →').click()
    await page.getByLabel('Rendered document').getByRole('heading',{name:'Search',exact:true}).waitFor()
    assert.equal(await fs.readFile(path.join(project,file),'utf8'), original)
    await checkSearchState('Draft',['complete'])
    assert.equal(await page.locator('.review-footer').getByRole('button',{name:/comment/i}).count(), 0)
    await button('Request review').click()
    await page.locator('.document-review header strong').filter({hasText:'Awaiting review'}).waitFor()
    await button('Begin review').click()
    await page.locator('.document-review header strong').filter({hasText:'Under review'}).waitFor()
    const rendered = page.getByLabel('Rendered document')
    const passage = rendered.locator('section').filter({has: page.getByRole('heading',{name:'Results',exact:true})})
    async function selectParagraph(locator) {
      await locator.evaluate(el => {
        const range = document.createRange()
        const runs = el.querySelectorAll('[data-source-start]')
        range.setStart(runs[0].firstChild, 0)
        const last = runs[runs.length - 1].firstChild
        range.setEnd(last, last.length)
        window.getSelection().removeAllRanges()
        window.getSelection().addRange(range)
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      })
    }
    await selectParagraph(passage.locator('.markdown p'))
    await button('Comment').click()
    await passage.getByRole('form',{name:'Add a comment'}).waitFor()
    assert.equal(await page.getByRole('dialog').count(),0)
    await page.getByLabel('Comment options').click()
    await page.getByRole('combobox',{name:'Comment type'}).selectOption('Question')
    await page.getByLabel('What to change, ask or point out').fill('Which fields are searched?')
    await button('Save').click()
    const first = passage.locator('.review-comment').filter({hasText:'Which fields are searched?'})
    const highlight = passage.locator('strong [data-review-ids]').filter({hasText:'matches'})
    await highlight.waitFor()
    assert.equal(await first.count(),0)
    await highlight.click()
    await first.waitFor()
    await first.locator('summary').first().click()
    await first.getByText('Which fields are searched?',{exact:true}).waitFor()
    await selectParagraph(rendered.locator('.markdown p').filter({hasText:'Sort by title.'}))
    await button('Comment').click()
    await page.getByLabel('Comment options').click()
    await page.getByRole('combobox',{name:'Comment type'}).selectOption('Change request')
    await page.getByLabel('What to change, ask or point out').fill('Specify a tie breaker.')
    await button('Save').click()
    await page.locator('.all-comments > summary').click()
    const second = page.locator('.all-comments .review-comment').filter({hasText:'Specify a tie breaker.'})
    await second.waitFor()
    await second.locator('summary').first().click()
    await second.getByText('Specify a tie breaker.',{exact:true}).waitFor()
    const initial = await review()
    await checkSearchState('Changes requested',['complete'])
    assert.equal(initial.comments[0].start, original.lastIndexOf('Return **matches**.'))
    assert.equal(await button('Approve').isDisabled(), true)
    await button('Plan').click()
    await page.getByText(/Approval required for the current revision/).first().waitFor()
    assert.equal(await button('Prepare plan').count(), 0)
    await button('Specification').click()
    await button('Submit feedback to agent').click()
    const preview = page.getByRole('dialog',{name:'Feedback preview'})
    for (const value of [initial.revision,file,'Which fields are searched?','Specify a tie breaker.'])
      assert.ok((await preview.innerText()).includes(value))
    await preview.getByRole('button',{name:'Send feedback'}).click()
    await draft.waitFor()
    await button('Documents').click()
    await page.locator('.review-banner strong').filter({hasText:'Revision pending'}).waitFor()
    assert.equal(await button('Submit feedback to agent').isDisabled(),true)
    await checkSearchState('Revision pending',['complete','running'])
    await fs.writeFile(path.join(project,'release-feedback'),'')
    await page.setViewportSize({width:1440,height:900})
    await page.getByText('Added the tie breaker.',{exact:true}).waitFor()
    assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'),chat.id)
    const [commandTurn, turn] = await history()
    assert.equal(turn.model,'sonnet')
    assert.equal(turn.effort,'high')
    assert.equal(turn.stage,'refine')
    const received = (await fs.readFile(path.join(project,'received.jsonl'),'utf8')).trim().split('\n')
    assert.equal(received.length,2)
    assert.ok(JSON.parse(received[0]).request.includes(commandTurn.prompt))
    assert.ok(JSON.parse(received[1]).request.includes(turn.prompt))
    const bundle = JSON.parse(turn.prompt.split('\n\n').at(-1))
    assert.equal(bundle.project.id,id)
    assert.equal(bundle.feature.key,scope)
    assert.equal(bundle.path,file)
    assert.equal(bundle.revision,initial.revision)
    assert.deepEqual(bundle.comments.map(c => c.excerpt),['Return **matches**.','Sort by title.'])
    assert.ok(bundle.comments[0].before.includes('## Results'))
    assert.ok(bundle.comments[0].after.includes('## Ordering'))
    assert.equal(bundle.comments[1].requestedModification,'Specify a tie breaker.')
    await page.locator('.thread-workflow').getByRole('button', { name: 'View revision' }).click()
    // The drawer can receive the new status before the document pane reloads its history.
    await page.locator('.review-banner[data-status="Needs re-review"]').waitFor()
    await page.locator('.review-history > summary').click()
    await page.getByLabel('Revision diff').getByText(/\+ Use the record ID for ties/).waitFor()
    await page.getByLabel('Baseline revision').waitFor()
    await checkSearchState('Needs re-review',['complete','complete'])
    await highlight.click()
    await first.locator('summary').first().click()
    await first.getByRole('button',{name:'Resolve',exact:true}).click()
    assert.equal((await review()).comments[1].status,'Revision available')
    await first.getByRole('button',{name:'Reopen'}).click()
    await first.getByRole('button',{name:'Resolve',exact:true}).click()
    await first.getByRole('button',{name:'Reopen'}).waitFor()
    await passage.getByRole('button',{name:'Close comments'}).click()
    const updated = await fs.readFile(path.join(project,file),'utf8')
    assert.equal(updated, original + 'Use the record ID for ties.\r\n')
    await page.locator('.all-comments > summary').click()
    await second.locator('summary').first().click()
    await second.getByRole('button',{name:'Resolve',exact:true}).click()
    await button('Approve').click()
    await page.locator('.document-review header strong').filter({hasText:'Approved'}).waitFor()
    const approved = await review()
    await page.locator('.doc-footer').getByText('0 unresolved · Approved',{exact:true}).waitFor()
    await button('Plan').click()
    await button('Prepare plan').click()
    await page.locator('.composer').getByText('Prepared stage · Generate implementation plan').waitFor()
    assert.match(await page.getByLabel('Message',{exact:true}).inputValue(), /^\/speckit\.plan/)
    await checkSearchState('Approved',['complete','complete'])
    await button('Changes').click()
    const diff = page.locator('.git-comparison pre')
    await diff.filter({hasText:'+Use the record ID for ties.'}).waitFor()
    assert.equal(await diff.textContent(),git('diff','--',file))
    await featureRow(page,sibling).click()
    await page.getByRole('group',{name:siblingChat.title}).waitFor()
    assert.equal(await page.locator('.turn').count(),0)
    assert.deepEqual(await pins(),initialPins)
    const port = server.url.port
    await server.stop()
    server = await startServer(metadata,port)
    await page.reload()
    await page.getByRole('heading',{name:'Sort requirements'}).waitFor()
    assert.equal(await page.locator('[data-scope][aria-current=true]').getAttribute('data-scope'),sibling)
    assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'),siblingChat.id)
    await featureRow(page,scope).click()
    await page.getByText('Added the tie breaker.',{exact:true}).waitFor()
    assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'),chat.id)
    assert.deepEqual((await history()).map(t => t.id),[commandTurn.id,turn.id])
    assert.equal(approved.revision,readDocument(project,file).revision)
    await checkSearchState('Approved',['complete','complete'])
    await page.locator('.all-comments > summary').click()
    await second.locator('summary').first().click()
    await second.getByRole('button',{name:'Reopen'}).click()
    await second.getByRole('button',{name:'Resolve'}).waitFor()
    await fs.writeFile(path.join(project,file), updated + updated)
    await second.getByText('Anchor is outdated in this revision.').waitFor()
    const ambiguous = await review()
    assert.equal(ambiguous.comments[1].status,'Outdated')
    assert.equal(ambiguous.comments[1].position,null)
    assert.equal(ambiguous.comments[1].excerpt,bundle.comments[1].excerpt)
    await second.getByRole('button',{name:'Resolve'}).click()
    await button('Approve').click()
    await page.locator('.doc-footer').getByText('0 unresolved · Approved',{exact:true}).waitFor()
    await fs.appendFile(path.join(project,file),'Use locale-aware sorting.')
    const ws = await (await fetch(base+'/workspace')).json()
    assert.equal(ws.reviews[file],'Needs re-review')
    const plan = ws.frameworks[0].features.find(f => f.key === scope).guidance.stages.find(s => s.id === 'plan')
    assert.equal(plan.state,'blocked')
    assert.match(plan.reason,/Approval required for the current revision/)
    const stale = await fetch(reviewUrl,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify({operation:'approve',revision:approved.revision,version:approved.version})})
    assert.equal(stale.status,409)
    await page.locator('.document-review header strong').filter({hasText:'Needs re-review'}).waitFor()
  } finally {
    await fs.writeFile(path.join(project,'release-feedback'),'')
    await browser?.close()
    await server.stop()
  }
})

test('feature skill drafts cancel, drop edited-out mentions and revalidate the exact native copy at send', async t => {
  const {tmp,project} = await fixture(t)
  const scope = 'speckit:specs/notes', directory = path.join(project,'.agents/skills/notes')
  for (const dir of [directory,path.join(project,'.specify/memory'),path.join(project,'specs/notes')]) await fs.mkdir(dir,{recursive:true})
  await fs.writeFile(path.join(project,'.specify/memory/constitution.md'),'# Ratified')
  await fs.writeFile(path.join(project,'specs/notes/spec.md'),'# Notes')
  const source = path.join(directory,'SKILL.md')
  await fs.writeFile(source,'---\nname: notes\ndescription: Summarize notes.\n---\nRead.')
  const win = process.platform === 'win32'
  const executable = path.join(tmp,win ? 'codex.cmd' : 'codex')
  const script = win ? path.join(tmp,'node_modules/@openai/codex/bin/codex.js') : executable
  await fs.mkdir(path.dirname(script),{recursive:true})
  if (win) await fs.writeFile(executable,'')
  await fs.writeFile(script,[
    '#!/usr/bin/env node',
    'if (!process.argv.includes("app-server")) process.exit(0)',
    'const send = value => process.stdout.write(JSON.stringify(value) + "\\n")',
    'require("node:readline").createInterface({input:process.stdin}).on("line", line => {',
    'const m=JSON.parse(line), result=value=>send({id:m.id,result:value})',
    'if (m.method==="initialize") result({})',
    'if (m.method==="skills/list") result({data:[{cwd:process.cwd(),skills:[{name:"notes",path:require("node:path").join(process.cwd(),".agents/skills/notes/SKILL.md"),enabled:true}],errors:[]}]})',
    'if (m.method==="thread/start" || m.method==="thread/resume") result({thread:{id:"thread"},model:"fixture-model"})',
    'if (m.method==="turn/start") {require("node:fs").appendFileSync("skill-turns.jsonl",JSON.stringify(m.params)+"\\n"); result({turn:{id:"turn"}});send({method:"turn/completed",params:{threadId:"thread",turn:{id:"turn",status:"completed"}}})}',
    '})',
  ].join('\n'),{mode:0o755})
  const data = path.join(tmp,'data'); await fs.mkdir(data)
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  const id = store.register(project,'Notes','Codex').id
  store.setToolPaths({codex:executable}); store.db.close()
  const server = await startServer(data,0,undefined,{env:{USERPROFILE:tmp,HOME:tmp}})
  const browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
  try {
    const page = await browser.newPage(); page.setDefaultTimeout(10000)
    const button = name => page.getByRole('button',{name,exact:true})
    await page.goto(server.url.href); await featureRow(page,scope).click()
    const draft = page.getByLabel('Message',{exact:true})
    async function choose() {
      await button('Choose native skills').click()
      await button('notes').click()
    }
    const log = path.join(project,'skill-turns.jsonl')
    await choose(); await button('Discard skill draft').click()
    assert.equal(await draft.inputValue(),''); await assert.rejects(fs.stat(log),{code:'ENOENT'})
    await choose(); await draft.fill('Plain question')
    await button('Send to Codex').click()
    await page.locator('.turn').filter({hasText:'Plain question'}).locator('[data-status="complete"]').waitFor()
    await choose(); await fs.appendFile(source,'\nChanged after selection')
    await button('Send to Codex').click()
    await page.getByRole('alert').filter({hasText:'Refresh the picker'}).waitFor()
    await choose(); await draft.fill('$notes Read the selected feature')
    await button('Send to Codex').click()
    await page.locator('.turn').filter({hasText:'$notes Read the selected feature'}).locator('[data-status="complete"]').waitFor()
    const turns = (await fs.readFile(log,'utf8')).trim().split('\n').map(line => JSON.parse(line))
    assert.equal(turns.length,2)
    assert.ok(!turns[0].input.some(i => i.type === 'skill'))
    assert.deepEqual(turns[1].input.filter(i => i.type === 'skill'),[{type:'skill',name:'notes',path:source}])
    const chats = await (await fetch(new URL('/api/projects/'+id+'/chats?scope='+encodeURIComponent(scope),server.url))).json()
    const history = await (await fetch(new URL('/api/projects/'+id+'/chats/'+chats[0].id,server.url))).json()
    assert.ok(history.every(t => !t.workflow))
  } finally { await browser.close(); await server.stop() }
})

test('Skills Library works before registration and approves installations separately for two projects', async t => {
  const {tmp,project} = await fixture(t)
  const source = path.join(tmp,'example')
  await fs.mkdir(path.join(source,'assets'),{recursive:true})
  await fs.writeFile(path.join(source,'SKILL.md'),'---\nname: notes\ndescription: Read the notes.\n---\nExample instructions.')
  await fs.writeFile(path.join(source,'assets','sample.bin'),Buffer.from([0,255,42]))
  const data = path.join(tmp,'metadata'), server = await startServer(data)
  const browser = await chromium.launch({ executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
  try {
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    const button = name => page.getByRole('button',{name,exact:true})
    await page.goto(server.url.href)
    const tools = page.getByRole('navigation', {name:'Workspace tools'})
    await tools.waitFor()
    assert.deepEqual(await tools.getByRole('button').allTextContents(), ['Workflows','Skills','Git','Settings'])
    for (const name of ['Workflows','Git']) {
      await button(name).click()
      await page.getByRole('dialog',{name,exact:true}).getByText(/Register a project to use/).waitFor()
      await page.keyboard.press('Escape')
    }
    await button('Skills').click()
    await button('Import package').click()
    await page.getByLabel('Absolute source path').fill(source)
    await button('Find packages').click()
    await button('Import selected package').click()
    await page.getByRole('heading',{name:'notes',exact:true}).waitFor()
    await button('Edit package').click()
    await page.getByLabel('Skill description',{exact:true}).fill('Updated description')
    await button('Save revision').click()
    await page.getByRole('dialog',{name:'Edit skill package'}).waitFor({state:'hidden'})
    await page.getByLabel('Search skills',{exact:true}).fill('does not match')
    await page.getByText('No matching packages.').waitFor()
    await button('Close dialog').click()
    await button('Settings').click()
    await page.getByLabel('Appearance').selectOption('light')
    await button('Save settings').click()
    await page.getByText('Settings saved.').waitFor()
    await page.keyboard.press('Escape')
    await button('Skills').focus()
    await page.keyboard.press('Enter')
    await page.getByRole('heading',{name:'Skills Library'}).waitFor()
    assert.equal(await page.locator('html').getAttribute('data-theme'),'light')
    const second = path.join(tmp,'second'); await fs.mkdir(second)
    const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
    for (const [root,name,agent] of [[project,'First notes','Claude Code'],[second,'Second notes','Devin CLI']]) {
      const p = store.register(root,name,agent)
      store.db.prepare('UPDATE projects SET writable=1 WHERE id=?').run(p.id)
    }
    store.db.close()
    await page.reload(); await button('Skills').click()
    await page.getByRole('button',{name:/notes Updated description/}).click()
    for (const label of ['First notes','Second notes']) await page.getByRole('checkbox',{name: new RegExp(label)}).check()
    await button('Preview install or repair').click()
    await button('Close preview').click()
    await assert.rejects(fs.stat(path.join(project,'.claude/skills/notes')),{code:'ENOENT'})
    await button('Preview install or repair').click()
    for (const label of ['First notes','Second notes']) {
      const target = page.getByRole('dialog',{name:'Review native changes'}).locator('section').filter({has:page.getByRole('heading',{name:label})})
      await target.getByRole('button',{name:'Approve install'}).click()
      await target.getByRole('status').waitFor()
    }
    await button('Close preview').click()
    for (const [root,agentDir] of [[project,'.claude'],[second,'.devin']]) assert.deepEqual(await fs.readFile(path.join(root,agentDir,'skills/notes/assets/sample.bin')),Buffer.from([0,255,42]))
    await page.locator('.skill-target').filter({hasText:'Second notes'}).getByText(/Refresh discovery to check this skill in the Devin CLI catalog|Devin CLI executable unavailable/).waitFor()
    await button('Close dialog').click()
    await button('Settings').click(); await button('Project skills').click()
    await page.getByText(/notes · Project · managed · present/).waitFor()
  } finally { await browser.close(); await server.stop() }
})

test('pasted screenshots reach the agent and reopen in their own conversation', { timeout: 45000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  await fs.mkdir(metadata)
  const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC'
  const win = process.platform === 'win32'
  const executable = path.join(tmp, win ? 'claude.cmd' : 'claude')
  const entry = win ? path.join(tmp, 'node_modules/@anthropic-ai/claude-code/cli.js') : executable
  await fs.mkdir(path.dirname(entry), { recursive: true })
  if (win) await fs.writeFile(executable, '')
  await fs.writeFile(entry, `#!/usr/bin/env node
require('node:readline').createInterface({ input: process.stdin }).once('line', line => {
  const blocks = JSON.parse(line).message.content
  require('node:assert/strict').deepEqual(blocks, [{type:'image',source:{type:'base64',media_type:'image/png',data:${JSON.stringify(png)}}}])
  console.log(JSON.stringify({type:'result',subtype:'success',result:'Received screenshot'}))
})
`, { mode: 0o755 })
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const projectId = store.register(project, 'Screenshot test', 'Claude Code').id
  store.setToolPaths({ claude: executable })
  store.ensureDefaults(projectId, [''], 'Claude Code')
  const other = store.createChat(projectId, '', 'Claude Code', 'Another conversation')
  store.db.close()
  let server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    await page.goto(server.url.href)
    await openProjectChat(page)
    const draft = page.getByRole('textbox', { name: 'Project message', exact: true })
    const send = page.getByRole('button', { name: 'Send to Claude Code' })
    await draft.fill('Draft caption')
    const paste = () => draft.evaluate((el, base64) => {
      const data = new DataTransfer()
      data.items.add(new File([Uint8Array.from(atob(base64), c => c.charCodeAt(0))], 'Screenshot.png', {type:'image/png'}))
      el.dispatchEvent(new ClipboardEvent('paste', {clipboardData:data, bubbles:true, cancelable:true}))
    }, png)
    await paste()
    assert.equal(await draft.inputValue(), 'Draft caption')
    await page.getByRole('button', {name:'Remove image 1'}).click()
    await draft.fill('')
    assert.ok(await send.isDisabled())
    await paste()
    await page.getByRole('img', {name:'Pasted image 1'}).waitFor()
    assert.equal(await page.locator('.turn').count(), 0)
    await page.route('**/chats/*/turns', route => route.fulfill({
      status:409, json:{error:'Another conversation is running in this project.'},
    }), {times:1})
    await send.click()
    await page.getByRole('alert').filter({hasText:'Another conversation is running'}).waitFor()
    assert.equal(await page.locator('.composer img').count(), 1)
    await draft.press('Enter')
    await page.getByText('Received screenshot', {exact:true}).waitFor()
    assert.equal(await page.locator('.turn').count(), 1)
    assert.equal(await page.locator('.composer img').count(), 0)
    const port = server.url.port
    await server.stop()
    server = await startServer(metadata, port)
    await page.reload()
    await openProjectChat(page)
    const image = page.getByRole('img', {name:'View attached image 1'})
    await image.waitFor()
    assert.equal(await image.evaluate(async el => { await el.decode(); return el.naturalWidth }), 1)
    const src = await image.getAttribute('src')
    const response = await fetch(new URL(src, server.url))
    assert.equal(Buffer.from(await response.arrayBuffer()).toString('base64'), png)
    const wrongChat = src.replace(/\/chats\/[^/]+/, '/chats/' + other.id)
    assert.equal((await fetch(new URL(wrongChat, server.url))).status, 404)
  } finally { await browser?.close(); await server.stop() }
})

test('guided chat prepares a feature review and its retry, and switches a single feature after preview', { timeout: 90000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  await fs.mkdir(metadata)
  await fs.mkdir(path.join(project, '.specdd'))
  await fs.writeFile(path.join(project, '.specdd/bootstrap.md'), 'Version: 1.0\nRead local contracts.')
  await fs.writeFile(path.join(project, 'other.sdd'), 'Spec: Other feature')
  // Exercise the normal process/adapter boundary with a deterministic Claude stream.
  const win = process.platform === 'win32'
  const executable = path.join(tmp, win ? 'claude.cmd' : 'claude')
  const entry = win ? path.join(tmp, 'node_modules/@anthropic-ai/claude-code/cli.js') : executable
  await fs.mkdir(path.dirname(entry), { recursive: true })
  if (win) await fs.writeFile(executable, '')
  await fs.writeFile(entry, `#!/usr/bin/env node
const fs = require('node:fs')
require('node:readline').createInterface({ input: process.stdin }).once('line', line => {
  const request = JSON.parse(line).message.content
  fs.appendFileSync('invocations.jsonl', JSON.stringify(request) + '\\n')
  const creation = request.includes('Workflow stage: create')
  if (creation) fs.writeFileSync('search.sdd', 'Spec: Search\\nPurpose: Find records')
  if (request.includes('Workflow stage: refine')) fs.writeFileSync('search.sdd', 'Spec: Search\\nPurpose: Find records by title')
  const count = fs.readFileSync('invocations.jsonl', 'utf8').trim().split('\\n').length
  console.log(JSON.stringify({type:'result',subtype:count === 2 ? 'error' : 'success',result:'Fixture result'}))
})
`, { mode: 0o755 })
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const projectId = store.register(project, 'Search project', 'Claude Code', 'SpecDD').id
  store.configureAgent(projectId, '', 'Claude Code', 'Claude Code', { model: '', effort: '' }, true, false)
  store.setToolPaths({ claude: executable, specdd: path.join(tmp, win ? 'specdd.exe' : 'specdd') })
  store.ensureDefaults(projectId, [''], 'Claude Code')
  store.db.close()
  const server = await startServer(metadata)
  const runs = async () => (await fs.readFile(path.join(project, 'invocations.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line))
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    await page.goto(server.url.href)
    await page.getByRole('button', { name: 'New feature', exact: true }).click()
    await page.getByLabel('Feature name').fill('Search')
    await page.getByLabel('Feature description').fill('Specify search.')
    await page.getByLabel('New specification path').fill('search.sdd')
    await page.getByRole('button', { name: 'Create feature' }).click()
    await page.getByText('Created search.sdd', {exact:true}).waitFor()
    assert.equal(await page.locator('.file-event').count(), 0)
    await page.getByRole('button', { name: 'Review specification in feature chat' }).click()
    const draft = page.getByLabel('Message', { exact: true })
    await page.locator('.composer').getByRole('button', {name: 'Discard request'}).waitFor()
    assert.match(await draft.inputValue(), /\/specdd.review[\s\S]*Search project[\s\S]*search.sdd/)
    await draft.fill((await draft.inputValue()) + '\nCheck empty queries.')
    assert.equal((await runs()).length, 1)
    const send = page.getByRole('button', { name: 'Send to Claude Code' })
    await send.click()
    await page.getByRole('button', { name: 'Retry · Review specification' }).click()
    assert.match(await draft.inputValue(), /Check empty queries/)
    assert.equal((await runs()).length, 2)
    await draft.fill((await draft.inputValue()) + '\nInclude whitespace.')
    await send.click()
    await page.getByRole('button', {name:/^Review specification stage, completed/}).click()
    await page.locator('.stage-detail').getByRole('button',{name:'Prepare in feature chat'}).waitFor()
    assert.match((await runs())[2], /Include whitespace/)
    await prepareStage(page, 'Implement feature')
    assert.match(await draft.inputValue(), /\/specdd.implement/)
    assert.equal((await runs()).length, 3)
    await page.getByRole('button', { name: 'Workflow selection' }).click()
    const version = page.getByLabel('Feature workflow version')
    const original = await version.inputValue()
    const target = await version.locator('option').filter({ hasText: 'with specification review' }).getAttribute('value')
    await version.selectOption(target)
    await page.getByRole('button', { name: 'Preview workflow change' }).click()
    const review = page.getByRole('row').filter({ hasText: 'Review specification' })
    assert.match(await review.innerText(), /completed[\s\S]*completed · Required/)
    await page.getByRole('button', { name: 'Apply workflow change' }).click()
    await page.getByText('Feature workflow updated.').waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await page.getByRole('button', { name: 'Workflow selection' }).evaluate(el => document.activeElement === el), true)
    await page.getByRole('button', { name: 'Workflow selection' }).waitFor()
    const ws = await (await fetch(server.url.origin + '/api/projects/' + projectId + '/workspace')).json()
    const features = ws.frameworks[0].features
    assert.equal(features.find(f => f.name === 'Search').guidance.workflow, target)
    const other = features.find(f => f.documents.includes('other.sdd'))
    assert.equal(other.guidance.workflow, original)
    assert.equal(other.guidance.stages.find(s => s.id === 'review').state, 'optional')
    assert.equal((await runs()).length, 3)
    await page.getByText('Workflow changed. Choose a stage in the current workflow.').waitFor()
    await prepareStage(page, 'Refine specification')
    await send.click()
    await page.getByRole('button', { name: 'Regenerate · Review specification' }).waitFor()
    const refreshed = await (await fetch(server.url.origin + '/api/projects/' + projectId + '/workspace')).json()
    const afterEdit = refreshed.frameworks[0].features.find(f => f.name === 'Search')
    const implementation = afterEdit.guidance.stages.find(s => s.id === 'implement')
    assert.equal(implementation.state, 'blocked')
    assert.match(implementation.reason, /Review specification.*Upstream artifacts changed/)
    assert.equal((await runs()).length, 4)
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('workflow editor distinguishes namesakes and only confirms deletion for unused custom workflows', { timeout: 60000 }, async t => {
  const { tmp, project } = await fixture(t)
  await fs.mkdir(path.join(project, '.specdd'))
  await fs.writeFile(path.join(project, '.specdd/bootstrap.md'), 'Version: 1.0')
  await fs.writeFile(path.join(project, 'feature.sdd'), 'Spec: Search')
  const metadata = path.join(tmp, 'state')
  await fs.mkdir(metadata)
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  store.register(project, 'Delete workflows', 'Codex', 'SpecDD')
  store.db.close()
  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(server.url.href)
    const button = name => page.getByRole('button', { name, exact: true })
    const picker = page.getByLabel('Feature workflow version')
    const remove = button('Delete workflow')
    const dialog = page.getByRole('dialog', { name: 'Delete workflow' })
    await button('Feature settings').waitFor()
    await button('Workflows').click()
    await button('Duplicate selected version').waitFor()
    assert.equal(await remove.count(), 0)
    async function duplicate() {
      await button('Duplicate selected version').click()
      await page.getByLabel('Workflow name', { exact: true }).fill('My workflow')
      await button('Publish version').click()
      await remove.waitFor()
      return picker.inputValue()
    }
    const current = await duplicate()
    await button('Preview workflow change').click()
    const refresh = Promise.withResolvers()
    await page.route('**/workspace', async route => {
      await refresh.promise
      await route.continue()
    }, { times: 1 })
    await button('Apply workflow change').click()
    await page.getByRole('dialog', { name: 'Workflows' }).waitFor({state:'hidden'})
    await button('Workflows').click()
    await picker.waitFor()
    refresh.resolve()
    await page.locator('.framework-label[title*="My workflow"]').waitFor()
    await remove.click()
    await dialog.getByText(/Choose another workflow/).waitFor()
    assert.equal(await button('Confirm deletion').count(), 0)
    await button('Close').click()
    const unused = await duplicate()
    assert.notEqual(current, unused)
    const namesakes = picker.locator('option').filter({ hasText: 'My workflow' })
    assert.equal(new Set(await namesakes.allTextContents()).size, 2)
    await button('Preview workflow change').click()
    await button('Apply workflow change').waitFor()
    await page.setViewportSize({ width: 390, height: 760 })
    await remove.click()
    await dialog.getByText(/My workflow/).waitFor()
    await button('Cancel').click()
    assert.equal(await picker.inputValue(), unused)
    await remove.click()
    await button('Confirm deletion').click()
    await page.getByText(/Deleted workflow My workflow/).waitFor()
    await picker.locator('option[value="' + unused + '"]').waitFor({ state: 'detached' })
    assert.equal(await picker.inputValue(), current)
    assert.equal(await button('Apply workflow change').count(), 0)
    await page.reload()
    await button('Feature settings').waitFor()
    await button('Menu').click()
    await button('Workflows').click()
    await remove.waitFor()
    assert.equal(await picker.inputValue(), current)
    assert.equal(await namesakes.count(), 1)
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('custom workflow editor round-trips a template, runs reviewed stages and upgrades one pinned feature', { timeout: 90000 }, async t => {
  const { tmp, project } = await fixture(t)
  for (const folder of ['.specdd','alpha','beta']) await fs.mkdir(path.join(project, folder))
  await fs.writeFile(path.join(project,'.specdd/bootstrap.md'), 'Version: 1.0\nRead local contracts.')
  for (const name of ['alpha','beta']) await fs.writeFile(path.join(project,name,'feature.sdd'), 'Spec: ' + name)
  const metadata = path.join(tmp, 'state')
  await fs.mkdir(metadata)
  const win = process.platform === 'win32'
  const executable = path.join(tmp, win ? 'claude.cmd' : 'claude')
  const entry = win ? path.join(tmp,'node_modules/@anthropic-ai/claude-code/cli.js') : executable
  await fs.mkdir(path.dirname(entry), { recursive: true })
  if (win) await fs.writeFile(executable,'')
  await fs.writeFile(entry, `#!/usr/bin/env node
require('node:readline').createInterface({ input: process.stdin }).once('line', line => {
  require('node:fs').appendFileSync('calls.jsonl', JSON.stringify(JSON.parse(line).message.content) + '\\n')
  console.log(JSON.stringify({type:'result',subtype:'success',result:'Notes ready'}))
})
`, { mode: 0o755 })
  const store = new WorkspaceStore(path.join(metadata,'workspace.sqlite'))
  const projectId = store.register(project,'Custom workflows','Claude Code','SpecDD').id
  store.setToolPaths({ claude: executable, specdd: path.join(tmp, win ? 'specdd.exe' : 'specdd') })
  store.db.close()
  let server = await startServer(metadata)
  let browser
  try {
    const endpoint = server.url.origin + '/api/projects/' + projectId
    const workspace = async () => (await (await fetch(endpoint + '/workspace')).json()).frameworks[0]
    const post = (body) => fetch(endpoint + '/workflows', { method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ framework: 'SpecDD',scope: '',...body }) })
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(server.url.href)
    const button = name => page.getByRole('button',{ name,exact: true })
    const field = name => page.getByLabel(name,{ exact: true })
    await featureRow(page, 'specdd:alpha').click()
    await button('Workflows').click()
    await button('Duplicate selected version').click()
    await field('Workflow name').fill('Contract review')
    await button('Add stage').click()
    await field('Stage name').fill('Approved contract')
    await field('Execution type').selectOption('artifact')
    await field('Expected inputs (one path per line)').fill('*.sdd')
    await field('Expected outputs (one path per line)').fill('*.sdd')
    await field('Validation').selectOption('approved')
    await button('Add stage').click()
    await field('Stage name').fill('Human sign-off')
    await field('Execution type').selectOption('review')
    await field('Review confirmation text').fill('I checked the contract.')
    await page.getByText('Prerequisites (0)', { exact: true }).click()
    await page.getByRole('checkbox', { name: 'Approved contract', exact: true }).check()
    await button('Add stage').click()
    await field('Stage name').fill('Draft release notes')
    await field('Reusable prompt').fill('Summarize the reviewed behavior.')
    await page.getByText('Prerequisites (0)', { exact: true }).click()
    await page.getByRole('checkbox', { name: 'Human sign-off', exact: true }).check()
    // The prerequisite now follows its dependent in the display order.
    await button('Move Draft release notes up').focus()
    await page.keyboard.press('Enter')
    await button('Add stage').click()
    await field('Stage name').fill('Project summary')
    await field('Stage scope').selectOption('project')
    await field('Reusable prompt').fill('Summarize the project conventions.')
    await page.setViewportSize({ width: 390, height: 760 })
    const columns = await page.locator('.workflow-builder').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length)
    assert.equal(columns, 1)
    assert.ok(await page.locator('.workflow-builder ol').evaluate(el => el.scrollHeight > el.clientHeight))
    await button('Publish version').scrollIntoViewIfNeeded()
    await page.setViewportSize({ width: 1280, height: 800 })
    await button('Publish version').click()
    const version = field('Feature workflow version')
    const download = page.waitForEvent('download')
    await button('Export JSON').click()
    const exported = await download
    const content = await fs.readFile(await exported.path(),'utf8')
    const definition = JSON.parse(content)
    const manual = definition.stages.find(s => s.label === 'Human sign-off')
    const prompt = definition.stages.find(s => s.label === 'Draft release notes')
    assert.deepEqual(prompt.needs,[manual.id])
    assert.ok(definition.stages.findIndex(s => s.id === prompt.id) < definition.stages.indexOf(manual))
    for (const [change,expected] of [
      [s => { s.find(x => x.id === 'verify').command = 'unknown' }, /Verify implementation.*unknown command/],
      [s => { s.find(x => x.id === manual.id).needs = [prompt.id] }, /prerequisite cycle/],
      [s => { s.find(x => x.id === prompt.id).needs = ['removed'] }, /Draft release notes.*prerequisite/],
      [s => { s.find(x => x.id === prompt.id).agent = 'Codex' }, /Draft release notes.*project settings/],
    ]) {
      const invalid = structuredClone(definition)
      change(invalid.stages)
      await field('Import workflow JSON').setInputFiles({ name: 'invalid.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(invalid)) })
      await page.getByRole('alert').filter({ hasText: expected }).waitFor()
      for (const operation of ['publish','import']) {
        const response = await post({ operation,definition: invalid })
        assert.equal(response.status,400)
        assert.match(await response.text(),expected)
      }
    }
    await field('Import workflow JSON').setInputFiles({ name: 'contract.json',mimeType: 'application/json',buffer: Buffer.from(content) })
    await field('Workflow name').fill('Imported contract review')
    await button('Publish version').click()
    await version.locator('option:checked').filter({ hasText: 'Imported contract review' }).waitFor({ state: 'attached' })
    const v1 = await version.inputValue()
    const apply = async () => {
      await button('Preview workflow change').click()
      await button('Apply workflow change').click()
      await button('Workflow selection').waitFor()
    }
    await apply()
    const beta = (await workspace()).features.find(f => f.key === 'specdd:beta')
    const switchBeta = { expected: beta.guidance.workflow,target: v1,scope: beta.key }
    const { token } = await (await post({ ...switchBeta,operation: 'preview' })).json()
    assert.equal((await post({ ...switchBeta,operation: 'apply',token })).status,200)
    assert.equal(await button('Draft release notes').count(),0)
    const rail = page.getByRole('navigation', { name: 'Workflow stages' })
    const railStage = (name, state) => rail.getByRole('button', { name: name + ' stage, ' + state, exact: true })
    // The compact stage picker exposes all steps, including blocked custom checkpoints.
    await page.setViewportSize({ width: 960, height: 800 })
    await button('Show workflow stages').click()
    const checkpoint = railStage('Approved contract', 'blocked')
    assert.equal(await checkpoint.locator('.stage-caption').innerText(), 'Approved contract')
    await checkpoint.press('Enter')
    await page.locator('.stage-detail').getByText(/Approve the current revision of alpha\/feature.sdd/).waitFor()
    await page.setViewportSize({ width: 1280, height: 800 })
    await button('Approve').click()
    await railStage('Approved contract', 'completed').waitFor()
    await railStage('Human sign-off', 'active').waitFor()
    assert.equal(await field('Message').inputValue(), '')
    assert.equal(await page.locator('.turn').count(), 0)
    await prepareStage(page, 'Review specification')
    await page.locator('.composer').getByText('Prepared stage · Review specification').waitFor()
    assert.match(await field('Message').inputValue(), /\/specdd.review[\s\S]*alpha/)
    await button('Skip stage').click()
    await railStage('Review specification', 'skipped · optional').waitFor()
    await railStage('Project summary', 'active').click()
    await button('Prepare in project chat').click()
    await page.locator('.composer').getByText('Prepared stage · Project summary').waitFor()
    assert.match(await field('Project message').inputValue(), /Summarize the project conventions.[\s\S]*Project: Custom workflows/)
    assert.match(await field('Message').inputValue(), /\/specdd.review[\s\S]*alpha/)
    assert.equal(await featureRow(page, 'specdd:alpha').getAttribute('aria-current'), 'true')
    await button('Close project chat').click()
    assert.equal(await page.locator('.turn').count(), 0)
    await featureRow(page, 'specdd:alpha').click()
    await railStage('Human sign-off', 'active').click()
    await button('Prepare confirmation').click()
    await field('Message').fill('I checked the edge cases.')
    await button('Confirm manual review').click()
    await prepareStage(page, 'Draft release notes')
    await assert.rejects(fs.access(path.join(project,'calls.jsonl')), { code: 'ENOENT' })
    await field('Message').fill('Include the reviewed edge cases.')
    await button('Send to Claude Code').click()
    await page.getByText('Notes ready',{ exact: true }).waitFor()
    assert.match(await fs.readFile(path.join(project,'calls.jsonl'),'utf8'),/Include the reviewed edge cases/)
    await button('Commands').click()
    await button('/specdd.refine').click()
    await button('Workflows').click()
    await button('Edit selected version').click()
    await button('Draft release notes').click()
    await field('Reusable prompt').fill('Summarize behavior and migration steps.')
    await button('Publish version').click()
    await version.locator('option:checked').filter({ hasText: 'v2' }).waitFor({ state: 'attached' })
    const v2 = await version.inputValue()
    assert.ok((await workspace()).features.every(f => f.guidance.workflow === v1))
    await button('Preview workflow change').click()
    const row = name => page.getByRole('row').filter({ hasText: name })
    assert.match(await row('Human sign-off').innerText(),/completed[\s\S]*completed/)
    assert.match(await row('Draft release notes').innerText(),/definition changed[\s\S]*completed[\s\S]*active/)
    await button('Cancel preview').click()
    assert.ok((await workspace()).features.every(f => f.guidance.workflow === v1))
    await button('Preview workflow change').click()
    await button('Apply workflow change').click()
    await page.locator('.framework-label[title*="v2"]').waitFor()
    await page.locator('.chat-panel').getByText('Workflow changed. Choose a stage in the current workflow.').waitFor()
    assert.ok(await button('Send to Claude Code').isDisabled())
    await button('Workflows').click()
    await field('Assign to').selectOption('')
    await button('Preview workflow change').click()
    await page.getByRole('table', { name: 'Stages for future features' }).waitFor()
    await button('Apply workflow change').click()
    await page.getByText('Default for future features updated.').waitFor()
    await server.stop()
    server = await startServer(metadata, Number(server.url.port))
    await page.reload()
    await page.locator('.framework-label[title*="v2"]').waitFor()
    await railStage('Draft release notes', 'active').waitFor()
    const suggested = await page.locator('.thread-workflow .primary').innerText()
    await railStage(suggested, 'active').waitFor()
    const fw = await workspace()
    assert.equal(fw.defaultWorkflow, v2)
    const alpha = fw.features.find(f => f.key === 'specdd:alpha')
    assert.equal(alpha.guidance.workflow,v2)
    assert.equal(alpha.guidance.stages.find(s => s.id === manual.id).state,'completed')
    assert.equal(fw.features.find(f => f.key === beta.key).guidance.workflow,v1)
    const [chat] = await (await fetch(endpoint + '/chats?scope=specdd:alpha')).json()
    const history = await (await fetch(endpoint + '/chats/' + chat.id)).json()
    assert.deepEqual(history.map(t => [t.stage,t.workflow]),[[manual.id,v1],[prompt.id,v1]])
    assert.equal((await fs.readFile(path.join(project,'calls.jsonl'),'utf8')).trim().split('\n').length,1)
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('onboarding creates, resumes, reuses and clones projects', { timeout: 180000 }, async t => {
  const { tmp, project } = await fixture(t)
  const data = path.join(tmp, 'metadata')
  const fresh = path.join(tmp, 'New repository')
  const clone = path.join(tmp, 'Cloned repository')
  const custom = 'Version: 1.0\n\n# Customized bootstrap\n'
  await fs.mkdir(path.join(project, '.specdd'))
  await fs.writeFile(path.join(project, '.specdd/bootstrap.md'), custom)
  await fs.writeFile(path.join(project, '.gitattributes'), '*.md text eol=lf\n')
  await fs.writeFile(path.join(project, 'AGENTS.md'), 'Read .specdd/bootstrap.md')
  const git = (...args) => execFileSync('git', args, { cwd: project, windowsHide: true, encoding: 'utf8' })
  git('init', '--quiet')
  git('add', '.')
  git('-c', 'user.name=Test', '-c', 'user.email=test@example.invalid', '-c', 'commit.gpgSign=false', 'commit', '-qm', 'Fixture')
  let server = await startServer(data)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    await page.goto(server.url.href)
    await page.getByLabel('Project source').selectOption('new')
    await page.getByLabel('Project directory', { exact: true }).fill(fresh)
    await page.getByLabel('Project name').fill('New workspace')
    await page.getByLabel('Coding agent').selectOption('Devin CLI')
    let selectedModel = ''
    if (process.env.SPEC_MANAGER_TEST_ONBOARDING_SETUP === '1') {
      await page.getByText('Model and reasoning defaults', { exact: true }).click()
      const models = page.getByLabel('Default model', { exact: true })
      await models.locator('option').nth(1).waitFor({ state: 'attached' })
      selectedModel = (await models.selectOption({ index: 1 }))[0]
    }
    await page.getByLabel('Initialize Git').check()
    await page.getByLabel('Framework setup').selectOption('Spec Kit Lean')
    await page.getByRole('button', { name: 'Create project', exact: true }).click()
    const setup = page.getByRole('dialog', { name: 'Framework setup' })
    await setup.getByRole('status').waitFor()
    await setup.getByLabel('Close dialog').click()
    assert.deepEqual(await fs.readdir(fresh), ['.git'])
    const port = server.url.port
    await server.stop()
    server = await startServer(data, port)
    await page.reload()
    await page.getByRole('button', { name: 'Resume setup' }).click()
    assert.equal(await setup.getByLabel('Framework', { exact: true }).inputValue(), 'Spec Kit Lean')
    if (process.env.SPEC_MANAGER_TEST_ONBOARDING_SETUP === '1') {
      await setup.getByRole('button', { name: 'Approve and run setup' }).click()
      await setup.getByRole('status').filter({ hasText: 'Verified' }).waitFor({ timeout: 120000 })
      assert.ok((await fs.stat(path.join(fresh, '.devin/skills/speckit-specify/SKILL.md'))).isFile())
    }
    await setup.getByLabel('Close dialog').click()
    await chooseProject(page, 'Register another project')
    const form = page.getByRole('dialog', { name: 'Register project' })
    await form.getByLabel('Project directory', { exact: true }).fill(project)
    await form.getByRole('button', { name: 'Detect existing setup' }).click()
    await form.getByText(/Detected SpecDD/).waitFor()
    await form.getByRole('button', { name: 'Register project' }).click()
    await setup.getByRole('status').filter({ hasText: 'Verified' }).waitFor()
    await setup.getByLabel('Close dialog').click()
    assert.equal(git('status', '--porcelain'), '')
    assert.equal(await fs.readFile(path.join(project, '.specdd/bootstrap.md'), 'utf8'), custom)
    await chooseProject(page, 'Register another project')
    await form.getByLabel('Project source').selectOption('clone')
    await form.getByLabel('Repository URL').fill(project)
    await form.getByLabel('Project directory', { exact: true }).fill(clone)
    await form.getByRole('button', { name: 'Clone project' }).click()
    await page.getByRole('heading', { name: 'Cloned repository' }).waitFor()
    assert.equal(await fs.readFile(path.join(clone, '.specdd/bootstrap.md'), 'utf8'), custom)
    const state = await (await fetch(server.url.origin + '/api/state')).json()
    assert.equal(state.projects.length, 3)
    assert.equal(state.projects[0].model, selectedModel)
    assert.deepEqual(state.projects.map(p => [p.agent, p.framework]), [
      ['Devin CLI', 'Spec Kit Lean'], ['Codex', 'SpecDD'], ['Codex', 'SpecDD'],
    ])
    async function rejected(body, status) {
      const response = await fetch(server.url.origin + '/api/projects', { method: 'POST',
        headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      assert.equal(response.status, status)
    }
    await rejected({ source: 'new', root: project }, 409)
    const unused = path.join(tmp, 'unused')
    await rejected({ source: 'clone', root: unused, remote: 'https://token@example.invalid/repo' }, 400)
    await rejected({ source: 'new', root: unused, agent: 'unknown' }, 400)
    await assert.rejects(fs.stat(unused), { code: 'ENOENT' })
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('contextual settings persist project defaults, isolate feature changes and restore launcher focus', {timeout: 90000}, async t => {
  const {tmp, project} = await fixture(t)
  const metadata = path.join(tmp, 'settings')
  await fs.mkdir(metadata)
  await fs.mkdir(path.join(project, '.specdd'))
  await fs.writeFile(path.join(project, '.specdd/bootstrap.md'), 'Version: 1.0')
  for (const dir of ['one', 'two']) {
    await fs.mkdir(path.join(project, dir))
    await fs.writeFile(path.join(project, dir, 'feature.sdd'), 'Spec: ' + dir)
  }
  const windows = process.platform === 'win32'
  const codex = path.join(tmp, windows ? 'codex.cmd' : 'codex')
  const entry = windows ? path.join(tmp, 'node_modules/@openai/codex/bin/codex.js') : codex
  await fs.mkdir(path.dirname(entry), {recursive:true})
  if (windows) await fs.writeFile(codex, '')
  await fs.writeFile(entry, `#!/usr/bin/env node
if (process.argv[2] === 'login') { console.log('Not logged in'); process.exit(1) }
if (process.argv[2] === '--version') console.log('1.0.0')
if (process.argv[2] === 'debug') console.log(JSON.stringify({models:['base','other'].map(slug =>
  ({slug, visibility:'list', supported_reasoning_levels:[{effort:'low'}]}))}))
`, {mode:0o755})
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  store.setToolPaths({codex, git:path.join(tmp, windows ? 'git.exe' : 'git'), claude:path.join(tmp, windows ? 'claude.exe' : 'claude')})
  store.db.exec('PRAGMA busy_timeout=3000')
  let server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
    const page = await browser.newPage({viewport:{width:390,height:800}})
    page.setDefaultTimeout(10000)
    const field = name => page.getByLabel(name, {exact:true})
    const button = name => page.getByRole('button', {name,exact:true})
    const dialog = page.getByRole('dialog', {name:'Feature settings'})
    const picker = page.getByTitle('Configure model and reasoning effort')
    const focusIs = locator => locator.evaluate(el => el === document.activeElement)
    await page.goto(server.url.href)
    await field('Project directory').waitFor()
    assert.ok(await focusIs(field('Project directory')))
    await field('Project source').selectOption('clone')
    await field('Repository URL').waitFor()
    await page.getByText(/Configure Git in System health to clone/).waitFor()
    assert.ok(await button('Clone project').isDisabled())
    await field('Project source').selectOption('new')
    assert.ok(await field('Initialize Git').isDisabled())
    assert.equal(await field('Repository URL').count(), 0)
    await field('Framework setup').selectOption('Spec Kit Lean')
    const readiness = page.locator('.readiness-card')
    await readiness.getByText('signed out', {exact:true}).waitFor()
    await readiness.getByText('Lean preset', {exact:true}).waitFor()
    const source = await page.getByRole('heading', {name:'Framework and agent'}).boundingBox()
    const checks = await readiness.boundingBox()
    assert.ok(checks.y > source.y && checks.x === (await page.locator('.registration-fields').boundingBox()).x)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
    await field('Project source').selectOption('existing')
    await field('Project directory').fill(project)
    await button('Register project').last().click()
    await page.setViewportSize({width:1280,height:900})
    await button('Settings').click()
    assert.equal(await field('Repository location').inputValue(), project)
    await field('Project name').fill('Renamed project')
    await button('Save project name').click()
    await page.getByText('Project name saved.').waitFor()
    await field('Model').selectOption('base')
    await field('Reasoning effort').selectOption('low')
    await field('Allow workspace edits').check()
    await button('Save agent settings').click()
    await page.getByText('Project agent settings saved.').waitFor()
    const [registered] = store.projects()
    const {id} = registered
    const one = 'specdd:one', two = 'specdd:two'
    assert.equal(registered.root, project)
    await button('Close dialog').click()
    await featureRow(page, one).click()
    await picker.filter({hasText:'base · low'}).waitFor()
    const workflow = field('Feature workflow version')
    async function alternativeVersion() {
      const current = await workflow.inputValue()
      const ids = await workflow.locator('option').evaluateAll(options => options.map(option => option.value))
      return ids.find(id => id !== current)
    }
    for (const launcher of [button('Feature settings'), picker, button('Workflow selection')]) {
      await launcher.click()
      await dialog.getByText(/Codex · Inherited/).waitFor()
      await field('Model').selectOption('other')
      await workflow.selectOption(await alternativeVersion())
      await page.keyboard.press('Escape')
      assert.ok(await focusIs(launcher))
      assert.equal(store.selections(id,one).override.model, '')
    }
    await picker.click()
    await field('Model').selectOption('other')
    await button('Save agent settings').click()
    await page.getByText('Feature model and reasoning saved.').waitFor()
    const before = await workflow.inputValue()
    const [target] = await workflow.selectOption(await alternativeVersion())
    assert.notEqual(target, before)
    await button('Preview workflow change').click()
    await button('Apply workflow change').waitFor()
    const chat = store.chats(id, one, 'Codex')[0]
    const held = store.beginTurn(id,chat.id,'In progress',{model:'other',effort:''},'','Read only')
    await button('Apply workflow change').click()
    await dialog.getByRole('alert').filter({hasText:'conversation is running'}).waitFor()
    assert.equal(store.selections(id,one).effective.model, 'other')
    await dialog.getByText('Feature model and reasoning saved.').waitFor()
    store.updateTurn(held, 'complete', 'Done', '')
    await button('Preview workflow change').click()
    await button('Apply workflow change').click()
    await page.getByText('Feature workflow updated.').waitFor()
    await page.keyboard.press('Escape')
    await picker.filter({hasText:'other · Native effort'}).waitFor()
    await featureRow(page, two).click()
    await picker.filter({hasText:'base · low'}).waitFor()
    await button('Workflow selection').click()
    assert.equal(await workflow.inputValue(), before)
    await page.keyboard.press('Escape')
    await button('Settings').click()
    await field('Default for new features').selectOption(target)
    await button('Preview workflow change').click()
    await button('Apply workflow change').click()
    await page.getByText('Default for future features updated.').waitFor()
    const port = server.url.port
    await server.stop()
    server = await startServer(metadata, port)
    await page.reload()
    await button('Switch project, Renamed project').waitFor()
    await featureRow(page, one).click()
    await picker.click()
    assert.equal(await workflow.inputValue(), target)
    await field('Model').selectOption('')
    await button('Save agent settings').click()
    await page.getByText('Feature model and reasoning saved.').waitFor()
    await page.keyboard.press('Escape')
    await picker.filter({hasText:'base · low'}).waitFor()
    await button('Settings').click()
    await field('Allow workspace edits').waitFor()
    assert.ok(await field('Allow workspace edits').isChecked())
    assert.equal(await field('Project name').inputValue(), 'Renamed project')
    assert.equal(await field('Default for new features').inputValue(), target)
    await field('Coding agent').selectOption('Claude Code')
    await button('Cancel agent change').click()
    assert.equal(store.project(id).agent, 'Codex')
    const turn = store.beginTurn(id,chat.id,'Test run',{model:'base',effort:'low'},'','Read only')
    await field('Coding agent').selectOption('Claude Code')
    await page.getByRole('checkbox',{name:/Switch to Claude Code/}).check()
    await button('Save agent settings').click()
    await page.getByRole('alert').filter({hasText:'conversation is running'}).waitFor()
    store.updateTurn(turn, 'complete', 'Finished', '')
    await button('Save agent settings').click()
    await page.getByText('Project agent settings saved.').waitFor()
    assert.equal(store.project(id).agent, 'Claude Code')
    assert.equal(store.project(id).writable, 0)
    assert.equal(store.history(chat.id).at(-1).reply, 'Finished')
    assert.equal(await fs.readFile(path.join(project,'one/feature.sdd'),'utf8'), 'Spec: one')
    await page.getByText('Set the Claude Code executable in System health.').waitFor()
  } finally { await browser?.close(); await server.stop(); store.db.close() }
})

test('new chats are named in the feature chat panel before switching conversations', { timeout: 60000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  const folder = 'specs/001-search'
  for (const dir of [metadata, path.join(project, '.specify/memory'), path.join(project, folder)])
    await fs.mkdir(dir, { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Principles')
  await fs.writeFile(path.join(project, folder, 'spec.md'), '# Search')
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const id = store.register(project, 'Naming project', 'Codex').id
  store.db.close()
  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 568 }]) {
      const phone = viewport.width === 390
      const scope = 'speckit:' + folder
      const page = await browser.newPage({ viewport, hasTouch: phone })
      page.setDefaultTimeout(8000)
      const button = name => page.getByRole('button', { name, exact: true })
      const navigation = button('Menu')
      const chats = page.locator('.chat-panel')
      const name = chats.getByRole('textbox', { name: 'New conversation name' })
      const add = button('New conversation')
      const draft = page.getByLabel('Message', { exact: true })
      const selected = page.locator('[data-chat][aria-current=true]')
      const focused = el => el === document.activeElement
      await page.goto(server.url.href)
      if (phone) await navigation.click()
      await featureRow(page, scope).click()
      await draft.fill('Keep this draft')
      const original = await selected.getAttribute('data-chat')
      await selected.click()
      const count = await chats.getByRole('option').count()
      await selected.press('Escape')
      await add.click()
      assert.ok(await name.evaluate(focused))
      assert.equal(await name.inputValue(), '')
      assert.equal(await page.locator('.chat-management').count(), 0)
      assert.ok(await chats.evaluate(el => el.scrollWidth <= el.clientWidth))
      await page.keyboard.type('   ')
      await page.keyboard.press('Enter')
      assert.ok(await name.evaluate(focused))
      await page.keyboard.type('Discard this')
      await add.click()
      assert.ok(await name.evaluate(focused))
      assert.equal(await name.inputValue(), '   Discard this')
      await page.keyboard.press('Escape')
      assert.ok(await add.evaluate(focused))
      assert.equal(await name.count(), 0)
      assert.equal(await selected.getAttribute('data-chat'), original)
      assert.equal(await draft.inputValue(), 'Keep this draft')
      await selected.click()
      assert.equal(await chats.getByRole('option').count(), count)
      await selected.press('Escape')

      await add.press('Enter')
      const title = phone ? 'Phone notes' : 'Desktop notes'
      await page.keyboard.type('  ' + title + '  ')
      await page.route('**/chats?scope=*', route => route.fulfill({ status: 409, json: { error: 'Try again' } }), { times: 1 })
      await page.keyboard.press('Enter')
      await chats.getByRole('alert').filter({ hasText: 'Try again' }).waitFor()
      assert.ok(await name.evaluate(focused))
      assert.equal(await name.inputValue(), '  ' + title + '  ')
      assert.equal(await draft.inputValue(), 'Keep this draft')
      await page.keyboard.press('Enter')
      const heading = page.getByRole('group', { name: title, exact: true })
      await heading.waitFor()
      assert.equal(await selected.innerText(), title)
      await page.reload()
      await heading.waitFor()
      const saved = await page.request.get(server.url.origin + '/api/projects/' + id + '/chats?scope=' + encodeURIComponent(scope))
      const rows = await saved.json()
      assert.equal(rows.length, count + 1)
      assert.equal(rows.find(row => row.title === title)?.id, await selected.getAttribute('data-chat'))
      await page.close()
    }
  } finally { await browser?.close(); await server.stop() }
})

test('Quiet reader keeps a rendered document and maps task headings back to the source', { timeout: 45000 }, async t => {
  const { tmp, project } = await fixture(t)
  const folder = 'specs/001-search'
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.mkdir(path.join(project, folder), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Principles')
  const tasks = [
    '# Tasks: Search tools',
    '[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)',
    'Checked items describe existing implementation. Source notes include [Example](example.md).',
    '## Phase 2: User Story 1 - Find results (Priority: P1)',
    '- [ ] T001 [US1] Search by name',
    '## Other requirements',
    'Keep **all** details.\n'.repeat(90),
  ].join('\r\n\r\n')
  const taskFile = path.join(project, folder, 'tasks.md')
  await fs.writeFile(taskFile, tasks)
  const server = await startServer(path.join(tmp, 'metadata'))
  const browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
  try {
    const page = await browser.newPage({ viewport: { width: 1650, height: 960 } })
    page.setDefaultTimeout(8000)
    await page.goto(server.url.href)
    await page.getByLabel('Project directory', { exact: true }).fill(project)
    await page.getByRole('button', { name: 'Register project', exact: true }).last().click()
    await featureRow(page, 'speckit:' + folder).click()
    const docs = page.getByRole('region', { name: 'Documents', exact: true })
    const button = name => docs.getByRole('button', { name, exact: true })
    const reader = docs.getByLabel('Rendered document')
    await reader.getByRole('heading', { name: 'Search tools', exact: true }).waitFor()
    for (const name of ['Preview', 'Edit source', 'Structured view', 'Review']) assert.equal(await button(name).count(), 0)
    assert.equal(await docs.locator('.doc-actions').count(), 0)
    const header = await docs.locator('.pane-heading').boundingBox()
    const strip = await docs.locator('.tabs').boundingBox()
    assert.ok(Math.abs(strip.y + strip.height / 2 - header.y - header.height / 2) <= 1)
    async function checkReaderWidth() {
      const viewport = await docs.locator('.doc-body').evaluate(el => el.clientWidth)
      const content = await reader.evaluate(el => el.clientWidth)
      assert.equal(content, viewport - 32, 'The preview fills the pane with 16px padding on each side')
      return content
    }
    const splitWidth = await checkReaderWidth()
    const divider = page.getByRole('separator', { name: 'Resize Workspace' })
    await divider.press('ArrowLeft')
    assert.ok(await checkReaderWidth() > splitWidth)
    await divider.press('ArrowRight')
    assert.ok(Math.abs(await checkReaderWidth() - splitWidth) <= 1)
    await reader.getByText('Source notes', { exact: true }).click()
    await reader.getByRole('link', { name: 'Example' }).waitFor()
    assert.equal(await reader.locator('.phase-priority').innerText(), 'P1')
    await reader.getByRole('checkbox').click()
    await reader.getByText('1 of 1 tasks complete').waitFor()
    assert.equal(await fs.readFile(taskFile, 'utf8'), tasks.replace('[ ]', '[x]'))
    await reader.getByText('Find results', { exact: true }).evaluate(el => {
      const range = new Range()
      range.selectNodeContents(el)
      window.getSelection().removeAllRanges()
      window.getSelection().addRange(range)
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
    })
    await button('Comment').click()
    assert.equal(await docs.locator('.inline-comment blockquote').innerText(), 'Find results')
    await page.keyboard.press('Escape')
    await page.setViewportSize({ width: 390, height: 568 })
    await page.locator('.sidebar').waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Documents' }).click()
    await reader.getByText('Keep', { exact: true }).first().waitFor()
    await checkReaderWidth()
    assert.ok(await docs.locator('.doc-body').evaluate(el => el.scrollWidth <= el.clientWidth))
    await docs.locator('.doc-body').evaluate(el => { el.scrollTop = 220 })
    const scroll = await docs.locator('.doc-body').evaluate(el => el.scrollTop)
    assert.ok(scroll > 0)
    await reader.getByText('Keep', { exact: true }).nth(4).selectText()
    await button('Comment').click()
    await docs.locator('.inline-comment').waitFor()
    await page.keyboard.press('Escape')
    assert.equal(await docs.locator('.doc-body').evaluate(el => el.scrollTop), scroll)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 390)
  } finally {
    await browser.close()
    await server.stop()
  }
})

test('Quiet reader stacks Spec Kit stories and shares the task layout with plans', { timeout: 45000 }, async t => {
  const { tmp, project } = await fixture(t)
  const folder = 'specs/002-workspace-layout'
  const spec = [
    '# Feature Specification: Search tools',
    '**Feature Branch** `002-workspace-layout` · **Status** Draft',
    '## Overview', 'Keep **all** results accessible.',
    '## User Scenarios & Testing',
    '### User Story 1 - Find results (Priority: P1)',
    'As a reader, I want to find documents.',
    '**Why this priority** Search comes first.',
    '**Independent Test** Look for an existing file.',
    '#### Acceptance Scenarios',
    '1. **Given** saved documents, **When** I search by `name`, **Then** matching files appear.\r\n' +
    '2. **Given** no results, **When** I search for <missing>, **Then** I see [help](help.md).',
    '#### Extra context', 'A custom table or note.',
    '### User Story 2 - Read results (Priority: P2)',
    'As a reader, I want a preview.',
    '**Acceptance Scenarios**:', '1. The preview opens.\r\n   - Keep this nested detail.',
    'Unrelated paragraph after the list.',
    '### Edge Cases', 'Keep custom content visible.',
    '## Requirements', '### Functional Requirements', '- **FR-001** Preserve `paths`.',
  ].join('\r\n\r\n')
  const plan = [
    '# Implementation Plan: Search tools', '**Branch** `002-workspace-layout`',
    '## Summary', 'Use the index.', '## Technical Context', '- **Runtime** Node.js',
    '## Project Structure', '[Search](search.ts) · [Reader](reader.ts)',
    '## Implementation sequence', '### 1. Find results', 'Read the index.',
    '### 2. Read results', 'Show the file.', '## Verification', 'Check the preview.',
  ].join('\n\n')
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.mkdir(path.join(project, folder), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Principles')
  await fs.writeFile(path.join(project, folder, 'spec.md'), spec)
  await fs.writeFile(path.join(project, folder, 'plan.md'), plan)
  const server = await startServer(path.join(tmp, 'metadata'))
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 } })
    page.setDefaultTimeout(7000)
    await page.goto(server.url.href)
    await page.getByLabel('Project directory', { exact: true }).fill(project)
    await page.getByRole('button', { name: 'Register project', exact: true }).last().click()
    await featureRow(page, 'speckit:' + folder).click()
    const docs = page.getByRole('region', { name: 'Documents', exact: true })
    const reader = docs.getByLabel('Rendered document')
    const tab = name => docs.locator('.tabs').getByRole('button', { name, exact: true })
    async function checkQuote(text) {
      await reader.getByText(text, { exact: true }).first().evaluate(el => {
        const range = new Range()
        range.selectNodeContents(el)
        window.getSelection().removeAllRanges()
        window.getSelection().addRange(range)
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }))
      })
      await docs.getByRole('button', { name: 'Comment', exact: true }).click()
      assert.equal(await docs.locator('.inline-comment blockquote').innerText(), text)
      await page.keyboard.press('Escape')
    }
    await tab('Specification').click()
    await reader.getByText('2 user stories · 3 acceptance scenarios').waitFor()
    assert.deepEqual(await reader.locator('.story .panel-heading .phase-priority').allTextContents(), ['P1', 'P2'])
    assert.equal(await reader.locator('.source-notes[open]').count(), 0)
    await reader.locator('.source-notes summary').click()
    await reader.getByText('Feature Branch').waitFor()
    await checkQuote('Find results')
    await checkQuote('P1')
    const toggles = reader.locator('.scenario-list > summary')
    assert.equal(await reader.locator('.scenario:visible').count(), 0)
    await toggles.first().press('Enter')
    assert.equal(await reader.locator('.scenario:visible').count(), 2)
    assert.equal(await reader.locator('.scenario-steps:visible').count(), 1)
    await checkQuote('matching files appear.')
    await reader.locator('.scenario > summary').nth(1).press('Space')
    await reader.getByRole('link', { name: 'help' }).waitFor()
    assert.equal(await reader.locator('missing').count(), 0)
    await toggles.last().click()
    await reader.getByText('Keep this nested detail.').waitFor()
    await toggles.first().click()
    await reader.getByText('Unrelated paragraph after the list.').waitFor()
    await reader.getByText('Keep custom content visible.').waitFor()
    await page.setViewportSize({ width: 390, height: 568 })
    await page.getByRole('button', { name: 'Documents', exact: true }).click()
    await toggles.first().click()
    await reader.getByRole('link', { name: 'help' }).waitFor()
    assert.ok(await docs.locator('.doc-body').evaluate(el => el.scrollWidth <= el.clientWidth))
    await tab('Plan').click()
    await reader.getByText('2 implementation steps · 2 project files').waitFor()
    await reader.getByRole('heading', { name: 'Search tools', exact: true }).waitFor()
    assert.deepEqual(await reader.locator('.phase-label').allTextContents(),
      ['Section 1','Section 2','Section 3','Step 1','Step 2','Section 4'])
    await checkQuote('Read results')
    assert.ok(await docs.locator('.doc-body').evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.equal(await fs.readFile(path.join(project, folder, 'spec.md'), 'utf8'), spec)
    assert.equal(await fs.readFile(path.join(project, folder, 'plan.md'), 'utf8'), plan)
  } finally { await browser?.close(); await server.stop() }
})

test('feature selection scopes chats and preview checkboxes update only native task lines', { timeout: 45000 }, async t => {
  const { tmp, project } = await fixture(t)
  const feature = 'specs/001-search'
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Constitution')
  await fs.mkdir(path.join(project, feature), { recursive: true })
  const taskFile = path.join(project, feature, 'tasks.md')
  const tasks = '# Tasks\r\n- [ ] Verify results\r\n\r\n~~~text\r\n- [ ] Example\r\n~~~\r\n'
  await fs.writeFile(taskFile, tasks)
  const server = await startServer(path.join(tmp, 'metadata'))
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    await page.goto(server.url.href)
    await page.getByLabel('Project directory', { exact: true }).fill(project)
    await page.getByRole('button', { name: 'Register project', exact: true }).last().click()
    await featureRow(page, 'speckit:' + feature).click()
    const checkbox = page.getByRole('checkbox', { name: 'Verify results' })
    await checkbox.click()
    await page.waitForFunction(() => document.querySelector('.markdown input')?.checked)
    assert.equal(await fs.readFile(taskFile, 'utf8'), tasks.replace('[ ] Verify', '[x] Verify'))
    assert.equal(await page.getByRole('checkbox').count(), 1)
    await page.getByRole('button', { name: 'Reviews', exact: true }).click()
    await page.getByRole('button', { name: 'Manage conversations' }).click()
    await page.getByRole('button', { name: 'New chat' }).click()
    await page.keyboard.type('Feature review')
    await page.getByRole('button', { name: 'Create conversation', exact: true }).click()
    await page.getByRole('group', { name: 'Feature review' }).waitFor({ state: 'attached' })
    const first = await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat')
    const projectChat = await openProjectChat(page)
    await page.getByRole('button', { name: 'New project conversation', exact: true }).click()
    await page.keyboard.type('Project planning')
    await page.keyboard.press('Enter')
    await projectChat.filter({hasText:'Project planning'}).waitFor()
    assert.notEqual(await projectChat.getAttribute('value'), first)
    await page.getByRole('button', { name: 'Close project chat' }).click()
    await page.getByRole('group', { name: 'Feature review' }).waitFor({ state: 'attached' })
    assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'), first)
    await page.getByRole('button', { name: 'Manage conversations' }).click()
    await page.getByRole('button', { name: 'Edit conversation' }).click()
    await page.getByLabel('Conversation title').fill('Search review')
    await page.getByRole('textbox', { name: 'Workflow stage', exact: true }).fill('Plan')
    await page.getByRole('button', { name: 'Save conversation' }).click()
    await page.getByRole('group', { name: 'Search review', exact: true }).waitFor({ state: 'attached' })
    await page.getByRole('button', { name: 'Archive chat' }).click()
    await page.getByText('Archived conversation', { exact: true }).waitFor()
    assert.equal(await page.locator('.guided-actions').count(), 0)
    assert.equal(await page.getByRole('button', { name: 'Send to Codex' }).count(), 0)
    await page.getByRole('button', { name: 'Restore chat' }).click()
    await page.getByRole('button', { name: 'Send to Codex' }).waitFor()
    for (const file of ['spec', 'plan', 'research', 'data-model', 'quickstart'])
      await fs.writeFile(path.join(project, feature, file + '.md'), '# ' + file)
    const skill = path.join(project, '.agents/skills/speckit-implement')
    await fs.mkdir(skill, { recursive: true })
    await fs.writeFile(path.join(skill, 'SKILL.md'), '# Implement')
    await fs.appendFile(taskFile, '- [ ] Verify launch\r\n')
    await page.reload()
    const resume = page.getByRole('button', { name: 'Resume implementation', exact: true })
    await resume.waitFor()
    await fs.appendFile(path.join(project, feature, 'quickstart.md'), '\nLaunch verified on first host.')
    await page.reload()
    await resume.click()
    assert.match(await page.getByRole('textbox', { name: 'Message', exact: true }).inputValue(), /^\$speckit-implement\b/)
    assert.equal(await fs.readFile(taskFile, 'utf8'), tasks.replace('[ ] Verify', '[x] Verify') + '- [ ] Verify launch\r\n')
  } finally {
    await browser?.close()
    await server.stop()
  }
})


test('live API preserves feature history and overrides across restart and a confirmed agent switch', {
  skip: process.env.SPEC_MANAGER_TEST_M3 !== '1', timeout: 180000,
}, async t => {
  const { tmp, project } = await fixture(t)
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Constitution')
  for (const name of ['001-first', '002-second']) {
    await fs.mkdir(path.join(project, 'specs', name), { recursive: true })
    await fs.writeFile(path.join(project, 'specs', name, 'spec.md'), '# ' + name)
  }
  const metadata = path.join(tmp, 'metadata')
  let server = await startServer(metadata)
  let browser
  try {
    const req = async (url, method = 'GET', data) => {
      const r = await fetch(server.url.origin + url, {
        method, headers: data ? { 'Content-Type': 'application/json' } : {}, body: data && JSON.stringify(data),
      })
      return { status: r.status, data: await r.json() }
    }
    const registered = await req('/api/projects', 'POST', { root: project })
    const base = '/api/projects/' + registered.data.id
    const first = 'speckit:specs/001-first'
    const second = 'speckit:specs/002-second'
    await req(base + '/workspace')
    const defaults = await req(base + '/chats?scope=' + first)
    assert.deepEqual(defaults.data.map(c => c.title), ['General'])
    const one = defaults.data[0].id
    const two = (await req(base + '/chats?scope=' + first, 'POST', { title: 'Other topic' })).data.id
    const settings = (agent, scope = '') => base + '/agent-settings?' + new URLSearchParams({ agent, scope })
    const codex = await req(settings('Codex', first))
    const model = codex.data.models.find(m => m.efforts.includes('low'))
    assert.ok(model, 'Codex reported a selectable model with low reasoning')
    const selected = { expectedAgent: 'Codex', model: model.id, effort: 'low', writable: false }
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    await page.goto(server.url.href)
    await featureRow(page, first).click()
    await page.getByRole('button',{name:'Feature settings'}).click()
    await page.getByLabel('Model',{exact:true}).selectOption(selected.model)
    await page.getByLabel('Reasoning effort',{exact:true}).selectOption(selected.effort)
    await page.getByRole('button',{name:'Save agent settings'}).click()
    await page.getByText('Feature model and reasoning saved.').waitFor()
    await page.keyboard.press('Escape')
    await page.getByRole('dialog').waitFor({state:'hidden'})
    assert.deepEqual((await req(settings('Codex', first) + '&effective=1')).data,{model:model.id,effort:'low'})
    assert.equal((await req(settings('Codex', second) + '&effective=1')).data.model, '')
    const chat = id => base + '/chats/' + id
    assert.equal((await req(chat(one), 'PATCH', { title: 'Review', stage: 'Plan', archived: false })).status, 200)
    const prompt = 'Reply with just OK. Do not use any tools.'
    const run = async (id, text = prompt) => {
      const started = await req(chat(id) + '/turns', 'POST', { prompt: text })
      assert.equal(started.status, 202, JSON.stringify(started.data))
      return started.data.id
    }
    const completed = async (id, turnId) => {
      const deadline = Date.now() + 45000
      while (Date.now() < deadline) {
        const item = (await req(chat(id))).data.find(t => t.id === turnId)
        if (item?.status !== 'running') return item
        await new Promise(resolve => setTimeout(resolve, 200))
      }
      throw new Error('Agent did not finish within 45 seconds')
    }
    const turn = await run(one)
    const change = { expectedAgent: 'Codex', model: '', effort: '', writable: false, confirmed: true }
    assert.equal((await req(settings('Devin CLI'), 'PUT', change)).status, 409)
    assert.equal((await req(base + '/document?path=spec.md', 'PUT', { content: 'busy', revision: null })).status, 409)
    const result = await completed(one, turn)
    assert.equal(result.status, 'complete', result.detail)
    assert.equal(result.model, model.id)
    assert.equal(result.effort, 'low')
    assert.equal(result.stage, 'Plan')
    const next = await completed(two, await run(two, 'Reply with just SECOND. Do not use tools.'))
    assert.equal(next.status, 'complete', next.detail)
    const port = server.url.port
    await server.stop()
    server = await startServer(metadata, port)
    assert.deepEqual((await req(chat(one))).data.map(t => t.id), [turn])
    assert.deepEqual((await req(chat(two))).data.map(t => t.id), [next.id])
    assert.equal((await req(settings('Devin CLI'), 'PUT', { ...change, confirmed: false })).status, 409)
    await page.goto(server.url.href)
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    await page.getByLabel('Coding agent').selectOption('Devin CLI')
    await page.getByRole('checkbox', { name: /Switch to Devin CLI/ }).check()
    await page.getByRole('button', { name: 'Save agent settings' }).click()
    await page.getByText('Project agent settings saved.').waitFor()
    await page.getByRole('button',{name:'Close dialog',exact:true}).click()
    await page.locator('.framework-label[title*="Devin CLI"]').waitFor()
    await page.getByRole('button', { name: 'Settings', exact: true }).click()
    const devinModel = page.getByLabel('Model',{exact:true})
    await devinModel.waitFor()
    assert.ok(await devinModel.locator('option').count() > 1,'Expected the real Devin variant catalog')
    await devinModel.selectOption({index:1})
    assert.equal(await page.getByLabel('Reasoning effort',{exact:true}).isDisabled(),true)
    await page.getByRole('button',{name:'Close dialog',exact:true}).click()
    assert.equal((await req(settings('Devin CLI', first) + '&effective=1')).data.model, '')
    await req(base + '/workspace')
    const chats = (await req(base + '/chats?scope=' + first)).data
    assert.ok(chats.some(c => c.id === one && c.agent === 'Codex'))
    const fresh = chats.find(c => c.agent === 'Devin CLI')
    assert.ok(fresh && fresh.id !== one)
    assert.equal((await req(chat(one) + '/turns', 'POST', { prompt })).status, 409)
    const devin = await completed(fresh.id, await run(fresh.id))
    assert.equal(devin.status, 'complete', devin.detail)
    assert.match(devin.reply, /OK/i)
    assert.equal((await req(base + '/document?path=specs/001-first/spec.md')).data.content, '# 001-first')
    assert.equal((await req(settings('Claude Code'), 'PUT', { ...change, expectedAgent: 'Devin CLI' })).status, 200)
    const claude = (await req(base + '/chats', 'POST', { title: 'Claude check' })).data
    const reply = await completed(claude.id, await run(claude.id))
    if (reply.status === 'complete') assert.match(reply.reply, /OK/i)
    else assert.match(reply.detail, /Claude sign-in is required/)
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('system health reports live tools and saved overrides survive restart', { timeout: 90000 }, async t => {
  const { tmp } = await fixture(t)
  const data = path.join(tmp, 'metadata')
  let server = await startServer(data)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    async function openHealth() {
      await page.goto(server.url.href)
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByRole('button', { name: 'System health' }).click()
      await page.getByLabel('Framework to check').selectOption('SpecDD')
      await page.getByRole('heading', { name: 'Required tools' }).waitFor()
    }
    await openHealth()
    const node = page.locator('details').filter({ has: page.getByText('Node.js', { exact: true }) })
    await node.locator('summary').click()
    const input = page.getByLabel('Node.js executable override')
    if (process.env.SPEC_MANAGER_TEST_OLD_NODE) {
      await input.fill(process.env.SPEC_MANAGER_TEST_OLD_NODE)
      await page.getByRole('button', { name: 'Save paths and check' }).click()
      await node.locator('summary').getByText('Update required').waitFor()
      await node.getByText('Minimum version 22.0').waitFor()
    }
    const missing = path.join(tmp, 'missing', path.basename(process.execPath))
    await input.fill(missing)
    await page.getByRole('button', { name: 'Save paths and check' }).click()
    await node.locator('summary').getByText('Missing').waitFor()
    await server.stop()
    server = await startServer(data)
    await openHealth()
    await node.locator('summary').click()
    assert.equal(await input.inputValue(), missing)
    await input.fill('')
    await page.getByRole('button', { name: 'Save paths and check' }).click()
    await node.locator('summary').getByText('Available').waitFor()
    assert.ok((await node.locator('code').textContent()).length > 0)
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test(
  'register, edit, handle external changes and reopen after a server restart',
  { timeout: 90000 },
  async (t) => {
    const { tmp, project } = await fixture(t)
    const data = path.join(tmp, 'metadata')
    let server = await startServer(data)
    let browser
    try {
      browser = await chromium.launch({
        headless: true,
        executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined,
      })
      const page = await browser.newPage({
        viewport: { width: 1360, height: 850 },
      })
      const errors = []
      page.on('pageerror', (e) => errors.push(e.message))
      await page.goto(server.url.href)
      await page.getByLabel('Project directory', { exact: true }).fill(project)
      await page
        .getByRole('button', { name: 'Register project', exact: true })
        .last()
        .click()
      await page
        .getByRole('heading', { name: 'Original', exact: true })
        .waitFor()
      await page.getByRole('button', { name: 'Edit file' }).click()
      await page.getByLabel('Document source').fill('# Saved in browser\n')
      await page.getByRole('button', { name: 'Save changes' }).click()
      await page.getByRole('heading', { name: 'Saved in browser' }).waitFor()
      const file = path.join(project, 'spec.md')
      assert.equal(await fs.readFile(file, 'utf8'), '# Saved in browser\r\n')
      await fs.writeFile(file, '# External refresh\n')
      await page.getByRole('heading', { name: 'External refresh' }).waitFor()
      await page.getByRole('button', { name: 'Edit file' }).click()
      await page.getByLabel('Document source').fill('# My unsaved draft')
      await fs.writeFile(file, '# Another edit')
      await page.getByRole('button', { name: 'View disk version' }).click()
      assert.equal(
        await page.locator('.notice pre').textContent(),
        '# Another edit',
      )
      assert.equal(
        await page.getByLabel('Document source').inputValue(),
        '# My unsaved draft',
      )
      await page
        .getByRole('button', { name: 'Keep draft against this version' })
        .click()
      await page.getByRole('button', { name: 'Save changes' }).click()
      await page.getByRole('heading', { name: 'My unsaved draft' }).waitFor()
      assert.equal(await fs.readFile(file, 'utf8'), '# My unsaved draft')
      await page.getByRole('button', { name: 'New document' }).click()
      await page.getByLabel('Repository-relative path').fill('second.sdd')
      await page.getByRole('button', { name: 'Create document' }).click()
      await page.locator('.path').filter({ hasText: 'second.sdd' }).waitFor()
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByLabel('Appearance').selectOption('light')
      await page.getByRole('button', { name: 'Save settings' }).click()
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === 'light',
      )
      const port = server.url.port
      await server.stop()
      server = await startServer(data, port)
      await page.reload()
      await page.locator('.path').filter({ hasText: 'second.sdd' }).waitFor()
      await page.getByRole('heading', { name: 'Project with spaces' }).waitFor()
      await page.waitForFunction(
        () => document.documentElement.dataset.theme === 'light',
      )
      await fs.rename(
        path.join(project, 'second.sdd'),
        path.join(project, 'renamed.sdd'),
      )
      await page.getByText('The file was moved or deleted on disk.').waitFor()
      await page
        .locator('.tabs')
        .getByRole('button', { name: 'renamed.sdd' })
        .click()
      await fs.unlink(path.join(project, 'renamed.sdd'))
      await page.getByText('The file was moved or deleted on disk.').waitFor()
      assert.equal(await page.getByRole('region', { name: 'Documents', exact: true }).count(), 1)
      assert.equal(await page.getByRole('button', { name: 'Documents panel' }).count(), 0)
      const divider = page.getByRole('separator').first()
      const sidebar = page.getByRole('region', { name: 'Navigation' })
      const oldWidth = (await sidebar.boundingBox()).width
      await divider.press('ArrowRight')
      assert.ok((await sidebar.boundingBox()).width > oldWidth)
      assert.deepEqual(errors, [])
    } finally {
      await browser?.close()
      await server.stop()
    }
  },
)

test('native Lean onboarding and feature form, SpecDD chat creation and durable feature identity', {
  skip: !process.env.SPEC_MANAGER_M4_EXAMPLE, timeout: 360000,
}, async t => {
  const { tmp } = await fixture(t)
  const lean = path.join(tmp, 'Lean workspace')
  const specdd = path.join(tmp, 'SpecDD example')
  await fs.mkdir(lean)
  execFileSync('git', ['init', '--quiet'], { cwd: lean })
  await fs.cp(process.env.SPEC_MANAGER_M4_EXAMPLE, specdd, { recursive: true, filter: p => path.basename(p) !== '.git' })
  const data = path.join(tmp, 'metadata')
  let server = await startServer(data)
  let browser
  try {
    async function request(route, method = 'GET', body) {
      const res = await fetch(server.url.origin + route, { method, headers: body && { 'Content-Type': 'application/json' }, body: body && JSON.stringify(body) })
      const result = await res.json()
      assert.ok(res.ok, route + ' ' + JSON.stringify(result))
      return result
    }
    const state = await request('/api/state')
    if (process.env.SPEC_MANAGER_M4_SPEC_DD_CLI) await request('/api/environment/paths', 'PUT', { specdd: process.env.SPEC_MANAGER_M4_SPEC_DD_CLI })
    await request('/api/settings', 'PUT', { ...state.settings, agent: 'Devin CLI' })
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    await page.goto(server.url.href)
    async function register(root, framework = '') {
      await page.getByLabel('Project directory', { exact: true }).fill(root)
      if (framework) await page.getByLabel('Framework setup', { exact: true }).selectOption(framework)
      await page.getByRole('button', { name: 'Register project', exact: true }).last().click()
      if (framework) {
        const dialog = page.getByRole('dialog', { name: 'Framework setup' })
        await dialog.getByRole('button', { name: 'Approve and run setup' }).click()
        await dialog.getByRole('status').filter({ hasText: 'Verified' }).waitFor({ timeout: 120000 })
        await dialog.getByRole('button', { name: 'Close dialog' }).click()
      }
      await page.getByRole('button', { name: 'Settings', exact: true }).click()
      await page.getByLabel('Allow workspace edits').check()
      await page.getByRole('button', { name: 'Save agent settings' }).click()
      await page.getByText('Project agent settings saved.').waitFor()
      await page.getByRole('button',{name:'Close dialog',exact:true}).click()
      const projects = (await request('/api/state')).projects
      return '/api/projects/' + projects.find(p => p.root === root).id
    }
    async function awaitArtifact(base, relative, root) {
      const chat = await page.locator('#project-chat [role=combobox]:enabled').getAttribute('value')
      const deadline = Date.now() + 90000
      let turn
      while (Date.now() < deadline) {
        turn = (await request(base + '/chats/' + chat)).at(-1)
        if (turn?.requests?.length) await answerPermission(page,turn.requests[0])
        if (turn && turn.status !== 'running') break
        await new Promise(resolve => setTimeout(resolve, 300))
      }
      assert.equal(turn?.status, 'complete', JSON.stringify(turn))
      const workspace = await request(base + '/workspace')
      const matches = workspace.frameworks.flatMap(f => f.features).filter(f => f.documents.includes(relative))
      assert.equal(matches.length, 1, JSON.stringify({ reply: turn.reply, detail: turn.detail, path: relative }))
      const feat = matches[0]
      const conv = await request(base + '/chats?scope=' + encodeURIComponent(feat.key))
      assert.deepEqual(conv.map(c => c.title), ['General'])
      return { key: feat.key, chat: conv[0].id, source: await fs.readFile(path.join(root, relative), 'utf8') }
    }
    const kitBase = await register(lean, 'Spec Kit Lean')
    const kit = (await request(kitBase + '/workspace')).frameworks[0]
    assert.equal(kit.name, 'Spec Kit Lean')
    assert.ok(kit.actions.find(a => a.id === 'specify').document.startsWith('.devin/'))
    assert.ok(!kit.templates.some(t => t.document === '.specify/templates/spec-template.md'))
    await page.getByRole('button', { name: 'New feature', exact: true }).click()
    await page.getByLabel('Feature name').fill('Saved filters')
    await page.getByLabel('Feature description').fill('Specify how a user saves a named search filter. Use native file editing tools, without shell commands. The requested directory is specs/saved-filters.')
    const kitPath = 'specs/saved-filters/spec.md'
    await page.getByLabel('New specification path').fill(kitPath)
    await page.getByRole('button', { name: 'Create feature' }).click()
    const one = await awaitArtifact(kitBase, kitPath, lean)
    assert.match(one.source, /filter/i)
    execFileSync('git', ['switch', '-c', 'acceptance/filters'], { cwd: lean })
    assert.equal((await request(kitBase + '/workspace')).branch, 'acceptance/filters')
    await chooseProject(page, 'Register another project')
    const sddBase = await register(specdd)
    await featureRow(page, 'specdd:src/services').click()
    await page.getByRole('button', { name: 'Search documents' }).click()
    await page.locator('.file-row').filter({ hasText: 'storage.sdd' }).click()
    await page.getByRole('heading', { name: 'Owns', exact: true }).waitFor()
    assert.equal(await page.getByRole('button', { name: 'Structured view' }).count(), 0)
    const projectChat = await openProjectChat(page)
    await page.getByRole('button', { name: 'New project conversation', exact: true }).click()
    await page.keyboard.type('Label specification')
    await page.keyboard.press('Enter')
    await projectChat.filter({hasText:'Label specification'}).waitFor()
    const message = page.getByLabel('Project message', { exact: true })
    await message.fill('/specdd.c')
    await page.getByRole('button', { name: '/specdd.create', exact: true }).click()
    assert.equal(await message.inputValue(), '/specdd.create ')
    const sddPath = 'src/services/label.sdd'
    await message.fill('Create a new feature for todo labels. Write only the new native specification src/services/label.sdd describing how labels are normalized. Use native file editing tools without shell commands. Do not implement it.')
    await page.locator('#project-chat').getByRole('button', { name: 'Send to Devin CLI' }).click()
    await page.locator('#project-chat .turn').waitFor()
    const two = await awaitArtifact(sddBase, sddPath, specdd)
    assert.match(two.source, /^Spec:/m)
    await featureRow(page, two.key).click()
    await page.getByRole('button', { name: 'Feature details' }).click()
    const dialog = page.getByRole('dialog', { name: 'Feature details' })
    await dialog.getByLabel('Associated branch').fill('labels')
    await dialog.getByLabel('src/models/todo.sdd', { exact: true }).check()
    await dialog.getByRole('button', { name: 'Save feature details' }).click()
    await dialog.waitFor({ state: 'hidden' })
    const port = server.url.port
    await server.stop()
    server = await startServer(data, port)
    for (const [base, relative, original] of [[kitBase, kitPath, one], [sddBase, sddPath, two]]) {
      const matches = (await request(base + '/workspace')).frameworks.flatMap(f => f.features).filter(f => f.documents.includes(relative))
      assert.deepEqual(matches.map(f => f.key), [original.key])
      if (original === two) {
        assert.deepEqual(matches[0].linked, ['src/models/todo.sdd'])
        assert.equal(matches[0].branch, 'labels')
      }
      const chats = await request(base + '/chats?scope=' + encodeURIComponent(original.key))
      assert.deepEqual(chats.map(c => c.id), [original.chat])
    }
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('scoped navigation follows a live turn, its native question and changed document across restart', { timeout: 90000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  const other = path.join(tmp, 'Second project')
  const first = 'specs/001-search', second = 'specs/002-sort'
  const changedPath = first + '/plan.md'
  for (const folder of [metadata, other, ...[first, second, '.specify/memory', '.claude/commands'].map(p => path.join(project, p))])
    await fs.mkdir(folder, { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Project principles')
  await fs.writeFile(path.join(project, '.claude/commands/speckit.plan.md'), 'Plan the feature.')
  await fs.writeFile(path.join(project, first, 'spec.md'), '# Search requirements')
  await fs.writeFile(path.join(project, second, 'spec.md'), '# Sort requirements')
  await fs.writeFile(path.join(other, 'spec.md'), '# Second repository')
  const win = process.platform === 'win32'
  const executable = path.join(tmp, win ? 'claude.cmd' : 'claude')
  const script = win ? path.join(tmp, 'node_modules/@anthropic-ai/claude-code/cli.js') : executable
  await fs.mkdir(path.dirname(script), { recursive: true })
  if (win) await fs.writeFile(executable, '')
  await fs.writeFile(script, `#!/usr/bin/env node
const fs = require('node:fs')
if (!process.argv.includes('-p')) process.exit(0)
const emit = frame => console.log(JSON.stringify(frame))
const file = ${JSON.stringify(changedPath)}
let received = 0
require('node:readline').createInterface({ input: process.stdin }).on('line', line => {
  const frame = JSON.parse(line)
  if (frame.type === 'user') {
    fs.appendFileSync('runs.jsonl', JSON.stringify(frame.message.content) + '\\n')
    if (++received > 1) {
      emit({type:'stream_event',event:{delta:{type:'text_delta',text:'Received correction ' + (received - 1)}}})
      return
    }
    emit({type:'stream_event',event:{delta:{type:'text_delta',text:'Checking the plan.'}}})
    emit({type:'assistant',message:{content:[{type:'tool_use',id:'read',name:'Read',input:{file_path:'specs/001-search/spec.md'}}]}})
    emit({type:'control_request',request_id:'q',request:{subtype:'can_use_tool',tool_name:'AskUserQuestion',
      input:{questions:[{header:'Plan question',question:'Include filters?',options:[{label:'Include'}]}]}}})
  } else if (frame.type === 'control_response') {
    emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:'read',content:'private contents'}]}})
    emit({type:'assistant',message:{content:[{type:'tool_use',name:'Write',id:'edit',input:{file_path:file}}]}})
    fs.writeFileSync(file, '# Filter implementation plan')
    emit({type:'user',message:{content:[{type:'tool_result',tool_use_id:'edit',content:'OK'}]}})
    emit({type:'result',subtype:'success',usage:{input_tokens:50,output_tokens:10}})
  }
})
`, { mode: 0o755 })
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const id = store.register(project, 'Search project', 'Claude Code').id
  store.register(other, 'Other project', 'Codex')
  store.setToolPaths({ claude: executable })
  store.configureAgent(id, '', 'Claude Code', 'Claude Code', { model: '', effort: '' }, true, false)
  const chat = store.createChat(id, 'speckit:' + first, 'Claude Code', 'Plan discussion')
  const sort = store.createChat(id, 'speckit:' + second, 'Claude Code', 'Sorting discussion')
  const general = store.createChat(id, '', 'Claude Code', 'Project decisions')
  const old = store.createChat(id, '', 'Codex', 'Earlier discussion')
  await projectWorkspace(store, id)
  store.saveFeatureComponents(id, chat.scope, ['API', 'UI'])
  for (const c of [sort, general, old]) {
    const turn = store.beginTurn(id, c.id, c.title, { model: '', effort: '' }, '', '')
    if (c === general) store.turnMetadata(turn, { model: '', effort: '' }, ['File · legacy.md', {path:'retired.md', operation:'deleted'}])
    store.updateTurn(turn, 'complete', c.title + ' reply', '')
  }
  store.db.close()
  let server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage({ viewport: {width: 1440, height: 900} })
    page.setDefaultTimeout(10000)
    const button = name => page.getByRole('button', { name, exact: true })
    const selected = page.locator('[data-chat][aria-current=true]')
    const draft = page.getByLabel('Message', {exact: true})
    const history = async () => (await fetch(server.url.origin + '/api/projects/' + id + '/chats/' + chat.id)).json()
    await page.goto(server.url.href)
    await chooseFeatureChat(page, chat.title)
    const searchRows = featureRow(page, chat.scope)
    const dots = searchRows.locator('.review-mark[data-status="Draft"]')
    const spinners = searchRows.getByRole('img', { name: 'Chat in progress · Draft' })
    assert.equal(await dots.count(), 2)
    await draft.fill('Include empty queries.')
    await button('Commands').click()
    await button('/speckit.plan').click()
    assert.equal(await draft.inputValue(), '/speckit.plan Include empty queries.')
    await draft.fill((await draft.inputValue()) + ' Check filters.')
    assert.deepEqual(await history(), [])
    await assert.rejects(fs.access(path.join(project, 'runs.jsonl')), {code: 'ENOENT'})
    await draft.press('Enter')
    await draft.press('Enter')
    await page.getByText('Checking the plan.', { exact: true }).waitFor()
    await button('Include').waitFor()
    const activity = page.locator('.turn-activity')
    await activity.locator('[data-state=running]').filter({hasText:'Read file specs/001-search/spec.md'}).waitFor()
    await activity.getByText('Waiting for your response').waitFor()
    await spinners.nth(1).waitFor()
    assert.equal(await dots.count(), 0)
    assert.equal(await page.locator('.feature-chat-spinner').count(), 2)
    assert.match(await searchRows.first().getAttribute('title'), /Draft · Chat in progress/)
    const animation = () => spinners.first().evaluate(el => getComputedStyle(el).animationName)
    assert.equal(await animation(), 'activity-spin')
    await page.emulateMedia({ reducedMotion:'reduce' })
    assert.equal(await animation(), 'none')
    await page.emulateMedia({ reducedMotion:'no-preference' })
    const warning = page.locator('.composer').getByRole('status').filter({hasText: 'over 15 minutes'})
    assert.equal(await warning.count(), 0)
    const startedAt = Date.parse((await history())[0].startedAt)
    await page.clock.setFixedTime(new Date(startedAt + 16 * 60 * 1000))
    await warning.waitFor()
    assert.ok(await button('Cancel turn').isEnabled())
    const send = button('Send to Claude Code')
    assert.ok(await send.isDisabled())
    const sent = []
    page.on('request', req => { if (req.url().endsWith('/follow-up')) sent.push(req.postDataJSON()) })
    await draft.fill('Keep the current tests.')
    for (const key of ['Control+Enter', 'Meta+Enter', 'Alt+Enter']) await draft.press(key)
    for (const options of [{repeat:true}, {isComposing:true}])
      await draft.dispatchEvent('keydown', {key:'Enter', ...options})
    await draft.fill('Keep the current tests.')
    await draft.press('Shift+Enter')
    await draft.pressSequentially('Include edge cases.')
    const correction = 'Keep the current tests.\nInclude edge cases.'
    assert.equal(await draft.inputValue(), correction)
    assert.deepEqual(sent, [])
    await page.route('**/chats/' + chat.id + '/follow-up', route => route.fulfill({
      status:409, json:{ error:'This turn is no longer active here.' },
    }), {times:1})
    await draft.press('Enter')
    await page.getByRole('alert').filter({hasText:'no longer active'}).waitFor()
    assert.equal(await draft.inputValue(), correction)
    await draft.press('Enter')
    await page.getByText('Received correction 1', {exact:true}).waitFor()
    assert.equal(await draft.inputValue(), '')
    await draft.fill('Keep it short.')
    await send.click()
    await page.getByText('Received correction 2', {exact:true}).waitFor()
    assert.deepEqual(sent.map(m => m.prompt), [correction, correction, 'Keep it short.'])
    assert.ok(sent.every(m => m.turn === sent[0].turn))
    assert.equal((await history()).length, 1)
    assert.equal((await history())[0].status, 'running')
    assert.ok(await button('Include').isEnabled())
    assert.ok(await button('Cancel turn').isEnabled())
    let release, started
    const gate = new Promise(resolve => { release = resolve })
    const pending = new Promise(resolve => { started = resolve })
    await page.route('**/chats/' + sort.id, async route => {
      const response = await route.fetch()
      started()
      await gate
      await route.fulfill({response})
    }, {times: 1})
    await featureRow(page, 'speckit:' + second).click()
    await pending
    await page.getByRole('heading', {name: 'Sort requirements'}).waitFor()
    assert.equal(await spinners.count(), 2)
    assert.equal(await featureRow(page, sort.scope).locator('.review-mark').count(), 1)
    const projectChat = await openProjectChat(page)
    await projectChat.click()
    await page.getByRole('option',{name:general.title}).click()
    await page.getByText('Project decisions reply', {exact: true}).waitFor()
    assert.equal(await spinners.count(), 2)
    assert.equal(await warning.count(), 0)
    release()
    await page.getByRole('heading', {name: 'Sort requirements'}).waitFor()
    assert.equal(await projectChat.getAttribute('value'), general.id)
    assert.equal(await selected.getAttribute('data-chat'), sort.id)
    await page.getByText('File deleted · retired.md', {exact:true}).waitFor()
    await page.getByText('File · legacy.md', {exact:true}).waitFor()
    assert.equal(await page.locator('.file-event').count(), 0)
    await page.locator('.chat-panel').getByText('Sorting discussion reply', {exact:true}).waitFor()
    assert.equal(await page.locator('#project-chat').getByText('Sorting discussion reply', {exact:true}).count(), 0)
    await projectChat.click()
    await page.getByRole('option',{name:old.title}).filter({hasText:'Codex'}).click()
    await page.getByText('Conversation from a previous project agent').waitFor()
    assert.equal(await page.getByLabel('Project message', {exact:true}).count(), 0)
    assert.ok(await draft.isVisible())
    await chooseProject(page, 'Other project')
    await page.getByRole('heading', {name: 'Second repository'}).waitFor()
    assert.equal(await page.locator('.feature-chat-spinner').count(), 0)
    await chooseProject(page, 'Search project')
    await spinners.nth(1).waitFor()
    await searchRows.first().click()
    await page.getByRole('heading', {name: 'Search requirements'}).waitFor()
    await button('Edit file').click()
    await page.getByLabel('Document source').fill('# Unsaved requirements')
    await page.keyboard.press('Escape')
    await warning.waitFor()
    await button('Include').click()
    await page.locator('.speaker [data-status=complete]').waitFor()
    await dots.nth(1).waitFor()
    assert.equal(await spinners.count(), 0)
    await button('Show all (2)').click()
    assert.equal(await activity.locator('[data-state=completed]').count(), 2)
    await activity.getByText('Write file ' + changedPath).waitFor()
    assert.doesNotMatch(await activity.innerText(), /Tokens|private contents/)
    assert.equal(await warning.count(), 0)
    await page.clock.setFixedTime(new Date())
    assert.equal((await history()).length, 1)
    const inputs = (await fs.readFile(path.join(project, 'runs.jsonl'), 'utf8')).trim().split('\n').map(line => JSON.parse(line))
    assert.equal(inputs.length, 3)
    assert.deepEqual(inputs.slice(1), [correction, 'Keep it short.'])
    await button('Open document →').click()
    const disk = await fs.readFile(path.join(project, changedPath), 'utf8')
    await page.getByRole('heading', {name: disk.slice(2), exact: true}).waitFor()
    await page.locator('.tabs').getByRole('button', {name:'Specification'}).click()
    await button('Resume draft').click()
    assert.equal(await page.getByLabel('Document source').inputValue(), '# Unsaved requirements')
    await page.getByLabel('Document source').fill('# Search requirements')
    await page.keyboard.press('Escape')
    await draft.fill('A later question')
    await draft.press('Enter')
    await button('Include').waitFor()
    await spinners.nth(1).waitFor()
    await button('Cancel turn').click()
    await page.locator('.speaker [data-status=cancelled]').waitFor()
    await dots.nth(1).waitFor()
    assert.equal(await spinners.count(), 0)
    await activity.locator('[data-state=cancelled]').waitFor()
    assert.equal(await activity.locator('[data-state=running]').count(), 0)
    const manageFeatureChat = page.locator('.chat-panel').getByRole('button', {name:'Manage conversations'})
    await manageFeatureChat.click()
    await button('Archive chat').click()
    await page.getByText('Archived conversation', {exact:true}).waitFor()
    const port = server.url.port
    await server.stop()
    server = await startServer(metadata, port)
    await page.reload()
    await page.getByRole('group', {name:chat.title}).waitFor()
    await page.getByText('Archived conversation', {exact:true}).waitFor()
    assert.equal(await selected.getAttribute('data-chat'), chat.id)
    await manageFeatureChat.click()
    await button('Restore chat').click()
    await draft.waitFor()
    await button('Open document →').click()
    await page.getByRole('heading', {name:disk.slice(2), exact:true}).waitFor()
    assert.deepEqual((await history()).map(turn => turn.status), ['complete', 'cancelled'])
    const messages = await page.locator('.turn').first().locator('.chat-message').allInnerTexts()
    assert.deepEqual(messages.slice(1), ['Checking the plan.', correction, 'Received correction 1', 'Keep it short.', 'Received correction 2'])
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('chat Markdown renders incremental and saved turns in both workspace themes', { timeout: 60000 }, async t => {
  let store, server, browser
  t.after(async () => {
    await browser?.close()
    await server?.stop()
    store?.db.close()
  })
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  await fs.mkdir(metadata)
  store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const projectId = store.register(project, 'Markdown project', 'Codex').id
  // The fixture writes streaming updates from a second connection while the server refreshes the workspace.
  store.db.exec('PRAGMA busy_timeout = 3000')
  const chat = store.createChat(projectId, '', 'Codex', 'Formatting')
  const settings = { model: '', effort: '' }
  const old = store.beginTurn(projectId, chat.id, 'Earlier question', settings, '', '')
  store.updateTurn(old, 'complete', 'Plain text history', '')
  server = await startServer(metadata)
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
  page.setDefaultTimeout(8000)
  const button = name => page.getByRole('button', { name, exact: true })
  const marker = '\uE200visualize\uE202{"path":"docs/mockups/component-picker.html","mode":"wide"}\uE201'
  const prompt = [
    '# Review', '**Please** check *formatting*, ~~obsolete~~ and `inline code`.  \nNext line.',
    '> Quoted text', '1. Parent\n   - [x] Done\n   - [ ] Pending\n   - \\[x] Literal marker',
    '---', '[Guide](https://example.org/guide) and www.example.org',
    '![Pixel](data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==)',
    '<span>literal HTML</span> and [blocked](javascript:void(0))', '    indented', marker,
  ].join('\n\n')
  const wide = 'abcdefghij'.repeat(30)
  const code = '    ' + wide
  const first = 'Reading the source.\n\n'.repeat(45) + '``'
  const second = '`txt\n' + code + '\n```\n\n| Field | Value |\n| --- | --- |\n| Partial'
  const prose = ' row | ' + wide + ' |\n\nRead `config` at https://example.org/' + wide +
    '\n\nSee [View mockup](docs/mockups/component-picker.html), then '
  const literal = [
    '\uE200visualize\uE202{bad json}\uE201', '\uE200visualize\uE202{"path":"javascript:alert(1)"}\uE201',
    '\uE200visualize\uE202{"path":"https://example.org/file"}\uE201', marker.replace('visualize', 'unknown'),
    '\uE200visualize\uE202{"path":"https://example.org/unfinished',
  ]
  const last = prose + marker + '.\n\n' + literal.join(' ') + ' [Still works](guide.md)' +
    '\n\n`' + marker + '`\n\n```\n' + marker + '\n```'
  let turn
  // Drive the agent side at known boundaries. The UI submits the prompt and
  // polls the normal history endpoint backed by the fixture database.
  await page.route('**/chats/' + chat.id + '/turns', async route => {
    turn = store.beginTurn(projectId, chat.id, route.request().postDataJSON().prompt, settings, '', '')
    store.updateTurn(turn, 'running', first, '')
    await route.fulfill({ json: { id: turn } })
  })
  await page.goto(server.url.href)
  const projectChat = await openProjectChat(page)
  await projectChat.click()
  await page.getByRole('option',{name:chat.title}).click()
  await page.getByText('Plain text history', {exact:true}).waitFor()
  await page.getByLabel('Project message', {exact:true}).fill(prompt)
  await button('Send to Codex').click()
  const message = page.locator('.turn').last()
  const user = message.locator('.user-message')
  const reply = message.locator('.chat-message:not(.user-message)')
  await reply.getByText('``', {exact:true}).waitFor()
  const transcript = page.locator('.turns')
  assert.ok(await transcript.evaluate(el => el.scrollTop > 0))
  await transcript.evaluate(el => new Promise(resolve => {
    el.addEventListener('scroll', resolve, {once:true})
    el.scrollTop = 0
  }))
  store.updateTurn(turn, 'running', first + second, '')
  await reply.getByRole('cell', {name:'Partial', exact:true}).waitFor()
  assert.equal(await reply.locator('pre code.language-txt').textContent(), code + '\n')
  const fileLink = reply.getByRole('link', {name:'component-picker.html', exact:true})
  for (const partial of [marker.slice(0, marker.indexOf('picker.html')), marker.slice(0, -1)]) {
    store.updateTurn(turn, 'running', first + second + prose + partial, '')
    await reply.getByText(partial, {exact:false}).waitFor()
    assert.equal(await fileLink.count(), 0)
  }
  store.updateTurn(turn, 'complete', first + second + last, '')
  await fileLink.waitFor()
  await reply.getByRole('cell', {name:'Partial row', exact:true}).waitFor()
  assert.equal(await fileLink.locator('..').textContent(), 'See View mockup, then component-picker.html.')
  assert.deepEqual(await reply.getByRole('link').allTextContents(), [
    'https://example.org/' + wide, 'View mockup', 'component-picker.html', 'Still works',
  ])
  assert.ok((await reply.textContent()).includes(literal.join(' ')))
  assert.deepEqual(await reply.getByText(marker, {exact:true}).allTextContents(), [marker, marker + '\n'])
  assert.ok((await user.textContent()).includes(marker))
  assert.equal(await transcript.evaluate(el => el.scrollTop), 0)
  assert.equal(await user.locator('h1').textContent(), 'Review')
  for (const selector of ['strong', 'em', 's', 'br', 'blockquote', 'ol ul', 'hr', 'img[alt="Pixel"]', 'pre code']) {
    assert.equal(await user.locator(selector).count(), 1, selector)
  }
  assert.equal(await user.locator('img').evaluate(el => el.naturalWidth), 1)
  assert.equal(await user.getByRole('link').count(), 2)
  assert.equal(await user.getByRole('link', {name:'www.example.org'}).getAttribute('href'), 'http://www.example.org')
  assert.ok((await user.textContent()).includes('<span>literal HTML</span>'))
  assert.equal(await user.locator('span').count(), 0)
  const done = user.getByRole('checkbox', {name:'Done', exact:true})
  assert.ok(await done.isDisabled())
  await done.click({force:true})
  assert.ok(await done.isChecked())
  assert.equal(await user.getByRole('checkbox').count(), 2)
  assert.equal(await user.getByRole('checkbox', {name:'Pending'}).isChecked(), false)
  assert.equal(await fs.readFile(path.join(project, 'spec.md'), 'utf8'), '# Original\r\n')
  const saved = store.history(chat.id).at(-1)
  assert.equal(saved.prompt, prompt)
  assert.equal(saved.reply, first + second + last)
  const html = await message.locator('.chat-message').evaluateAll(nodes => nodes.map(el => el.innerHTML))
  await page.reload()
  await openProjectChat(page)
  assert.equal(await projectChat.getAttribute('value'),chat.id)
  await reply.getByRole('cell', {name:'Partial row', exact:true}).waitFor()
  assert.deepEqual(await message.locator('.chat-message').evaluateAll(nodes => nodes.map(el => el.innerHTML)), html)

  for (const theme of ['dark', 'light']) {
    if (theme === 'light') {
      await button('Settings').click()
      await page.getByLabel('Appearance').selectOption('light')
      await button('Save settings').click()
      await page.waitForFunction(() => document.documentElement.dataset.theme === 'light')
      await button('Close dialog').click()
    }
    assert.equal(await fileLink.getAttribute('href'), 'docs/mockups/component-picker.html')
    assert.equal(await fileLink.evaluate(el => getComputedStyle(el).textDecorationLine), 'underline')
    const samples = await message.evaluate(el => {
      const styles = getComputedStyle(document.documentElement)
      const rgb = color => color.match(/\d+/g).slice(0, 3).map(Number)
      const luminance = rgb => rgb.reduce((sum, channel, i) => {
        const v = channel / 255
        return sum + [0.2126, 0.7152, 0.0722][i] * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
      }, 0)
      const samples = [
        ['p', '--text'], ['blockquote p', '--sub'], ['a', '--accent'], ['th', '--text'],
        ['.user-message p code', '--code-ink'], ['.chat-message:not(.user-message) p code', '--code-ink'], ['pre code', '--text'],
      ]
      return samples.map(([selector, token]) => {
        let node = el.querySelector(selector)
        const actual = rgb(getComputedStyle(node).color)
        while (getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)') node = node.parentElement
        const bg = luminance(rgb(getComputedStyle(node).backgroundColor)), fg = luminance(actual)
        const expected = styles.getPropertyValue(token).trim().slice(1).match(/../g).map(hex => parseInt(hex, 16))
        return { selector, actual, expected, contrast: (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05) }
      })
    })
    for (const { selector, actual, expected, contrast } of samples) {
      assert.deepEqual(actual, expected, theme + ' ' + selector)
      if (selector === 'a') assert.deepEqual(actual, theme === 'dark' ? [77, 170, 252] : [0, 95, 184])
      assert.ok(contrast >= 4.5, theme + ' ' + selector + ' contrast ' + contrast)
    }
    await user.getByRole('link', {name:'Guide'}).focus()
    await page.keyboard.press('Tab')
    assert.ok(await user.getByRole('link', {name:'www.example.org'}).evaluate(el =>
      el.matches(':focus-visible') && getComputedStyle(el).outlineStyle !== 'none'))
  }
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 })
    if (width === 390) await button('Close project chat').waitFor()
    for (const selector of ['pre:has(code.language-txt)', '.chat-table']) {
      assert.ok(await reply.locator(selector).evaluate(el => {
        el.scrollLeft = el.scrollWidth
        return el.scrollLeft > 0
      }), selector + ' scrolls at ' + width)
    }
    assert.ok(await transcript.evaluate(el => el.scrollWidth <= el.clientWidth))
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
    const composer = await page.locator('.composer').boundingBox()
    assert.ok(composer && composer.x >= 0 && composer.x + composer.width <= width && composer.y + composer.height <= 845)
  }
})

test('chat-first shell preserves context and fits desktop and narrow viewports', { timeout: 90000 }, async t => {
  const { tmp, project } = await fixture(t)
  const feature = 'specs/001-' + 'long-feature-name-'.repeat(4) + 'search'
  const scope = 'speckit:' + feature
  const empty = path.join(tmp, 'Empty repository')
  const metadata = path.join(tmp, 'metadata')
  await Promise.all([empty, metadata, path.join(project, feature), path.join(project, '.specify/memory')]
    .map(folder => fs.mkdir(folder, { recursive: true })))
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Project principles')
  await fs.writeFile(path.join(project, feature, 'spec.md'), '# Search specification\n\n' + 'A searchable entry.\n\n'.repeat(100))
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const id = store.register(project, 'Search project', 'Codex').id
  store.register(empty, 'Empty repository', 'Codex')
  const chat = store.createChat(id, scope, 'Codex', 'Search discussion')
  const turn = store.beginTurn(id, chat.id, 'Describe searchable entries.', { model: '', effort: '' }, '', 'Read only')
  store.updateTurn(turn, 'complete', 'Each entry has a title and a description.\n\n'.repeat(100), '')
  const followUp = store.beginTurn(id, chat.id, 'How should search results be ordered?', { model: '', effort: '' }, '', 'Read only')
  store.updateTurn(followUp, 'complete', [
    'Show the closest matches first.',
    '1. Exact title matches\n2. Partial title matches\n3. Matches in the description',
    'Break ties alphabetically by title.',
  ].join('\n\n'), '')
  store.db.close()

  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(8000)
    const button = name => page.getByRole('button', { name, exact: true })
    const field = name => page.getByLabel(name, { exact: true })
    const panel = name => page.getByRole('region', { name, exact: true })
    const box = locator => locator.boundingBox()
    async function onScreen(locator) {
      const bounds = await box(locator)
      const { width, height } = page.viewportSize()
      assert.ok(bounds && bounds.width > 0 && bounds.height > 0 && bounds.x >= 0 && bounds.y >= 0 &&
        bounds.x + bounds.width <= width + 1 && bounds.y + bounds.height <= height + 1, JSON.stringify(bounds))
    }
    await page.goto(server.url.href)
    await chooseFeatureChat(page, 'Search discussion')
    const finalLine = page.getByText('Break ties alphabetically by title.', { exact: true })
    await finalLine.waitFor()
    await page.getByRole('heading', { name: 'Search specification' }).waitFor()
    const stages = page.getByRole('navigation', { name: 'Workflow stages' })
    const specify = stages.getByRole('button', { name: /^Specification stage,/ })
    assert.equal(await specify.locator('.stage-caption').innerText(), 'Specify')
    assert.equal(await specify.locator('.stage-index svg').count(), 1)
    assert.ok(await specify.evaluate(el => {
      const marker = el.querySelector('.stage-index').getBoundingClientRect()
      const caption = el.querySelector('.stage-caption').getBoundingClientRect()
      return marker.right < caption.left && Math.abs(marker.y + marker.height/2 - caption.y - caption.height/2) < 1
    }))
    assert.equal(await stages.locator('.stage-track').count(), 6)
    assert.equal(await button('Workflow selection').innerText(), 'GitHub Spec Kit')
    assert.match(await button('Workflow selection').getAttribute('title'), /Codex/)
    assert.equal(await page.locator('.feature-meta .chip').count(), 1)
    const draft = field('Message')
    await draft.fill('Remember this draft.')
    const sidebar = panel('Navigation')
    assert.equal((await box(sidebar)).width, 238)
    const documentPane = panel('Documents')
    const documentBox = await box(documentPane)
    const chatBox = await box(panel('Workspace'))
    assert.equal(chatBox.x, 252)
    assert.equal(documentBox.x - chatBox.x - chatBox.width, 12)
    const workflowBox = await box(page.locator('.workflow-rail'))
    assert.equal(documentBox.y, workflowBox.y + workflowBox.height + 12)
    for (const heading of await page.locator('.panes .pane-heading').all()) {
      const bounds = await box(heading)
      assert.ok(Math.abs(bounds.y + bounds.height - (documentBox.y + 48)) <= 1)
    }
    const composer = page.locator('.composer')
    const composerBox = await box(composer)
    assert.equal(composerBox.y + composerBox.height, 887)
    const footer = await box(page.locator('.doc-footer'))
    assert.equal(footer.y + footer.height, 886)
    const history = page.locator('.turns')
    const body = page.locator('.doc-body')
    await body.evaluate(el => { el.scrollTop = 350 })
    assert.equal(await body.evaluate(el => el.scrollTop), 350)
    assert.equal(await history.evaluate(el => el.scrollTop), 0)
    await history.evaluate(el => { el.scrollTop = 180 })
    assert.equal(await history.evaluate(el => el.scrollTop), 180)
    assert.equal(await body.evaluate(el => el.scrollTop), 350)
    assert.deepEqual(await box(composer), composerBox)
    const recommendation = page.locator('.thread-workflow .primary')
    async function checkChatGuidance() {
      const draftText = await draft.inputValue()
      const before = await box(recommendation)
      assert.equal(await recommendation.innerText(), 'Review specification')
      await onScreen(recommendation)
      const picker = button('Show workflow stages')
      if (await picker.isVisible()) await picker.press('Enter')
      const current = stages.locator('[aria-current=step]')
      await current.press('Enter')
      await button('Skip stage').waitFor()
      assert.equal(await draft.inputValue(), draftText)
      await current.press('Enter')
      if (await picker.isVisible()) await picker.press('Enter')
      await history.evaluate(el => { el.scrollTop = el.scrollHeight })
      assert.deepEqual(await box(recommendation), before)
      const messages = await box(history)
      const latest = await box(finalLine)
      assert.ok(latest.y >= messages.y && latest.y + latest.height <= messages.y + messages.height + 1)
      assert.ok(messages.y + messages.height <= (await box(composer)).y + 1)
      await onScreen(button('Send to Codex'))
    }
    await checkChatGuidance()
    await recommendation.click()
    await composer.getByText('Prepared stage · Review specification').waitFor()
    assert.ok((await draft.inputValue()).endsWith('Remember this draft.'))
    assert.equal(await history.locator('.turn').count(), 2)
    await button('Discard request').click()
    await draft.fill('Remember this draft.')
    async function checkPalette(theme) {
      const dark = theme === 'dark'
      const text = dark ? '#cccccc' : '#3b3b3b'
      const background = dark ? '#1f1f1f' : '#ffffff'
      const side = dark ? '#181818' : '#f8f8f8'
      const primary = dark ? '#0078d4' : '#005fb8'
      const send = button('Send to Codex')
      async function check(locator, expected) {
        const actual = await locator.evaluate((el, keys) => {
          const style = getComputedStyle(el)
          return Object.fromEntries(keys.map(key => [key, style[key]]))
        }, Object.keys(expected))
        for (const [key, value] of Object.entries(expected)) {
          const computed = actual[key].startsWith('rgb(')
            ? '#' + actual[key].match(/\d+/g).map(v => Number(v).toString(16).padStart(2, '0')).join('')
            : actual[key]
          assert.equal(computed, value, theme + ' ' + locator + ' ' + key)
        }
      }
      assert.equal(await page.locator('html').getAttribute('data-theme'), theme)
      await check(sidebar, { backgroundColor: side })
      await check(page.locator('.sidebar-foot'), { borderTopColor: dark ? '#2b2b2b' : '#e5e5e5' })
      await check(history, { color: text, backgroundColor: background })
      await check(documentPane, { color: text, backgroundColor: background })
      await projectSwitcher(page).click()
      await check(button('Search project'), dark
        ? { color: '#ffffff', backgroundColor: '#04395e' }
        : { color: '#000000', backgroundColor: '#e8e8e8' })
      await page.keyboard.press('Escape')
      assert.equal(await projectSwitcher(page).getAttribute('aria-expanded'), 'false')
      assert.ok(await projectSwitcher(page).evaluate(el => el === document.activeElement))
      await check(composer, { backgroundColor: background, borderTopColor: dark ? '#3c3c3c' : '#cecece' })
      await check(send, { color: '#ffffff', backgroundColor: primary })
      await send.hover()
      await check(send, { color: '#ffffff', backgroundColor: dark ? '#026ec1' : '#0258a8' })
      await page.mouse.move(0, 0)
      await button('Workflows').focus()
      await page.keyboard.press('Tab')
      await check(button('Skills'), { outlineWidth: '2px', outlineColor: primary })
    }
    await checkPalette('dark')

    await button('Search documents').click()
    await field('Filter documents').fill('memory/constitution')
    await page.locator('.file-row').click()
    await page.getByRole('heading', { name: 'Project principles' }).waitFor()
    const tools = page.getByRole('navigation', { name: 'Workspace tools' })
    const labels = ['Workflows', 'Skills', 'Git', 'Framework & dependencies', 'Settings']
    assert.deepEqual(await tools.getByRole('button').allTextContents(), labels)
    assert.equal(await page.locator('.topbar, .panel-toggles, .destinations').count(), 0)
    for (const name of ['Workspace','Project settings','Navigation panel','Workspace panel','Documents panel'])
      assert.equal(await button(name).count(), 0)
    for (const destination of labels) {
      const trigger = button(destination)
      const title = destination === 'Framework & dependencies' ? 'Framework setup' : destination
      const scroll = await history.evaluate(el => el.scrollTop)
      await trigger.press('Enter')
      const dialog = page.getByRole('dialog', { name: title, exact: true })
      await dialog.waitFor()
      assert.ok(await dialog.evaluate(el => el.matches(':modal') && el.contains(document.activeElement)))
      assert.ok(await page.locator('.workspace-page').isVisible())
      if (destination === 'Skills') await dialog.getByRole('heading', { name: 'Skills Library' }).waitFor()
      if (destination === 'Workflows') await field('Feature workflow version').waitFor()
      if (destination === 'Git') await button('Refresh Git status').waitFor()
      if (destination === 'Settings') assert.equal(await field('Repository location').inputValue(), project)
      if (destination === 'Git') await dialog.getByRole('button', { name: 'Close dialog' }).click()
      else await page.keyboard.press('Escape')
      await dialog.waitFor({state:'hidden'})
      assert.ok(await trigger.evaluate(el => el === document.activeElement))
      assert.equal(await history.evaluate(el => el.scrollTop), scroll)
      assert.equal(await draft.inputValue(), 'Remember this draft.')
      assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'), chat.id)
      assert.equal(await page.locator('[data-scope][aria-current=true]').getAttribute('data-scope'), scope)
      await page.getByRole('heading', { name: 'Project principles' }).waitFor()
    }

    const divider = page.getByRole('separator', { name: 'Resize Workspace' })
    await divider.press('ArrowRight')
    assert.ok((await box(documentPane)).x > documentBox.x)
    const handle = await box(divider)
    await page.mouse.move(handle.x + .5, handle.y + 30)
    await page.mouse.down()
    await page.mouse.move(handle.x - 60, handle.y + 30, { steps: 6 })
    await page.mouse.up()
    assert.ok((await box(documentPane)).x < documentBox.x - 30)
    async function checkNavigation(width) {
      await page.setViewportSize({ width, height: width === 390 ? 844 : 900 })
      const compact = width <= 880
      await page.waitForFunction(expected =>
        !!document.querySelector('[aria-label="Resize Workspace"]') === expected, !compact)
      if (width === 1600) assert.equal((await box(sidebar)).width, 260)
      if (width > 600) {
        const resize = page.getByRole('separator', { name: 'Resize Navigation' })
        const initial = (await box(sidebar)).width
        await resize.press('ArrowRight')
        assert.ok((await box(sidebar)).width > initial)
        const handle = await box(resize)
        await page.mouse.move(handle.x + .5, handle.y + 20)
        await page.mouse.down()
        await page.mouse.move(handle.x - 20, handle.y + 20, { steps: 4 })
        await page.mouse.up()
        assert.ok(Math.abs((await box(sidebar)).width - initial) <= 1)
      }
      if (compact) await button('Chat').click()
      await onScreen(button('Send to Codex'))
      if (width === 390) {
        await page.setViewportSize({ width, height: 568 })
        await checkChatGuidance()
        await page.setViewportSize({ width, height: 844 })
      }
      if (compact) {
        assert.equal(await documentPane.isVisible(), false)
        await button('Documents').click()
        assert.equal(await panel('Workspace').isVisible(), false)
      }
      await onScreen(button('Approve'))
      assert.equal(await documentPane.locator('.review-footer').getByRole('button',{name:/comment/i}).count(),0)
      await onScreen(button('Search documents'))
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width)
      if (width === 390) await button('Menu').click()
      await onScreen(projectSwitcher(page))
      await projectSwitcher(page).click()
      await onScreen(button('Empty repository'))
      await page.keyboard.press('Escape')
    }
    const widths = [1600, 1120, 1024, 881, 880, 800, 390]
    for (const width of widths) await checkNavigation(width)
    await chooseProject(page, 'Empty repository')
    await onScreen(button('Framework setup'))
    await openProjectChat(page)
    await onScreen(button('Send to Codex'))
    assert.equal(await page.locator('.guided-actions').count(), 0)
    await button('Close project chat').click()
    await page.getByRole('heading', { name: 'No document open' }).waitFor()
    await onScreen(button('New document'))
    await button('Menu').click()
    await chooseProject(page, 'Search project')
    await page.getByRole('group', { name: 'Search discussion' }).waitFor()
    assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'), chat.id)
    await button('Documents').click()
    await page.getByRole('heading', { name: 'Project principles' }).waitFor()
    async function saveAndReload(theme) {
      if (await button('Menu').isVisible()) await button('Menu').click()
      await button('Settings').click()
      await field('Appearance').selectOption(theme)
      await button('Save settings').click()
      await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme)
      await page.setViewportSize({ width: 1440, height: 900 })
      await page.reload()
      await draft.fill(theme + ' appearance')
      await checkPalette(theme)
    }
    await saveAndReload('light')
    for (const width of widths) await checkNavigation(width)
    await saveAndReload('dark')
  } finally {
    await browser?.close()
    await server.stop()
  }
})
test('feature Changes compares the Git index and working tree and keeps editor drafts across checkout', {timeout: 90000}, async t => {
  const { tmp, project } = await fixture(t)
  const folder = 'specs/001-search', file = folder + '/spec.md', data = path.join(tmp, 'metadata')
  await fs.mkdir(path.join(project,folder), {recursive:true})
  await fs.mkdir(path.join(project,'.specify/memory'), {recursive:true})
  await fs.writeFile(path.join(project,'.specify/memory/constitution.md'), '# Principles')
  const write = text => fs.writeFile(path.join(project,file),text+'\n')
  await write('# Main specification')
  await fs.mkdir(data)
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  store.register(project,'Search project','Codex')
  const server = await startServer(data)
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    const button = name => page.getByRole('button',{name,exact:true})
    const docs = page.getByRole('region',{name:'Documents',exact:true})
    const view = page.getByRole('region',{name:'Git workspace',exact:true})
    const buttonIn = (region,name) => region.getByRole('button',{name,exact:true})
    await page.goto(server.url.href)
    await featureRow(page,'speckit:'+folder).click()
    await buttonIn(docs,'Changes').click()
    await docs.getByText(/Open the root of a Git working tree/).waitFor()
    const git = (...args) => execFileSync('git',args,{cwd:project,windowsHide:true,encoding:'utf8'})
    git('init','-b','main')
    git('config','user.name','Acceptance'); git('config','user.email','test@example.invalid')
    git('config','commit.gpgsign','false'); git('config','core.autocrlf','false')
    git('add','.'); git('commit','-qm','Main spec')
    git('switch','-c','topic'); await write('# Topic specification'); git('commit','-qam','Topic spec'); git('switch','main')
    await docs.getByText(/No staged or working-tree changes/).waitFor()
    await write('# Indexed spec'); git('add','--',file); await write('# Working copy')
    await fs.writeFile(path.join(project,'other.md'),'unrelated')
    const diff = docs.locator('.git-comparison pre')
    await diff.filter({hasText:'+# Working copy'}).waitFor()
    assert.equal(await diff.textContent(),git('diff','--',file))
    assert.equal(await docs.getByText(/other\.md/).count(),0)
    await buttonIn(docs,'Staged diff').click()
    await diff.filter({hasText:'+# Indexed spec'}).waitFor()
    const stagedDiff = await diff.textContent()
    assert.equal(stagedDiff,git('diff','--cached','--',file))
    await button('Git').click()
    await view.getByRole('button').filter({hasText:file}).click()
    await buttonIn(view,'Staged diff').click()
    await view.locator('pre').filter({hasText:'+# Indexed spec'}).waitFor()
    assert.equal(await view.locator('pre').textContent(),stagedDiff)
    await buttonIn(view,'Edit association').click()
    await page.getByLabel('Associated branch').fill('topic')
    await button('Save feature details').click()
    await view.getByText(/Associated branch · topic/).waitFor()
    // Restore this disposable file to its baseline so Git can switch branches with the UI draft pending.
    git('restore','--staged','--worktree','--',file)
    await button('Close dialog').click()
    await buttonIn(docs,'Specification').click()
    await buttonIn(docs,'Edit file').click()
    const editor = docs.getByLabel('Document source')
    await editor.fill('Keep my unsaved specification')
    await page.keyboard.press('Escape')
    await button('Git').click()
    await page.getByLabel('Local branch').selectOption('topic')
    await buttonIn(view,'Switch branch').click(); await buttonIn(view,'Confirm switch').click()
    await view.locator('legend').filter({hasText:'topic'}).waitFor()
    await button('Close dialog').click()
    await buttonIn(docs,'Resume draft').click()
    await docs.getByText('Your draft has been kept.').waitFor()
    assert.equal(await editor.inputValue(),'Keep my unsaved specification')
    assert.equal(git('branch','--show-current').trim(),'topic')
    store.setToolPaths({git:path.join(tmp,process.platform === 'win32' ? 'git.exe' : 'git')})
    await buttonIn(docs,'View disk version').click()
    await docs.locator('dialog .notice pre').filter({hasText:'Topic specification'}).waitFor()
    await buttonIn(docs,'Keep draft against this version').click()
    await buttonIn(docs,'Save changes').click()
    await docs.getByText('Keep my unsaved specification',{exact:true}).waitFor()
    await buttonIn(docs,'Changes').click()
    await docs.getByText(/Git is unavailable/).waitFor()
    await buttonIn(docs,'Specification').click()
    await docs.locator('.review-history summary').click()
    await docs.getByLabel('Revision diff').filter({hasText:'Keep my unsaved specification'}).waitFor()
  } finally {
    await browser?.close(); await server.stop(); store.db.close()
  }
})

test('features fill the sidebar and chat and review pickers scroll inside their own panes', { timeout: 60000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  await fs.mkdir(metadata)
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Principles')
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  try {
    const id = store.register(project, 'Large workspace', 'Codex').id
    for (let i = 1; i <= 24; i++) {
      const folder = 'specs/' + String(i).padStart(3, '0') + '-feature'
      const file = folder + '/spec.md'
      await fs.mkdir(path.join(project, folder), { recursive: true })
      await fs.writeFile(path.join(project, file), '# Feature ' + i)
      store.createChat(id, 'speckit:specs/001-feature', 'Codex', 'Discussion ' + i)
      const key = [id, file]
      observeDocument(store, key, readDocument(project, file))
      changeReview(store, key, { ...reviewDetails(store, key), operation: 'comment', kind: 'Question',
        body: 'Check this feature', start: 2, end: 9 })
    }
  } finally { store.db.close() }
  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    for (const viewport of [{ width: 1440, height: 900 }, { width: 390, height: 568 }]) {
      const phone = viewport.width === 390
      const page = await browser.newPage({ viewport, hasTouch: phone })
      page.setDefaultTimeout(8000)
      await page.goto(server.url.href)
      const drawer = page.getByRole('button', { name: 'Menu' })
      if (phone) await drawer.click()
      await featureRow(page, 'speckit:specs/001-feature').click()
      if (phone) await drawer.click()
      const sidebar = page.locator('.sidebar')
      const features = sidebar.locator('.feature-navigation')
      assert.equal(await sidebar.getByRole('tablist').count(), 0)
      const footer = await sidebar.locator('.sidebar-foot').boundingBox()
      const bounds = await features.boundingBox()
      assert.ok(footer.y + footer.height <= viewport.height + 1)
      assert.ok(Math.abs(bounds.y + bounds.height - footer.y) <= 1)
      const scrollEnd = el => { el.scrollTop = el.scrollHeight; return el.scrollTop }
      const offset = await features.evaluate(scrollEnd)
      assert.ok(offset > 0)
      assert.deepEqual(await sidebar.locator('.sidebar-foot').boundingBox(), footer)
      if (phone) await page.getByRole('button',{name:'Close menu'}).click()
      const picker = page.getByRole('combobox',{name:'Feature conversation'})
      await picker.click()
      const list = page.getByRole('listbox',{name:'Feature conversations'})
      assert.ok(await list.getByRole('option').count() >= 24)
      assert.ok(await list.evaluate(scrollEnd) > 0)
      await picker.press('End')
      await picker.press('Enter')
      assert.ok(await list.isHidden())
      const draft = page.getByLabel('Message',{exact:true})
      await draft.fill('Keep this when browsing reviews')
      if (phone) await page.getByRole('button',{name:'Documents',exact:true}).click()
      const reviews = page.getByRole('button',{name:'Reviews',exact:true})
      await reviews.click()
      const rows = page.locator('.review-list')
      assert.equal(await rows.getByRole('button').count(), 1)
      await page.getByLabel('Review scope').selectOption('project')
      assert.equal(await rows.getByRole('button').count(), 24)
      assert.ok(await rows.evaluate(scrollEnd) > 0)
      assert.ok(await rows.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight))
      await rows.getByRole('button',{name:/024-feature/}).click()
      await page.locator('.document-bar .path').filter({hasText:'024-feature'}).waitFor()
      assert.ok(await rows.isHidden())
      if (phone) await page.getByRole('button',{name:'Chat',exact:true}).click()
      assert.equal(await draft.inputValue(),'Keep this when browsing reviews')
      if (phone) await drawer.click()
      assert.equal(await features.evaluate(el => el.scrollTop),offset)
      await page.close()
    }
  } finally { await browser?.close(); await server.stop() }
})

test('feature status changes from the header preserve document reviews, drafts and shared sidebar rows', { timeout: 60000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  const folder = 'specs/001-search', key = 'speckit:' + folder, file = folder + '/spec.md'
  await fs.mkdir(metadata)
  for (const dir of ['.specify/memory', folder, 'specs/002-sort'])
    await fs.mkdir(path.join(project, dir), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Principles')
  await fs.writeFile(path.join(project, file), '# Search')
  await fs.writeFile(path.join(project, 'specs/002-sort/spec.md'), '# Sort')
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  const id = store.register(project, 'Search project', 'Codex').id
  try {
    await projectWorkspace(store, id)
    store.saveFeature(id, key, { name: 'Find entries', description: 'Keep this', branch: 'search', components: ['UI', 'API'] })
    observeDocument(store, [id, file], readDocument(project, file))
    changeReview(store, [id, file], { ...reviewDetails(store, [id, file]), operation: 'request' })
  } finally { store.db.close() }
  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 } })
    page.setDefaultTimeout(10000)
    const base = server.url.origin + '/api/projects/' + id
    const patch = data => page.request.patch(base + '/features', { data })
    assert.equal((await patch({ key, review: 'Approved' })).status(), 400)
    assert.equal((await patch({ key, review: 'Complete', name: 'Overwrite' })).status(), 400)
    assert.equal((await patch({ key: 'speckit:specs/missing', review: 'Complete' })).status(), 404)
    await page.goto(server.url.href)
    const rows = featureRow(page, key)
    await rows.first().click()
    const status = page.locator('.feature-meta').getByRole('combobox', { name: 'Feature status' })
    const chip = page.locator('.feature-meta .chip')
    const draft = page.getByLabel('Message', { exact: true })
    const chat = page.locator('[data-chat][aria-current=true]')
    await chip.filter({ hasText: 'Awaiting review' }).waitFor()
    await draft.fill('Keep my search draft')
    const chatId = await chat.getAttribute('data-chat')
    await status.click()
    await page.keyboard.press('Escape')
    assert.equal(await status.inputValue(), 'Draft')
    await page.route('**/features', route => route.fulfill({ status: 409, json: { error: 'Project busy' } }), { times: 1 })
    await status.selectOption('Complete')
    await page.locator('.feature-meta [role=alert]').filter({ hasText: 'Project busy' }).waitFor()
    assert.equal(await chip.innerText(), 'Awaiting review')
    await status.press('End')
    await chip.filter({ hasText: 'Complete' }).waitFor()
    assert.equal(await rows.getByRole('img', { name: 'Complete' }).count(), 2)
    assert.equal(await featureRow(page, 'speckit:specs/002-sort').locator('[data-status=Draft]').count(), 1)
    assert.equal(await draft.inputValue(), 'Keep my search draft')
    assert.equal(await chat.getAttribute('data-chat'), chatId)
    await page.getByRole('heading', { name: 'Search', exact: true }).waitFor()
    await page.reload()
    await chip.filter({ hasText: 'Complete' }).waitFor()
    await page.getByRole('button', { name: 'Feature details', exact: true }).click()
    const details = page.getByRole('dialog', { name: 'Feature details' })
    assert.equal(await details.getByLabel('Feature status').inputValue(), 'Complete')
    assert.equal(await details.getByLabel('Description').inputValue(), 'Keep this')
    assert.equal(await details.getByLabel('Associated branch').inputValue(), 'search')
    await details.getByRole('button', { name: 'Save feature details' }).click()
    await details.waitFor({ state: 'hidden' })
    await page.setViewportSize({ width: 390, height: 568 })
    await status.selectOption('Changes requested')
    await chip.filter({ hasText: 'Changes requested' }).waitFor()
    assert.ok(await status.evaluate(el => el.getBoundingClientRect().right <= innerWidth))
    await status.selectOption('Draft')
    await chip.filter({ hasText: 'Awaiting review' }).waitFor()
    await page.getByRole('button', { name: 'Menu' }).click()
    assert.equal(await rows.locator('[data-status="Awaiting review"]').count(), 2)
    await page.getByRole('button', { name: 'Close menu' }).click()
    await openProjectChat(page)
    assert.ok(await status.isVisible())
  } finally { await browser?.close(); await server.stop() }
})

test('component filters group features without switching the open workspace', { timeout: 60000 }, async t => {
  const { tmp, project } = await fixture(t)
  const metadata = path.join(tmp, 'metadata')
  await fs.mkdir(metadata)
  await fs.mkdir(path.join(project, '.specify/memory'), { recursive: true })
  await fs.writeFile(path.join(project, '.specify/memory/constitution.md'), '# Principles')
  for (const name of ['menu', 'editor', 'runtime']) {
    const dir = path.join(project, 'specs', name)
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'spec.md'), '# ' + name)
  }
  const store = new WorkspaceStore(path.join(metadata, 'workspace.sqlite'))
  store.register(project, 'Components project', 'Codex')
  store.db.close()
  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
    const page = await browser.newPage()
    page.setDefaultTimeout(10000)
    await page.goto(server.url.href)
    const row = name => featureRow(page, 'speckit:specs/' + name)
    const filter = page.getByLabel('Filter features by component')
    const group = name => page.locator('.component-group').filter({ has: page.locator('summary span').filter({ hasText: name }) })
    const dialog = page.getByRole('dialog', { name: 'Feature details' })
    const input = dialog.getByLabel('Components', { exact: true })
    async function edit(name) {
      await row(name).click()
      await page.getByRole('button', { name: 'Feature details', exact: true }).click()
    }
    async function save() {
      await dialog.getByRole('button', { name: 'Save feature details' }).click()
      await dialog.waitFor({ state: 'hidden' })
    }
    await group('Others').waitFor()
    assert.equal(await group('Others').locator('[data-scope]').count(), 3)
    await edit('menu')
    await input.fill('UI, Skills')
    await save()
    await filter.waitFor()
    await edit('editor')
    await dialog.getByRole('button', { name: 'UI', exact: true }).click()
    assert.equal(await input.inputValue(), 'UI')
    await input.fill('ui, Framework')
    await save()
    await group('Framework').waitFor()
    assert.deepEqual(await page.locator('.component-group summary span').allTextContents(), ['Framework', 'Skills', 'UI', 'Others'])
    assert.equal(await row('editor').count(), 2)
    assert.equal(await group('UI').locator('[data-scope]').count(), 2)
    await group('UI').locator('summary').click()
    assert.ok(await group('UI').locator('[data-scope]').first().isHidden())
    await filter.selectOption({ label: 'UI (2)' })
    const draft = page.getByLabel('Message', { exact: true })
    await draft.fill('Keep this draft open')
    const currentChat = page.getByRole('combobox', {name:'Feature conversation'})
    const reviews = page.getByRole('button', {name:'Reviews',exact:true})
    const chatId = await currentChat.getAttribute('data-chat')
    await reviews.press('Enter')
    await page.getByRole('group', {name:'Document reviews'}).getByText('No document reviews yet.').waitFor()
    assert.equal(await reviews.getAttribute('aria-expanded'), 'true')
    await reviews.press('Escape')
    assert.equal(await reviews.getAttribute('aria-expanded'), 'false')
    assert.ok(await reviews.evaluate(el => el === document.activeElement))
    assert.equal(await currentChat.getAttribute('data-chat'), chatId)
    assert.ok(await currentChat.isVisible())
    assert.equal(await draft.inputValue(), 'Keep this draft open')
    assert.equal(await filter.inputValue(), 'c:UI')
    assert.equal(await row('runtime').count(), 0)
    assert.equal(await row('menu').count(), 1)
    assert.equal(await row('editor').count(), 1)
    await filter.selectOption({ label: 'Skills (1)' })
    assert.equal(await row('editor').count(), 0)
    assert.equal(await row('menu').count(), 1)
    assert.equal(await page.locator('.inline-feature h1').innerText(), 'editor')
    await filter.selectOption({ label: 'Others (1)' })
    assert.equal(await row('runtime').count(), 1)
    assert.equal(await row('menu').count(), 0)
    await filter.selectOption('')
    assert.equal(await page.locator('[data-scope="speckit:specs/editor"][aria-current=true]').count(), 2)
    assert.equal(await draft.inputValue(), 'Keep this draft open')
    await draft.fill('')
    await page.reload()
    await group('UI').waitFor()
    assert.equal(await filter.inputValue(), '')
    assert.equal(await row('menu').count(), 2)
    await filter.selectOption({ label: 'Skills (1)' })
    await edit('menu')
    await dialog.getByRole('button', { name: 'Skills', exact: true }).click()
    assert.equal(await input.inputValue(), 'UI')
    await save()
    await row('runtime').waitFor()
    assert.equal(await filter.inputValue(), '')
    const picker = page.getByRole('button', { name: /^Choose components/ })
    const menu = page.getByRole('dialog', { name: 'Components', exact: true })
    const search = menu.getByRole('textbox')
    await row('runtime').click()
    await draft.fill('Retain my draft through component changes')
    assert.equal(await picker.getAttribute('aria-label'), 'Choose components · Add component')
    await picker.click()
    await search.waitFor()
    const heading = await page.locator('.inline-feature h1').boundingBox()
    const trigger = await picker.boundingBox()
    assert.ok(trigger.x < heading.x && Math.abs(trigger.y + trigger.height/2 - heading.y - heading.height/2) < 1)
    await page.route('**/features', route => route.fulfill({ status: 409, json: { error: 'Project busy' } }), { times: 1 })
    await search.fill('skills')
    await search.press('Enter')
    await menu.getByRole('alert').filter({ hasText: 'Project busy' }).waitFor()
    assert.equal(await picker.getAttribute('aria-label'), 'Choose components · Add component')
    assert.equal(await search.inputValue(), 'skills')
    await search.press('Enter')
    await group('skills').waitFor()
    await search.fill('ui')
    assert.equal(await menu.getByRole('checkbox').count(), 1)
    assert.equal(await menu.getByRole('button', { name: /Create/ }).count(), 0)
    await menu.getByRole('checkbox', { name: 'UI', exact: true }).click()
    await picker.filter({ hasText: 'skills, UI' }).waitFor()
    assert.equal(await row('runtime').count(), 2)
    await page.keyboard.press('Escape')
    await menu.waitFor({ state: 'hidden' })
    assert.equal(await draft.inputValue(), 'Retain my draft through component changes')
    await draft.fill('')
    await page.reload()
    await picker.filter({ hasText: 'skills, UI' }).waitFor()
    await picker.click()
    await menu.getByRole('checkbox', { name: 'skills' }).click()
    await group('skills').waitFor({ state: 'detached' })
    await menu.getByRole('checkbox', { name: 'UI', exact: true }).click()
    await group('Others').waitFor()
    assert.equal(await picker.getAttribute('aria-label'), 'Choose components · Add component')
    await page.locator('.project-crumb').click()
    await menu.waitFor({ state: 'hidden' })
    await page.setViewportSize({ width: 390, height: 844 })
    await filter.waitFor({ state: 'hidden' })
    await picker.click()
    await search.fill('Mobile')
    const popup = await menu.boundingBox()
    assert.ok(popup.x >= 0 && popup.x + popup.width <= 390)
    await menu.getByRole('button', { name: /Create/ }).click()
    await picker.filter({ hasText: 'Mobile' }).waitFor()
    await menu.getByRole('button', { name: 'Close component picker' }).click()
    await menu.waitFor({ state: 'hidden' })
    await page.getByRole('button', { name: 'Menu' }).click()
    await group('Mobile').waitFor()
    await filter.selectOption({ label: 'Framework (1)' })
    await row('editor').waitFor()
    assert.equal(await row('menu').count(), 0)
    const sidebar = page.getByRole('region', { name: 'Navigation', exact: true })
    assert.ok(await sidebar.evaluate(element => element.scrollWidth <= element.clientWidth))
    await page.getByRole('button', { name: 'Close menu' }).click()
    await openProjectChat(page)
    assert.equal(await page.locator('.component-trigger').count(), 1)
  } finally {
    await browser?.close()
    await server.stop()
  }
})

test('native document tabs follow the feature, keep conflicted drafts and use installed templates', { timeout: 60000 }, async t => {
  const { tmp, project } = await fixture(t)
  const folder = 'specs/001-index', lean = path.join(tmp, 'Lean'), metadata = path.join(tmp,'metadata')
  const feature = 'speckit:' + folder
  async function write(root, files) {
    for (const [name, content] of Object.entries(files)) {
      const file = path.join(root,name)
      await fs.mkdir(path.dirname(file), { recursive: true })
      await fs.writeFile(file,content)
    }
  }
  const spec = '## US-03 · Lookup (P1)\n\n**Acceptance Criteria**\n\n- FR-012: Return matching keys.'
  await write(project, {
    '.specify/memory/constitution.md':'# Principles', '.specify/templates/notes.md':'# Working notes',
    [folder+'/spec.md']:spec, [folder+'/plan.md']:'# Index plan', [folder+'/tasks.md']:'- [ ] T002 Build index\r\n',
    [folder+'/research.md']:'# Research', [folder+'/contracts/api.md']:'# API contract',
    '.specdd/bootstrap.md':'Version: 1.0', 'src/index/index.sdd':'Spec: Index\nOwns:\n  Lookup keys.\nTasks:\n[ ] Check keys',
    'src/index/storage.sdd':'Spec: Storage\nUnfamiliar native content',
    'src/shared/policy.sdd':'Spec: Linked policy\nMust:\nRetain the original key.',
  })
  await write(lean, {
    '.specify/memory/constitution.md':'# Lean principles', '.specify/presets/.registry':'{"presets":{"lean":{"enabled":true,"version":"1"}}}',
    '.agents/skills/speckit-plan/SKILL.md':'Plan command', [folder+'/spec.md']:'# Lean index',
  })
  await fs.mkdir(metadata)
  const store = new WorkspaceStore(path.join(metadata,'workspace.sqlite'))
  store.register(project,'Index project','Codex'); store.register(lean,'Lean project','Codex')
  store.db.close()
  const server = await startServer(metadata)
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
    const page = await browser.newPage()
    page.setDefaultTimeout(8000)
    await page.goto(server.url.href)
    await chooseProject(page, 'Index project')
    await featureRow(page,feature).click()
    const docs = page.getByRole('region',{name:'Documents',exact:true})
    const tab = name => docs.locator('.tabs').getByRole('button',{name,exact:true})
    const button = name => docs.getByRole('button',{name,exact:true})
    await docs.getByRole('heading',{name:'US-03 · Lookup (P1)'}).waitFor()
    await docs.getByText('FR-012: Return matching keys.').waitFor()
    await button('Edit file').click()
    const editor = page.getByLabel('Document source')
    await editor.fill('Draft acceptance criteria')
    await page.keyboard.press('Escape')
    await fs.writeFile(path.join(project,folder,'spec.md'),spec + '\nExternal edit')
    await tab('Plan').click()
    await docs.getByRole('heading',{name:'Index plan'}).waitFor()
    await docs.locator('.path').getByText(folder+'/plan.md').waitFor()
    await tab('Tasks').click()
    await docs.getByRole('checkbox',{name:'T002 Build index'}).click()
    await docs.getByText('1 of 1 tasks complete').waitFor()
    assert.equal(await fs.readFile(path.join(project,folder,'tasks.md'),'utf8'),'- [x] T002 Build index\r\n')
    await tab('Supporting').click()
    await docs.getByLabel('Supporting file').selectOption(folder+'/research.md')
    await docs.getByRole('heading',{name:'Research'}).waitFor()
    await docs.locator('.path').getByText(folder+'/research.md').waitFor()
    await tab('Specification').click()
    await button('Resume draft').click()
    await docs.getByText('Your draft has been kept.').waitFor()
    assert.equal(await editor.inputValue(),'Draft acceptance criteria')
    await button('Discard draft').click()
    await featureRow(page,'specdd:src/index').click()
    assert.equal(await tab('Plan').count(),0)
    await docs.getByLabel('Specification file').selectOption('src/index/index.sdd')
    await docs.locator('.path').getByText('src/index/index.sdd').waitFor()
    await docs.getByRole('heading',{name:'Owns',exact:true}).waitFor()
    await docs.getByRole('checkbox',{name:'Check keys'}).click()
    await docs.getByText('1 of 1 tasks complete').waitFor()
    await docs.getByLabel('Specification file').selectOption('src/index/storage.sdd')
    await docs.getByText('Unfamiliar native content',{exact:true}).waitFor()
    await page.getByRole('button',{name:'Feature details',exact:true}).click()
    await page.getByLabel('src/shared/policy.sdd',{exact:true}).check()
    await page.getByRole('button',{name:'Save feature details'}).click()
    await docs.getByLabel('Specification file').selectOption('src/shared/policy.sdd')
    await docs.getByText('Retain the original key.',{exact:true}).waitFor()
    await docs.getByText('Retain the original key.',{exact:true}).selectText()
    await button('Comment').click()
    await docs.getByLabel('Comment options').click()
    await docs.getByRole('combobox', {name:'Section',exact:true}).selectOption({label:'Must'})
    await docs.locator('.inline-comment blockquote').filter({hasText:'Retain the original key.'}).waitFor()
    await page.keyboard.press('Escape')
    await button('New document').click()
    await page.getByLabel('Document template').selectOption('.specify/templates/notes.md')
    await page.getByLabel('Repository-relative path').fill('notes.md')
    await page.getByRole('button',{name:'Create document',exact:true}).click()
    await docs.getByRole('heading',{name:'Working notes'}).waitFor()
    assert.equal(await fs.readFile(path.join(project,'notes.md'),'utf8'),'# Working notes')
    await chooseProject(page, 'Lean project')
    await featureRow(page,feature).click()
    await docs.getByRole('heading',{name:'Lean index'}).waitFor()
    await tab('Tasks').click()
    await docs.getByText('tasks.md has not been generated.').waitFor()
    assert.equal(await docs.getByLabel('Expected document path').innerText(),folder+'/tasks.md')
    await tab('Plan').click()
    await button('Prepare plan').click()
    await page.locator('.composer').getByText('Prepared stage · Generate implementation plan').waitFor()
    assert.match(await page.getByLabel('Message',{exact:true}).inputValue(), /^\$speckit-plan/)
    assert.equal(await page.locator('.turn').count(),0)
  } finally {
    await browser?.close()
    await server.stop()
  }
})
