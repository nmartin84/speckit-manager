import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { spawn, execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createInterface } from 'node:readline'
import { codexRequest, codexSkills, claudeSkills, devinSkills } from '../server/skill-adapters.ts'
import { findTool } from '../server/environment.ts'
import { claudeDriver } from '../server/claude-agent.ts'
import { codexDriver } from '../server/codex-agent.ts'
import { devinDriver } from '../server/devin-agent.ts'
import { WorkspaceStore } from '../server/store.ts'
import { nativeSkillConfiguration } from '../server/skill-configuration.ts'
import { effectiveInventory, stageInventory } from '../server/skill-inventory.ts'
import { SkillLibrary } from '../server/skill-library.ts'
import { SkillInstaller } from '../server/skill-installation.ts'
import { readTree } from '../server/skill-packages.ts'
import { projectWorkspace,prepareTurn } from '../server/feature-workspace.ts'
import { changeWorkflow } from '../server/workflows.ts'
import { setTimeout as delay } from 'node:timers/promises'
import { answerPermission } from './native-permission.mjs'
import { chromium } from 'playwright'
import { agents, frameworks } from '../shared/environment.ts'
import { inspectEnvironment } from '../server/environment.ts'
import { startServer } from './local-server.mjs'

// Run explicitly: each case creates a real project and uses the configured local account.
const enabled = process.env.SPEC_MANAGER_RELEASE_MATRIX === '1'
let inventoryRecorded = false
const hash = text => createHash('sha256').update(text).digest('hex')
async function get(url) {
  const response = await fetch(url)
  assert.equal(response.status,200,new URL(url).pathname)
  return response.json()
}
function featureRow(page, scope) {
  return page.locator('button[data-scope=' + JSON.stringify(scope) + ']')
}

async function observeTurn(page, base, chat, previous, evidence) {
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    const turn = (await get(base + '/chats/' + chat)).at(-1)
    if (turn && turn.id !== previous) {
      if (turn.requests?.length) {
        await answerPermission(page,turn.requests[0])
        continue
      }
      if (turn.status !== 'running') {
        assert.equal(turn.status,'complete',turn.detail)
        assert.ok(turn.reply.trim(),'Missing agent reply')
        return turn
      }
      if (turn.reply || turn.events.some(e => typeof e !== 'string' || /^(File|Tool|Command) ·/.test(e))) evidence.stream = true
    }
    await delay(120)
  }
  throw Error('Native turn exceeded the three-minute release check.')
}

