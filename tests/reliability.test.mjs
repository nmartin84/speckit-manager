import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { chromium } from 'playwright'
import { startServer } from './local-server.mjs'
import { WorkspaceStore } from '../server/store.ts'
import { frameworkCommand } from '../server/framework-cli.ts'
import { setupPlan } from '../server/framework-setup.ts'

async function cliFixture(tmp,name,entry,source) {
  const win = process.platform === 'win32'
  const executable = path.join(tmp,win ? name + '.cmd' : name)
  const file = win ? path.join(tmp,'node_modules',entry) : executable
  await fs.mkdir(path.dirname(file),{recursive:true})
  if (win) await fs.writeFile(executable,'')
  await fs.writeFile(file,'#!/usr/bin/env node\n' + source,{mode:0o755})
  return executable
}

async function until(check) {
  const deadline = Date.now()+15000
  while (Date.now() < deadline) { if (await check()) return; await delay(60) }
  assert.fail('Timed out waiting for the test process')
}

test('setup refuses linked install directories and native tools receive literal argument boundaries', async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'release-paths-'))
  const root = path.join(tmp,'Project with spaces')
  const store = new WorkspaceStore(':memory:')
  t.after(async () => { store.db.close(); await fs.rm(tmp,{recursive:true,force:true}) })
  await fs.mkdir(root)
  const exe = await cliFixture(tmp,'specdd','specdd/dist/main.js','console.log(JSON.stringify(process.argv.slice(2)))')
  store.setToolPaths({specdd:exe})
  const args = ['inspect','notes & tables','two words','']
  assert.deepEqual(JSON.parse(await frameworkCommand(root,{specdd:exe},'specdd',args)),args)
  const local = path.join(root,'local-framework')
  await fs.mkdir(local)
  await fs.symlink(local,path.join(root,'.specdd'),process.platform === 'win32' ? 'junction' : 'dir')
  const id = store.register(root,'Path checks').id
  await assert.rejects(setupPlan(store,id,'SpecDD'),/linked path/)
  assert.deepEqual(await fs.readdir(local),[])
})

test('interrupted setup and agent runs keep their workspace lock until the native process exits', {timeout:90000}, async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'release-restart-'))
  const root = path.join(tmp,'Setup and turn recovery'), data = path.join(tmp,'metadata')
  await fs.mkdir(root); await fs.mkdir(data)
  t.after(() => fs.rm(tmp,{recursive:true,force:true,maxRetries:8,retryDelay:200}))
  const specdd = await cliFixture(tmp,'specdd','specdd/dist/main.js',`
const fs = require('node:fs')
if (process.argv[2] === '--version') console.log('1.2.0')
if (process.argv[2] === 'init') {
  if (fs.existsSync('fail-next')) {
    fs.unlinkSync('fail-next')
    console.error('release-test-private-marker')
    process.exit(7)
  }
  if (fs.existsSync('partial.txt')) {
    fs.mkdirSync('.specdd',{recursive:true})
    fs.writeFileSync('.specdd/bootstrap.md','Version: 1.0')
  } else {
    fs.writeFileSync('setup.pid',String(process.pid))
    fs.writeFileSync('partial.txt','Preserve local edits')
    const timer = setInterval(() => { if (fs.existsSync('finish-setup')) {clearInterval(timer);process.exit(0)} },50)
    setTimeout(() => process.exit(1),30000).unref()
  }
}`)
  const claude = await cliFixture(tmp,'claude','@anthropic-ai/claude-code/cli.js',`
const fs = require('node:fs')
require('node:readline').createInterface({input:process.stdin}).once('line',line => {
  if (JSON.parse(line).message.content.includes('Hold this turn')) {
    console.error('release-test-private-marker')
    fs.writeFileSync('agent.pid',String(process.pid))
    console.log(JSON.stringify({type:'stream_event',event:{delta:{type:'text_delta',text:'Waiting for release'}}}))
    const timer = setInterval(() => { if (fs.existsSync('finish-turn')) {clearInterval(timer);process.exit(0)} },50)
    setTimeout(() => process.exit(1),30000).unref()
  } else console.log(JSON.stringify({type:'result',subtype:'success',result:'Recovered'}))
})`)
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  const project = store.register(root,'Recovery','Claude Code').id
  store.setToolPaths({specdd,claude})
  const chat = store.createChat(project,'','Claude Code','Recovery').id
  store.db.close()
  const logs = []
  const log = text => logs.push(text)
  let server = await startServer(data,0,log)
  const base = server.url.origin + '/api/projects/' + project
  const request = async (route,body) => {
    const r = await fetch(base+route,body ? {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)} : {})
    return {status:r.status,data:await r.json()}
  }
  const restart = async () => {
    const port = server.url.port
    await server.stop('SIGKILL')
    server = await startServer(data,port,log)
  }
  const setup = '/framework-setup?framework=SpecDD', turns = '/chats/' + chat + '/turns'
  async function stillRunning(file) {
    const pid = Number(await fs.readFile(path.join(root,file),'utf8'))
    try { process.kill(pid,0); return true }
    catch (e) { assert.equal(e.code,'ESRCH'); return false }
  }
  try {
    await fs.writeFile(path.join(root,'fail-next'),'')
    const {token} = (await request(setup)).data
    const failed = await request(setup,{token})
    assert.equal(failed.status,422)
    assert.match(failed.data.error,/specdd init exited with code 7/)
    assert.doesNotMatch(failed.data.error,/release-test-private-marker/)
    const interrupted = request(setup,{token}).catch(() => {})
    await until(() => fs.access(path.join(root,'partial.txt')).then(() => true,() => false))
    await restart()
    await interrupted
    if (await stillRunning('setup.pid')) assert.match((await request(setup,{token})).data.error,/previous setup process/)
    await fs.writeFile(path.join(root,'finish-setup'),'')
    await until(async () => (await request(setup,{token:(await request(setup)).data.token})).data.ready)
    assert.equal(await fs.readFile(path.join(root,'partial.txt'),'utf8'),'Preserve local edits')

    const history = async () => (await request('/chats/' + chat)).data
    const first = await request(turns,{prompt:'Hold this turn'})
    assert.equal(first.status,202)
    await until(async () => (await history())[0]?.reply === 'Waiting for release')
    await restart()
    assert.equal((await history())[0].status,'interrupted')
    assert.equal((await history())[0].id,first.data.id)
    if (await stillRunning('agent.pid')) assert.match((await request(turns,{prompt:'Retry'})).data.error,/interrupted agent process/)
    await fs.writeFile(path.join(root,'finish-turn'),'')
    await until(async () => (await request(turns,{prompt:'Retry'})).status === 202)
    await until(async () => (await history()).at(-1).status === 'complete')
    assert.deepEqual((await history()).map(t => [t.status,t.reply]),[['interrupted','Waiting for release'],['complete','Recovered']])
    assert.doesNotMatch(JSON.stringify(await history()) + logs.join(''),/release-test-private-marker/)
  } finally {
    await fs.writeFile(path.join(root,'finish-setup'),'')
    await fs.writeFile(path.join(root,'finish-turn'),'')
    await server.stop()
  }
})