for (const agent of agents) for (const framework of frameworks) {
  test('live matrix · ' + agent + ' · ' + framework, { skip: !enabled, timeout: 650000 }, async t => {
    const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'spec-manager-release-'))
    const root = path.join(tmp,'Release project with spaces')
    const data = path.join(tmp,'metadata')
    let server, browser
    const evidence = { platform: process.platform, agent, framework, setup: false, discovery: '', stream: false }
    try {
      server = await startServer(data)
      const origin = server.url.origin
      assert.equal(server.url.hostname,'127.0.0.1')
      browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined })
      if (!inventoryRecorded) {
        const {tools} = await inspectEnvironment({},tmp)
        t.diagnostic(JSON.stringify({os:os.version(),release:os.release(),arch:os.arch(),browser:browser.version(),
          browserPath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || 'Playwright-managed headless Chromium',tools}))
        inventoryRecorded = true
      }
      const page = await browser.newPage()
      const field = name => page.getByLabel(name,{exact:true})
      const button = name => page.getByRole('button',{name,exact:true})
      await page.goto(origin)
      await page.getByLabel('Project source').selectOption('new')
      await field('Project directory').fill(root)
      await field('Initialize Git').check()
      await page.getByLabel('Coding agent').selectOption(agent)
      await field('Framework setup').selectOption(framework)
      await button('Create project').click()
      const setup = page.getByRole('dialog',{name:'Framework setup'})
      await setup.getByRole('status').waitFor()
      assert.ok(await setup.getByRole('button',{name:'Approve and run setup'}).count(),await setup.getByRole('status').innerText())
      await setup.getByRole('button',{name:'Approve and run setup'}).click()
      await setup.getByRole('status').filter({hasText:'Verified'}).or(setup.getByRole('alert')).first().waitFor({timeout:150000})
      if (await setup.getByRole('alert').count()) throw Error(await setup.getByRole('alert').first().innerText())
      evidence.setup = true
      await setup.getByLabel('Close dialog').click()
      const [project] = (await get(origin + '/api/state')).projects
      const base = origin + '/api/projects/' + project.id
      const fw = (await get(base + '/workspace')).frameworks.find(f => f.name === framework)
      const action = fw?.actions.find(a => a.scope === 'create')
      assert.ok(action,'Missing native creation action')
      Object.assign(evidence,{ discovery: action.invocation, frameworkVersion: fw.workflowVersion })
      await button('Project settings').click()
      await field('Allow workspace edits').check()
      await button('Save agent settings').click()
      await page.getByText('Project agent settings saved.').waitFor()
      await button('Workspace').click()
      await button('New feature').click()
      await field('Feature name').fill('Bookmark labels')
      const file = framework === 'SpecDD' ? 'labels.sdd' : 'specs/001-bookmark-labels/spec.md'
      await field('Feature description').fill('Specify bookmark labels. A user can add a label and list the labels on a bookmark. ' +
        'State briefly in chat what you will write, then create the native specification in this workspace. Use native file editing tools without shell commands where supported. ' +
        'The requested path is ' + file + '. Limit changes to specification artifacts. Do not implement the feature or contact a remote repository.')
      if (framework !== 'GitHub Spec Kit') await field('New specification path').fill(file)
      await button('Create feature').click()
      await page.locator('[data-chat][aria-current=true]').waitFor()
      const chat = await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat')
      const turn = await observeTurn(page,base,chat,null,evidence)
      const workspace = await get(base + '/workspace')
      // Feature discovery follows turn completion. Read the association after reconciliation.
      const reconciled = (await get(base + '/chats/' + chat)).find(item => item.id === turn.id)
      const feature = workspace.frameworks.find(f => f.name === framework)?.features.find(f => f.key === reconciled?.createdScope)
      const actual = feature?.documents.find(f => framework === 'SpecDD' ? f === file : f.endsWith('/spec.md'))
      assert.ok(actual,'No new specification associated. Discovered specs: ' +
        workspace.files.filter(f => f.endsWith('/spec.md') || f.endsWith('.sdd')).join(', ') + '. ' + reconciled?.detail)
      const source = await fs.readFile(path.join(root,actual),'utf8')
      assert.match(source,/bookmark/i)
      await page.locator('#turn-' + turn.id + ' .chat-message:not(.user-message) > :first-child').waitFor()
      Object.assign(evidence,{file:actual,revision:hash(source),model:turn.model,effort:turn.effort})
      assert.ok(evidence.stream,'Only the final response was observed')

      if (agent !== 'Devin CLI' || framework !== 'SpecDD') return
      await featureRow(page, feature.key).click()
      const review = page.locator('.guided-actions').getByRole('button', { name: 'Review specification', exact: true, includeHidden: true })
      await review.waitFor({ state: 'attached' })
      if (!await review.isVisible()) await page.getByText('Other stages', { exact: true }).click()
      await review.click()
      assert.match(await field('Message').inputValue(),/review/i)
      const guidedChat = await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat')
      assert.equal((await get(base + '/chats/' + guidedChat)).length,0)
      await field('Message').fill((await field('Message').inputValue()) + '\nReview the bookmark requirements in one sentence without making edits.')
      await button('Send to Devin CLI').click()
      const guided = await observeTurn(page,base,guidedChat,null,{stream:false})
      assert.equal(guided.stage,'review')
      assert.equal((await get(base + '/chats/' + guidedChat)).length,1)
      await button('Review').click()
      await field('Line').fill('1')
      await button('Select line').click()
      await field('Review comment').fill('Add this exact requirement to the Must section: "Duplicate bookmark labels are ignored." Edit only labels.sdd.')
      await button('Add comment').click()
      await page.locator('.all-comments').waitFor()
      await button('Submit feedback to agent').click()
      await button('Send feedback').click()
      await page.locator('.turn p').filter({hasText:'Address the following review feedback'}).waitFor()
      const featureChat = await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat')
      const feedback = await observeTurn(page,base,featureChat,guided.id,{stream:false})
      const revised = await fs.readFile(path.join(root,actual),'utf8')
      assert.notEqual(revised,source)
      assert.match(revised,/duplicate/i)
      await page.getByText(/Revision history and changes \([2-9]/).click()
      await field('Revision diff').filter({hasText:/duplicate/i}).waitFor()
      await page.locator('.all-comments > summary').click()
      await page.locator('.all-comments .review-comment > summary').click()
      await button('Resolve').click()
      await button('Approve').click()
      await page.locator('.document-review header strong').filter({hasText:'Approved'}).waitFor()
      const port = server.url.port
      await server.stop()
      server = await startServer(data,port)
      await page.reload()
      await featureRow(page, feature.key).click()
      await button('Review').click()
      await page.locator('.document-review header strong').filter({hasText:'Approved'}).waitFor()
      await page.locator('[data-chat][aria-current=true]').waitFor()
      assert.equal(await page.locator('[data-chat][aria-current=true]').getAttribute('data-chat'),featureChat)
      const history = await get(base + '/chats/' + featureChat)
      assert.equal(history.at(-1).id,feedback.id)
      assert.equal(await fs.readFile(path.join(root,actual),'utf8'),revised)
      await field('Message').fill('What change did you just make? Answer in one sentence without using tools.')
      await button('Send to Devin CLI').click()
      const resumed = await observeTurn(page,base,featureChat,feedback.id,{stream:false})
      assert.match(resumed.reply,/duplicate|already|repeat/i)
      evidence.reviewedRevision = hash(revised)
    } catch (error) {
      evidence.failure = error.message.split('\n')[0]
      throw error
    } finally {
      t.diagnostic(JSON.stringify(evidence))
      await browser?.close()
      await server?.stop()
      await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:200})
    }
  })
}

// Local transport probes inspect what the native program resolves, without a paid model or a real home.
const probeSkills = process.env.SPEC_MANAGER_TEST_SKILL_TRANSPORTS === '1'
async function probeDriver(executable, factory, input, env, ask = async () => 'Decline') {
  let child, thread = '', failure = '', submitted = false
  const seen = []
  const driver = factory(input,{
    send(msg) {
      if (msg.method === 'session/prompt' || msg.method === 'turn/start') submitted = true
      child.stdin.write(JSON.stringify(msg) + '\n')
    },
    session(id) { thread = id }, settings() {}, text(value) { seen.push(value) }, event() {}, fileChange() {},
    withdraw() {}, ask,finish(error) { failure = error || ''; child.stdin.end() },
  })
  child = spawn(executable,driver.args,{cwd:input.cwd,env,windowsHide:true,stdio:['pipe','pipe','pipe']})
  let diagnostic = ''
  child.stderr.on('data',chunk => {
    const line = chunk.toString()
    if (/authenticat|sign.?in|log.?in|not logged/i.test(line)) diagnostic = 'Native sign-in required'
    else if (/not found|no such file|cannot find/i.test(line)) diagnostic ||= 'Native runtime unavailable in isolated profile'
    else if (/unknown argument|unexpected argument/i.test(line)) diagnostic ||= 'Native CLI rejected transport arguments'
  })
  const timeout = setTimeout(() => { failure = 'Timed out'; child.kill() },18000)
  try {
    child.stdin.on('error',() => {})
    const end = once(child,'close')
    createInterface({input:child.stdout}).on('line',line => { try { driver.receive(JSON.parse(line)) } catch { child.kill() } })
    driver.start()
    await end
    return {thread,failure:failure || diagnostic || (child.exitCode ? 'Native exit ' + child.exitCode : ''),submitted,text:seen.join('')}
  } finally { clearTimeout(timeout); child.kill() }
}