test('two editors retain a losing draft across a real branch switch and merge conflict', {timeout:90000}, async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'release-conflict-'))
  const root = path.join(tmp,'Notes & decisions'), native = path.join(root,'spec.md')
  t.after(() => fs.rm(tmp,{recursive:true,force:true,maxRetries:6,retryDelay:200}))
  await fs.mkdir(root)
  const git = (...args) => execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']})
  git('init','-b','main')
  git('config','user.name','Release Check')
  git('config','user.email','release@example.invalid')
  git('config','commit.gpgSign','false')
  git('config','core.autocrlf','false')
  await fs.writeFile(native,'# Notes\nOriginal decision.\n')
  git('add','spec.md'); git('commit','-m','Initial decision')
  git('switch','-c','alternate')
  await fs.writeFile(native,'# Notes\nAlternate decision.\n')
  git('commit','-am','Alternative wording')
  git('switch','main')
  const server = await startServer(path.join(tmp,'metadata'))
  let browser
  try {
    browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
    const page = await browser.newPage()
    const button = (p,name) => p.getByRole('button',{name,exact:true})
    await page.goto(server.url.href)
    await page.getByLabel('Project directory',{exact:true}).fill(root)
    await button(page,'Register project').last().click()
    await page.getByText('Original decision.',{exact:true}).selectText()
    await button(page,'Comment').click()
    await page.getByLabel('Comment options').click()
    await page.getByLabel('Line',{exact:true}).fill('2')
    await button(page,'Select line').click()
    await page.getByLabel('What to change, ask or point out').fill('Keep the rationale.')
    await button(page,'Save').click()
    await page.locator('.markdown [data-review-ids]').first().click()
    await page.locator('.inline-threads summary').first().click()
    await button(page,'Resolve').click()
    await button(page,'Approve').click()
    await page.locator('.document-review header strong').filter({hasText:'Approved'}).waitFor()
    const peer = await browser.newPage()
    await peer.goto(server.url.href)
    for (const p of [peer,page]) await button(p,'Edit file').click()
    await page.getByLabel('Document source').fill('# Notes\nUnsubmitted draft.\n')
    await peer.getByLabel('Document source').fill('# Notes\nMain decision.\n')
    await button(peer,'Save changes').click()
    await peer.getByText('Main decision.',{exact:true}).waitFor()
    await button(page,'View disk version').click()
    assert.match(await page.locator('.notice pre').textContent(),/Main decision/)
    assert.equal(await button(page,'Save changes').isDisabled(),true)
    git('commit','-am','Main wording')
    git('switch','alternate')
    await page.locator('.branch').filter({hasText:'alternate'}).waitFor()
    await page.locator('.notice pre').filter({hasText:'Alternate decision'}).waitFor()
    git('switch','main')
    assert.throws(() => git('merge','--no-edit','alternate'),e => e.status === 1)
    assert.match(git('status','--porcelain'),/UU spec.md/)
    const conflict = await fs.readFile(native,'utf8')
    await page.locator('.notice pre').filter({hasText:'<<<<<<< HEAD'}).waitFor()
    assert.equal(await page.locator('.notice pre').textContent(),conflict)
    assert.equal(await page.getByLabel('Document source').inputValue(),'# Notes\nUnsubmitted draft.\n')
    await peer.locator('.document-review header strong').filter({hasText:'Needs re-review'}).waitFor()
    await peer.locator('.all-comments > summary').click()
    await peer.locator('.all-comments .review-comment > summary').click()
    await peer.locator('.all-comments blockquote').filter({hasText:'Original decision.'}).waitFor()
    assert.equal(await fs.readFile(native,'utf8'),conflict)
    assert.match(git('ls-files','-u'),/spec.md/)
    const [project] = (await (await fetch(server.url.origin+'/api/state')).json()).projects
    const url = server.url.origin+'/api/projects/'+project.id+'/document?path=concurrent.md'
    const save = (revision,content) => fetch(url,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,content})})
    const created = await (await save(null,'Initial')).json()
    const responses = await Promise.all(['Writer one','Writer two'].map(content => save(created.revision,content)))
    assert.deepEqual(responses.map(r => r.status).sort(),[200,409])
    const winner = await responses.find(r => r.ok).json()
    assert.equal(await fs.readFile(path.join(root,'concurrent.md'),'utf8'),winner.content)
  } finally { await browser?.close(); await server.stop() }
})