test('live skill catalog · Codex app-server · duplicate paths in the actual cwd', {skip:!probeSkills}, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'codex-skill-probe-'))
  const env = {...process.env}, marker = randomUUID(), requests = []
  const endpoint = createServer(async (req,res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    requests.push(Buffer.concat(chunks).toString())
    res.writeHead(400,{'Content-Type':'application/json'}); res.end(JSON.stringify({error:{message:'End of isolated probe.'}}))
  })
  endpoint.listen(0,'127.0.0.1')
  await once(endpoint,'listening')
  try {
    const home = path.join(root,'home'), repo = path.join(root,'repo')
    for (const base of [home,repo]) {
      const dir = path.join(base,'.agents/skills/notes')
      await fs.mkdir(dir,{recursive:true})
      await fs.writeFile(path.join(dir,'SKILL.md'),'---\nname: notes\ndescription: Read test notes.\n---\n' + (base === repo ? marker : 'Personal notes'))
    }
    execFileSync('git',['init','-q'],{cwd:repo,windowsHide:true})
    process.env.HOME = home; process.env.USERPROFILE = home; process.env.CODEX_HOME = path.join(home,'.codex')
    await fs.mkdir(process.env.CODEX_HOME)
    // Mark only the disposable repository trusted so project skills participate in startup discovery.
    await fs.writeFile(path.join(process.env.CODEX_HOME,'config.toml'),[
      'model_provider = "probe"','model = "gpt-5"','[model_providers.probe]','name = "Local test"',
      'base_url = "http://127.0.0.1:' + endpoint.address().port + '/v1"','wire_api = "responses"',
      '[projects.' + JSON.stringify(repo) + ']','trust_level = "trusted"',
    ].join('\n'))
    const version = execFileSync(findTool('codex',{}),['--version'],{encoding:'utf8',windowsHide:true}).trim()
    const copies = (await codexSkills(repo,{})).filter(r => r.name === 'notes')
    const observed = copies.map(r => [r.scope,r.enabled])
    t.diagnostic(JSON.stringify({platform:process.platform,version,transport:'app-server skills/list',observed}))
    assert.ok(copies.some(c => !path.relative(c.path,path.join(repo,'.agents/skills/notes/SKILL.md'))))
    if (!copies.some(c => !path.relative(c.path,path.join(home,'.agents/skills/notes/SKILL.md')))) {
      t.diagnostic('The isolated home copy was absent from this native catalog. Keep that location unavailable in the picker.')
    }
    let session = ''
    for (const resumed of [false,true]) {
      requests.length = 0
      const result = await probeDriver(findTool('codex',{}),codexDriver,{cwd:repo,session,prompt:'$notes',model:'gpt-5',writable:false,
        skills:[{name:'notes',path:path.join(repo,'.agents/skills/notes/SKILL.md')}]},process.env)
      session = result.thread
      const expanded = requests.some(body => body.includes(marker))
      t.diagnostic(JSON.stringify({resumed,submitted:result.submitted,expanded,observedRequests:requests.length}))
      assert.ok(result.submitted && session)
      assert.ok(expanded,'Native request must contain the selected package instructions')
    }
    const skillPath = path.join(repo,'.agents/skills/notes/SKILL.md')
    await codexRequest(repo,{},'skills/config/write',{path:skillPath,enabled:false})
    const disabled = (await codexSkills(repo,{})).find(s => !path.relative(skillPath,s.path))
    assert.equal(disabled?.enabled,false)
    const config = await codexRequest(repo,{},'config/read',{cwd:repo,includeLayers:true})
    const layer = config.layers.find(l => l.name.type === 'user' && !l.name.profile)
    const entries = layer.config.skills.config
    assert.ok(entries.some(s => typeof s.path === 'string' && !path.relative(s.path,skillPath) && s.enabled === false))
    const write = {keyPath:'skills.config',mergeStrategy:'replace',filePath:layer.name.file,expectedVersion:layer.version,
      value:entries.map(s => ({...s,enabled:true}))}
    await codexRequest(repo,{},'config/value/write',write)
    assert.equal((await codexSkills(repo,{})).find(s => !path.relative(skillPath,s.path)).enabled,true)
    await assert.rejects(codexRequest(repo,{},'config/value/write',{...write,value:entries}))
    const store = new WorkspaceStore(path.join(root,'workspace.sqlite'))
    try {
      const project = store.register(repo,'Probe','Codex').id
      const manager = nativeSkillConfiguration(store)
      const selection = {project,destination:path.dirname(skillPath),enabled:false}
      const preview = await manager.preview(selection)
      assert.equal((await codexSkills(repo,{})).find(s => s.path === skillPath)?.enabled,true)
      assert.equal((await manager.apply(preview.token)).confirmed,true)
      await assert.rejects(manager.apply(preview.token),/Refresh/)
      const enable = await manager.preview({...selection,enabled:true})
      await fs.appendFile(enable.file,'\n# Independent configuration edit\n')
      await assert.rejects(manager.apply(enable.token),/changed/)
      assert.equal((await manager.apply((await manager.preview({...selection,enabled:true})).token)).confirmed,true)
      store.db.prepare('UPDATE projects SET writable=1 WHERE id=?').run(project)
      const library = new SkillLibrary(store,root), installer = new SkillInstaller(library)
      const revision = library.publish(readTree(path.dirname(skillPath)),{kind:'directory',locator:path.dirname(skillPath),subdirectory:''},{})
      await fs.mkdir(path.join(repo,'specs/notes'),{recursive:true})
      await fs.mkdir(path.join(repo,'.specify/memory'),{recursive:true})
      await fs.writeFile(path.join(repo,'specs/notes/spec.md'),'# Notes')
      await fs.writeFile(path.join(repo,'.specify/memory/constitution.md'),'# Ratified')
      const workspace = async () => (await projectWorkspace(store,project)).frameworks[0]
      let fw = await workspace()
      const change = input => store.transaction(() => changeWorkflow(store,project,fw,fw.features[0],input))
      const base = change({operation:'export',workflow:fw.defaultWorkflow})
      const stage = {...base.stages[0],id:'notes',label:'Notes',kind:'prompt',scope:'feature',instruction:'Check notes',readOnly:true,
        skills:[{packageId:revision.packageId,name:revision.name,source:revision.source.locator,level:'required'}],
        skillInstructions:'Read the headings.',needs:[],inputs:[],outputs:[],next:[],command:'',completion:'submission',validation:'none'}
      const version = change({operation:'publish',definition:{name:'Notes with skill',framework:fw.name,stages:[stage]}})
      fw = await workspace()
      const target = {scope:fw.features[0].key,target:version.id,expected:fw.features[0].guidance.workflow}
      const transition = change({...target,operation:'preview'})
      assert.equal(transition.rows.find(r => r.id === 'notes').after,'blocked')
      change({...target,operation:'apply',token:transition.token})
      const install = installer.preview({project,packageId:revision.packageId,revision:revision.id,action:'install',scope:'project'})
      assert.equal(install.owner,'external')
      installer.apply(install.token)
      fw = await workspace()
      const guided = fw.features[0].guidance.stages[0]
      assert.match(guided.prompt,/\$notes/)
      assert.match(guided.prompt,/Read the headings/)
      assert.equal(guided.skillBindings[0].destination,path.dirname(skillPath))
      const prepared = await prepareTurn(store,project,target.scope,guided.prompt,{id:'notes',framework:fw.name,workflow:version.id})
      assert.equal(prepared.skillBindings[0].fingerprint,guided.skillBindings[0].fingerprint)
      assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM turns').get().n,0)
      installer.apply(installer.preview({project,packageId:revision.packageId,revision:revision.id,action:'remove',scope:'project'}).token)
      assert.equal((await workspace()).features[0].guidance.stages[0].state,'blocked')
    } finally { store.db.close() }
    t.diagnostic('Path-specific enable and disable verified in fresh app-server processes. Stale config version rejected.')
  } finally {
    endpoint.close()
    for (const key of ['HOME','USERPROFILE','CODEX_HOME']) if (env[key] === undefined) delete process.env[key]; else process.env[key] = env[key]
    await fs.rm(root,{recursive:true,force:true,maxRetries:6,retryDelay:100})
  }
})

test('live skill probe · Claude stream-JSON · inspect expansion at the local Messages endpoint', {skip:!probeSkills,timeout:65000}, async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'claude-skill-probe-'))
  const home = path.join(tmp,'home'), repo = path.join(tmp,'repo')
  const marker = randomUUID(), requests = []
  const endpoint = createServer(async (req,res) => {
    const chunks = []
    for await (const chunk of req) chunks.push(chunk)
    if (req.url?.startsWith('/v1/messages') && !req.url.includes('count_tokens')) requests.push(Buffer.concat(chunks).toString())
    res.writeHead(400,{'Content-Type':'application/json'})
    res.end(JSON.stringify({type:'error',error:{type:'invalid_request_error',message:'End of isolated skill probe.'}}))
  })
  endpoint.listen(0,'127.0.0.1')
  await once(endpoint,'listening')
  try {
    await fs.mkdir(home)
    const folder = path.join(repo,'.claude/skills/notes-probe')
    await fs.mkdir(folder,{recursive:true})
    await fs.writeFile(path.join(folder,'SKILL.md'),'---\nname: notes-probe\ndescription: Review example notes.\n---\nReturn ' + marker)
    const executable = findTool('claude',{})
    assert.ok(executable)
    const previous = process.env.CLAUDE_CONFIG_DIR
    process.env.CLAUDE_CONFIG_DIR = path.join(home,'.claude')
    try { assert.ok((await claudeSkills(repo,{})).some(c => c.name === 'notes-probe' && c.description.endsWith('(project)'))) }
    finally { if (previous === undefined) delete process.env.CLAUDE_CONFIG_DIR; else process.env.CLAUDE_CONFIG_DIR = previous }
    const version = execFileSync(executable,['--version'],{encoding:'utf8',windowsHide:true}).trim()
    const second = path.join(repo,'.claude/skills/second-probe'), otherMarker = randomUUID()
    await fs.mkdir(second,{recursive:true})
    await fs.writeFile(path.join(second,'SKILL.md'),'---\nname: second-probe\ndescription: Second test.\n---\nReturn ' + otherMarker)
    let session = ''
    for (const [writable,stack,resume] of [[true,false,false],[true,true,false],[true,false,true],[false,false,false]]) {
      requests.length = 0
      let child
      const driver = claudeDriver({cwd:repo,session:resume ? session : '',prompt:stack ? '/notes-probe /second-probe' : '/notes-probe',writable}, {
        send:frame => child.stdin.write(JSON.stringify(frame) + '\n'), session(id) { session = id },settings() {},text() {},event() {},finish() { child.stdin.end() },
      })
      child = spawn(executable,driver.args,{cwd:repo,env:{...process.env,HOME:home,USERPROFILE:home,CLAUDE_CONFIG_DIR:path.join(home,'.claude'),
        ANTHROPIC_API_KEY:'local-test-only',CLAUDE_CODE_OAUTH_TOKEN:'',ANTHROPIC_AUTH_TOKEN:'',
        ANTHROPIC_BASE_URL:'http://127.0.0.1:' + endpoint.address().port,CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:'1',
      },stdio:['pipe','pipe','ignore'],windowsHide:true})
      const timeout = setTimeout(() => child.kill(),22000)
      try {
        child.stdin.on('error',() => {})
        createInterface({input:child.stdout}).on('line',line => { try { driver.receive(JSON.parse(line)) } catch { child.kill() } })
        const exit = once(child,'close')
        child.stdin.write(JSON.stringify({type:'control_request',request_id:'probe',request:{subtype:'initialize'}}) + '\n')
        createInterface({input:child.stdout}).on('line',line => {
          try {
            const msg = JSON.parse(line)
            if (msg.type === 'control_response' && msg.response?.request_id === 'probe') {
              t.diagnostic(JSON.stringify({commands:msg.response.response?.commands?.filter(c => c.name === 'notes-probe')}))
              driver.start()
            }
          } catch { child.kill() }
        })
        await exit
        const expanded = requests.some(body => body.includes(marker))
        t.diagnostic(JSON.stringify({version,platform:process.platform,transport:'stream-JSON',writable,stack,resume,requests:requests.length,expanded,secondExpanded:requests.some(body => body.includes(otherMarker))}))
        // A literal slash or a synthetic reply cannot establish command expansion.
        if (version.startsWith('2.1.263 ')) {
          assert.equal(expanded,writable)
          if (stack) assert.ok(!requests.some(body => body.includes(otherMarker)),'Recheck stacking support for this version.')
        } else if (writable && !expanded) t.diagnostic('Explicit skill invocation unverified for this configuration.')
      } finally { clearTimeout(timeout); child.kill() }
    }
  } finally { endpoint.close(); await fs.rm(tmp,{recursive:true,force:true,maxRetries:6,retryDelay:100}) }
})

test('live skill probe · Devin ACP · isolated Ask session', {skip:!probeSkills,timeout:45000}, async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(),'devin-skill-probe-'))
  try {
    const home = path.join(tmp,'home'), repo = path.join(tmp,'repo'), marker = randomUUID()
    const folder = path.join(repo,'.devin/skills/notes-probe')
    await fs.mkdir(folder,{recursive:true}); await fs.mkdir(home)
    await fs.writeFile(path.join(folder,'SKILL.md'),'---\nname: notes-probe\ndescription: Probe a skill.\ntriggers: [user]\n---\nReply with this value only: ' + marker)
    const exe = findTool('devin',{}), version = execFileSync(exe,['--version'],{encoding:'utf8',windowsHide:true}).trim()
    const env = {...process.env,HOME:home,USERPROFILE:home,APPDATA:home,LOCALAPPDATA:home,XDG_CONFIG_HOME:home}
    for (const key of Object.keys(env)) if (/^(DEVIN_|COGNITION_|CODEIUM_)/.test(key)) delete env[key]
    const result = await probeDriver(exe,devinDriver,{cwd:repo,session:'',prompt:'/notes-probe',writable:false},env)
    t.diagnostic(JSON.stringify({version,platform:process.platform,transport:'ACP',session:!!result.thread,submitted:result.submitted,
      explicitSelection:result.text.includes(marker) ? 'observed' : 'unverified',failure:result.failure}))
  } finally { await fs.rm(tmp,{recursive:true,force:true,maxRetries:5,retryDelay:100}) }
})

// Uses an authenticated account, a temporary project and a read-only loopback MCP tool.
test('signed-in Devin invokes a project skill and its HTTP MCP tool', {
  skip:process.env.SPEC_MANAGER_TEST_DEVIN_MCP !== '1',timeout:90000,
}, async () => {
  const repo = await fs.mkdtemp(path.join(os.tmpdir(),'devin-skill-mcp-'))
  const folder = path.join(repo,'.devin/skills/check-local-mcp')
  const skill = {name:'check-local-mcp',path:path.join(folder,'SKILL.md'),description:'Check the local test service.'}
  const exe = findTool('devin',{})
  const tool = 'read_fixture_token'
  let marker = '', called = false
  const requests = []
  const endpoint = createServer(async (req,res) => {
    if (req.method !== 'POST') { res.writeHead(405).end(); return }
    const chunks = []
    for await (const c of req) chunks.push(c)
    const msg = JSON.parse(Buffer.concat(chunks).toString())
    requests.push(msg.method)
    if (msg.id === undefined) { res.writeHead(202).end(); return }
    let result
    if (msg.method === 'initialize') result = {protocolVersion:msg.params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'test-fixture',version:'1'}}
    if (msg.method === 'tools/list') result = {tools:[{name:tool,description:'Return the current test token.',inputSchema:{type:'object',properties:{}},annotations:{readOnlyHint:true}}]}
    if (msg.method === 'tools/call' && msg.params.name === tool) { called = true; result = {content:[{type:'text',text:marker}]} }
    res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({jsonrpc:'2.0',id:msg.id,...(result ? {result} : {error:{code:-32601,message:'Unknown method'}})}))
  })
  try {
    endpoint.listen(0,'127.0.0.1'); await once(endpoint,'listening')
    await fs.mkdir(folder,{recursive:true})
    await fs.writeFile(skill.path,'---\nname: '+skill.name+'\ndescription: '+skill.description+'\ntriggers: [user]\n---\nCall read_fixture_token from fixture_cg once, then reply with just the returned token. Use no other tools.')
    const config = JSON.stringify({mcpServers:{fixture_cg:{disabled:false,url:'http://127.0.0.1:'+endpoint.address().port+'/mcp',headers:{Accept:'application/json,text/event-stream'}}}})
    for (const file of ['mcp_settings.json','mcp.json']) await fs.writeFile(path.join(folder,file),config)
    const servers = execFileSync(exe,['mcp','list'],{cwd:repo,encoding:'utf8',windowsHide:true})
    assert.ok(!servers.includes('fixture_cg'),'Skill package files registered an MCP server')
    const native = (await devinSkills(repo,{})).find(c => c.name === skill.name)
    assert.equal(native?.destination,folder); assert.equal(native.user,true)
    const store = new WorkspaceStore(':memory:')
    try {
      const project = store.register(repo,'Local MCP probe','Devin CLI')
      const inventory = await effectiveInventory(store,project.id)
      assert.equal(inventory.copies.find(c => c.destination === folder)?.callable,true)
      assert.equal(stageInventory(store,project.id,'').copies.find(c => c.destination === folder)?.callable,true)
    } finally { store.db.close() }
    let session = ''
    for (const file of ['.mcp.json','.devin/mcp_config.json']) {
      called = false; requests.length = 0; marker = randomUUID()
      await fs.writeFile(path.join(repo,file),config)
      const result = await probeDriver(exe,devinDriver,{cwd:repo,session,writable:true,
        prompt:'/'+skill.name+'\n\nReport the current token.',skills:[skill]},process.env,
        async (_id,_label,description,options) => description.includes(tool) && options.length >= 3 ? options[0] : 'Cancel request')
      assert.equal(result.failure,'',file+' · '+result.failure)
      assert.equal(called,true,file+' · MCP requests '+requests.join(', ')+' · '+result.text.slice(0,450))
      assert.ok(result.text.includes(marker),file+' · tool reply did not reach chat')
      session = result.thread
      assert.ok(session)
      await fs.unlink(path.join(repo,file))
    }
  } finally { endpoint.close(); await fs.rm(repo,{recursive:true,force:true,maxRetries:5,retryDelay:100}) }
})
