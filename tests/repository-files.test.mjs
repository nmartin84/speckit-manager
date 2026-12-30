import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright'
import { WorkspaceStore } from '../server/store.ts'
import { maxBytes } from '../server/repository.ts'
import { maxImageBytes } from '../shared/chat-images.ts'
import { repositoryFile, repositoryFiles } from '../server/repository-files.ts'
import { startServer } from './local-server.mjs'

async function fixture(t, close) {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'repository-files-')))
  const root = path.join(tmp, 'project'), data = path.join(tmp, 'profile')
  t.after(async () => {
    await close?.()
    await fs.rm(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 150 })
  })
  await fs.mkdir(data)
  await fs.mkdir(path.join(root, 'empty'), { recursive: true })
  async function write(name, content) {
    const target = path.join(root, name)
    await fs.mkdir(path.dirname(target), { recursive: true })
    await fs.writeFile(target, content)
  }
  return { root, data, write, list: () => repositoryFiles(root, data), read: name => repositoryFile(root, name, data) }
}

test('repository inventory and direct reads enforce project and nested ignore rules', async t => {
  const { root, write, list, read } = await fixture(t)
  const excluded = ['.git/config', '.git/info/exclude', '.spec-manager/app', '.env', '.env.local', '.npmrc',
    '.aws/config', 'src/credentials.json', 'src/.ssh/id_ed25519', 'id_rsa', 'client.pem', 'client.key',
    'node_modules/pkg/a.js', 'dist/index.html', 'private/tmp.txt', 'test.log', 'local-cache', 'src/ignored.txt']
  for (const name of excluded) await write(name, 'private')
  await write('.git/info/exclude', 'local-cache\n')
  await write('.gitignore', 'private/\n*.log\n')
  await write('src/.gitignore', 'ignored.txt\n!important.log\n')
  await write('src/important.log', 'visible')
  await write('renamed.txt', '-----BEGIN OPENSSH PRIVATE KEY-----')
  await fs.link(path.join(root,'client.key'),path.join(root,'alias.txt'))
  await write('../outside/data', 'private')
  await fs.symlink(path.join(root,'../outside'), path.join(root,'linked'), 'junction')
  const names = await list()
  assert.ok(names.includes('empty/'))
  assert.ok(names.includes('src/important.log'))
  assert.equal((await read('src/important.log')).content, 'visible')
  for (const name of [...excluded, 'renamed.txt', 'alias.txt', 'linked/', 'linked/data', '../outside/data', 'src/../.env', 'src//important.log',
    'src\\important.log', '/.env', 'src/important.log:stream', 'src', '']) {
    assert.ok(!names.includes(name), name)
    await assert.rejects(read(name), error => [403,404].includes(error.status), name)
  }
  await write('src/.gitignore', '*.log\n')
  await assert.rejects(read('src/important.log'))
  assert.ok(!(await list()).includes('src/important.log'))
  await fs.rename(root, root + '-old')
  await fs.symlink(root + '-old', root, 'junction')
  await assert.rejects(list(), {status:403})
  await assert.rejects(read('src/important.log'), {status:403})
})

test('repository reader handles saved text, size, encoding, changed files and removals', async t => {
  const { root, write, read } = await fixture(t)
  await write('LICENSE', '© Example\r\n\tsecond line\n')
  assert.equal((await read('LICENSE')).content, '© Example\r\n\tsecond line\n')
  await write('LICENSE', 'new')
  assert.equal((await read('LICENSE')).content, 'new')
  await write('max.txt', 'a'.repeat(maxBytes))
  assert.equal((await read('max.txt')).content.length, maxBytes)
  await fs.appendFile(path.join(root, 'max.txt'), 'b')
  await assert.rejects(read('max.txt'), {status:413})
  await write('binary', Buffer.from([1,0,2]))
  await write('legacy', Buffer.from([255,255]))
  await assert.rejects(read('binary'), /Binary/)
  await assert.rejects(read('legacy'), /UTF-8/)
  await write('renamed.txt', '-----BEGIN OPENSSH PRIVATE KEY-----')
  await assert.rejects(read('renamed.txt'), {status:403})
  await fs.unlink(path.join(root,'LICENSE'))
  await assert.rejects(read('LICENSE'), {status:404})
})

test('repository saves recheck access and revisions, preserve file format and invalidate document approvals', async t => {
  let server
  const { root, data, write } = await fixture(t, () => server?.stop())
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  const id = store.register(root,'Files','Codex').id
  store.db.close()
  await write('app.ts','\uFEFFlet x = 1\r\n')
  await write('spec.md','# Original')
  await write('binary.bin',Buffer.from([0,1]))
  await write('.env.local','private')
  await write('.agents/skills/sample/SKILL.md','managed')
  await write('../outside/app.ts','outside')
  await fs.symlink(path.join(root,'../outside'),path.join(root,'linked'),'junction')
  const target = path.join(root,'app.ts')
  if (process.platform !== 'win32') await fs.chmod(target,0o751)
  server = await startServer(data)
  const base = server.url.origin+'/api/projects/'+id
  const url = name => base+'/repository-file?path='+encodeURIComponent(name)
  const get = async name => (await fetch(url(name))).json()
  const put = (name,revision,content) => fetch(url(name),{
    method:'PUT', headers:{'Content-Type':'application/json'}, body:JSON.stringify({revision,content}),
  })
  const source = await get('app.ts')
  assert.equal(source.content,'let x = 1\r\n')
  assert.ok(source.revision)
  for (const [name,status] of [['.env.local',403],['../outside/app.ts',403],['linked/app.ts',404],
    ['missing.ts',404],['binary.bin',415],['.agents/skills/sample/SKILL.md',403]]) {
    assert.equal((await put(name,source.revision,'new')).status,status,name)
  }
  assert.ok((await get('.agents/skills/sample/SKILL.md')).readOnly)
  const active = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  try {
    const chat = active.createChat(id,'','Codex','Busy project')
    const turn = active.beginTurn(id,chat.id,'Busy',{model:'',effort:''},'','write')
    const busy = await put('app.ts',source.revision,'blocked')
    assert.equal(busy.status,409)
    assert.match((await busy.json()).error,/conversation is running/)
    active.updateTurn(turn,'complete','','')
  } finally { active.db.close() }
  await fs.chmod(target,0o444)
  try {
    assert.ok((await get('app.ts')).readOnly)
    assert.equal((await put('app.ts',source.revision,'blocked')).status,403)
  } finally { await fs.chmod(target,0o751) }
  assert.equal((await put('app.ts',null,'new')).status,400)
  assert.equal((await put('app.ts',source.revision,'bad\0data')).status,400)
  assert.equal((await put('app.ts',source.revision,'-----BEGIN PRIVATE KEY-----')).status,400)
  assert.equal((await put('app.ts',source.revision,'x'.repeat(maxBytes))).status,413)
  await write('.gitignore','app.ts\n')
  assert.equal((await put('app.ts',source.revision,'ignored')).status,404)
  await write('.gitignore','')
  assert.equal(await fs.readFile(target,'utf8'),'\uFEFFlet x = 1\r\n')
  const responses = await Promise.all(['first','second'].map(value => put('app.ts',source.revision,value+'\n')))
  assert.deepEqual(responses.map(r=>r.status).sort(),[200,409],await responses.find(r=>!r.ok)?.text())
  const saved = await responses.find(r=>r.ok).json()
  assert.notEqual(saved.revision,source.revision)
  assert.match(saved.content,/^(first|second)\r\n$/)
  assert.equal(await fs.readFile(target,'utf8'),'\uFEFF'+saved.content)
  if (process.platform !== 'win32') assert.equal((await fs.stat(target)).mode & 0o777,0o751)
  assert.equal((await fs.readdir(root)).filter(n=>n.endsWith('.tmp')).length,0)
  await fs.unlink(target)
  assert.equal((await put('app.ts',saved.revision,'restore')).status,404)
  await assert.rejects(fs.stat(target),{code:'ENOENT'})
  const reviewUrl = base+'/review?path=spec.md'
  const review = await (await fetch(reviewUrl)).json()
  const approval = await fetch(reviewUrl,{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({...review,operation:'approve'})})
  assert.equal(approval.status,200)
  assert.equal((await put('spec.md',review.revision,'# Changed')).status,200)
  assert.equal((await (await fetch(reviewUrl)).json()).status,'Needs re-review')
})

test('repository images require eligible paths and matching signatures and cannot be saved as text', async t => {
  let server
  const { root, data, write, list } = await fixture(t, () => server?.stop())
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  const id = store.register(root,'Images','Codex').id
  store.db.close()
  const png = await fs.readFile(new URL('../public/folded-s-512.png', import.meta.url))
  await write('logo.PNG',png)
  await write('mismatch.jpg',png)
  await write('fake.png','<svg onload="alert(1)"/>')
  await write('big.png',Buffer.alloc(maxImageBytes+1))
  await write('assets/.gitignore','ignored.png\n')
  await write('assets/ignored.png',png)
  await write('assets/private.png',Buffer.concat([png, Buffer.from('\n-----BEGIN PRIVATE KEY-----')]))
  await write('credentials.png',png)
  await write('../outside/other.png',png)
  await fs.symlink(path.join(root,'../outside'),path.join(root,'linked'),'junction')
  const names = await list()
  server = await startServer(data)
  const url = file => server.url.origin+'/api/projects/'+id+'/repository-file?path='+encodeURIComponent(file)
  const response = await fetch(url('logo.PNG'))
  assert.equal(response.headers.get('cache-control'),'no-store')
  assert.deepEqual(await response.json(),{image:{mimeType:'image/png',data:png.toString('base64'),size:png.length}})
  for (const name of ['assets/ignored.png','credentials.png','linked/other.png','../outside/other.png']) {
    assert.ok(!names.includes(name))
    assert.ok([403,404].includes((await fetch(url(name))).status))
  }
  for (const [name,status] of [['fake.png',415],['mismatch.jpg',415],['big.png',413],['assets/private.png',403]])
    assert.equal((await fetch(url(name))).status,status,name)
  const put = await fetch(url('logo.PNG'),{method:'PUT',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({content:'replacement',revision:'invalid'})})
  assert.equal(put.status,403)
  assert.deepEqual(await fs.readFile(path.join(root,'logo.PNG')),png)
  await write('.gitignore','logo.PNG\n')
  assert.equal((await fetch(url('logo.PNG'))).status,404)
})

async function checkImages({page, mobile, use, button, filter, write, root}) {
  const reader = page.locator('.repo-reader')
  const image = reader.getByRole('img')
  await use('Clear filter')
  await use('assets')
  if (mobile) await use('assets/logo.png')
  else await button('assets/logo.png').click()
  await image.waitFor()
  assert.equal(await image.getAttribute('alt'),'assets/logo.png')
  assert.equal(await reader.locator('.repo-path').textContent(),'assets/logo.png')
  assert.equal(await reader.locator('textarea').count(),0)
  assert.equal(await button('Save changes').count(),0)
  assert.equal(await button('Wrap long lines').count(),0)
  await reader.getByText(/PNG · 512 × 512/).waitFor()
  const fits = () => image.evaluate(node => {
    const pane = node.parentElement
    return pane.scrollWidth <= pane.clientWidth && pane.scrollHeight <= pane.clientHeight &&
      Math.abs(node.width - node.height * node.naturalWidth / node.naturalHeight) <= 1
  })
  assert.ok(await fits())
  if (process.env.SPEC_MANAGER_VISUAL_OUTPUT) await page.screenshot({path:path.join(process.env.SPEC_MANAGER_VISUAL_OUTPUT,
    mobile?'image-phone.png':'image-desktop.png')})
  await use('Actual size')
  assert.equal(await image.evaluate(node => node.width),512)
  await use('Fit to view')
  assert.ok(await fits())
  await write('assets/logo.png',await fs.readFile(new URL('../public/folded-s-192.png',import.meta.url)))
  await use('Refresh file')
  await reader.getByText(/PNG · 192 × 192/).waitFor()
  await write('assets/logo.png',Buffer.from('89504e470d0a1a0a','hex'))
  await use('Refresh file')
  await reader.getByText(/could not be decoded/).waitFor()
  assert.equal(await image.count(),0)
  await fs.unlink(path.join(root,'assets/logo.png'))
  await use('Refresh file')
  await reader.getByText(/removed or is no longer accessible/).waitFor()
  assert.equal(await image.count(),0)
  if (mobile) await use('Browse files')
  assert.equal(await button('assets').getAttribute('aria-expanded'),'true')
  await filter.fill('assets/')
  for (const [name,format] of [['banner.JPEG','JPEG'],['banner.webp','WEBP'],['pixel.gif','GIF']]) {
    await use('assets/'+name)
    await reader.getByText(new RegExp(format+' · '+(format === 'GIF'?'1 × 1':'800 × 400'))).waitFor()
    assert.ok(await fits())
    assert.equal(await image.getAttribute('alt'),'assets/'+name)
    if (mobile) await use('Results')
    assert.equal(await filter.inputValue(),'assets/')
  }
}

test('repository workspace preserves drafts and both readers on desktop and phone and isolates projects', { timeout: 60000 }, async t => {
  let server, browser
  const { root, data, write } = await fixture(t, async () => { await browser?.close(); await server?.stop() })
  const folder = 'specs/001-files'
  const tasks = Array.from({length:60}, (_,i) => '- [ ] T' + String(i+1).padStart(3,'0') + ' Check file ' + i).join('\n')
  const code = [
    "import { createServer } from 'node:http'",
    "import { listFiles, readFile } from './files'",
    "import { project } from './workspace'",
    '',
    "const host = '127.0.0.1'",
    'const port = 4317',
    '',
    '// Read from the active working tree.',
    'async function files(request, response) {',
    '  const root = project.directory',
    '  const url = new URL(request.url, project.url)',
    "  const path = url.searchParams.get('path')",
    '',
    "  if (request.method !== 'GET') {",
    '    response.writeHead(405)',
    '    return response.end()',
    '  }',
    '',
    '  try {',
    '    const result = path',
    '      ? await readFile(root, path)',
    '      : await listFiles(root)',
    '',
    '    response.writeHead(200, {',
    "      'Content-Type': 'application/json',",
    "      'Cache-Control': 'no-store',",
    '    })',
    '    response.end(JSON.stringify(result))',
    '  } catch {',
    '    response.writeHead(404)',
    '    response.end()',
    '  }',
    '}',
    '',
    'const server = createServer(files)',
    'server.listen(port, host)',
    '',
    "server.on('close', () => {",
    '  project.disconnect()',
    '})',
    '',
  ].join('\n')
  await write('.specify/memory/constitution.md','# Principles')
  await write(folder+'/spec.md','# Files')
  await write(folder+'/tasks.md','# Tasks\n\n'+tasks)
  await write('server/index.ts',code)
  await write('src/index.ts','client')
  await write('.agents/skills/sample/SKILL.md','Managed package')
  await write('page.html','<img src="/should-never-load"><script>throw Error()</script>')
  await write('package.json','{"name":"sample"}')
  await write('binary.bin',Buffer.from([0,1,2]))
  await write('large.txt','a'.repeat(maxBytes+1))
  await write('lines.txt','x\n'.repeat(11000))
  await write('.env.local','private')
  await write('../other/server/index.ts','other project')
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  let id
  try {
    id = store.register(root,'Files','Codex','GitHub Spec Kit').id
    const scope = 'speckit:'+folder
    store.ensureDefaults(id,[scope],'Codex')
    const [chat] = store.chats(id,scope,'Codex')
    const turn = store.beginTurn(id,chat.id,'Which entry point handles file requests?',{model:'',effort:''},'','')
    store.updateTurn(turn,'complete','The request handler is in `server/index.ts`. The other entry point, `src/index.ts`, starts the client.\n\nThe handler lists the working tree when the path is empty. With a path, it reads the selected file.','')
    store.register(path.join(root,'../other'),'Other','Codex')
    const missing = name => path.join(data, name + (process.platform === 'win32' ? '.exe' : ''))
    store.setToolPaths({codex:missing('codex'),specify:missing('specify')})
  } finally { store.db.close() }
  server = await startServer(data)
  const url = server.url.origin+'/api/projects/'+id+'/repository-file'
  assert.equal((await fetch(url+'?path=.env.local')).status,403)
  assert.equal((await fetch(url+'?path=src/index.ts',{method:'PUT'})).status,415)
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
  for (const mobile of [false,true]) {
    await write('server/index.ts',code)
    const page = await browser.newPage({viewport:mobile?{width:390,height:568}:{width:1440,height:900},hasTouch:mobile})
    await write('assets/logo.png',await fs.readFile(new URL('../public/folded-s-512.png',import.meta.url)))
    await write('assets/pixel.gif',Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==','base64'))
    for (const ext of ['JPEG','webp']) {
      const data = await page.evaluate(type => {
        const canvas = document.createElement('canvas')
        canvas.width = 800
        canvas.height = 400
        return canvas.toDataURL(type).split(',')[1]
      },'image/'+ext.toLowerCase())
      await write('assets/banner.'+ext,Buffer.from(data,'base64'))
    }
    page.setDefaultTimeout(8000)
    const unexpected = []
    page.on('pageerror', e => unexpected.push(e.message))
    page.on('request', r => { if (/should-never-load|\/open-file$/.test(r.url())) unexpected.push(r.url()) })
    await page.addInitScript(id => localStorage.setItem('activeProject', id), id)
    await page.goto(server.url.href)
    const button = name => page.getByRole('button',{name,exact:true})
    const use = name => mobile ? button(name).tap() : button(name).press('Enter')
    const draft = page.getByLabel('Message',{exact:true})
    const reply = 'What happens if the file is deleted while I’m reading it?'
    await draft.fill(reply)
    if (mobile) { await use('Switch to light theme'); await use('Documents') }
    await use('Tasks')
    const taskBody = page.locator('.doc-body')
    // The review banner loads separately and inserts a row above the tasks.
    await taskBody.locator('.task-count').waitFor()
    await taskBody.locator('.review-banner').waitFor()
    const scroll = el => el.evaluate(node => { node.scrollTop=182;return node.scrollTop })
    const position = el => el.evaluate(node => node.scrollTop)
    assert.equal(await scroll(taskBody),182)
    await use('Repository files')
    await use('empty')
    await page.getByText('Empty folder',{exact:true}).waitFor()
    const filter = page.getByLabel('Filter repository files by path')
    await filter.fill('.env')
    await page.getByText('No matching files.').waitFor()
    await filter.fill('index.ts')
    await button('src/index.ts').waitFor()
    await button('server/index.ts').waitFor()
    await filter.fill('server/index')
    assert.equal(await button('src/index.ts').count(),0)
    if (mobile) await use('server/index.ts')
    else await filter.press('Enter')
    const source = page.locator('.repo-source')
    await source.waitFor()
    assert.equal(await source.inputValue(),code)
    assert.equal(await source.evaluate(node => {
      node.select()
      const text = node.value.slice(node.selectionStart,node.selectionEnd)
      node.setSelectionRange(0,0)
      node.blur()
      return text
    }),code)
    assert.equal(await scroll(source),182)
    for (let i=0;i<2;i++) {
      await use('Tasks')
      assert.equal(await position(taskBody),182)
      await use('Repository files')
      assert.equal(await position(source),182)
      assert.equal(await filter.inputValue(),'server/index')
    }
    assert.equal(await draft.inputValue(),reply)
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    if (process.env.SPEC_MANAGER_VISUAL_OUTPUT) await page.screenshot({path:path.join(process.env.SPEC_MANAGER_VISUAL_OUTPUT, mobile?'repository-phone.png':'repository-desktop.png')})
    const editor = page.locator('.repository-files')
    const input = editor.getByLabel('File contents')
    const expectText = value => page.waitForFunction(text => document.querySelector('.repo-source')?.value === text, value)
    const edited = code.replace('4317','4388')
    const target = path.join(root,'server/index.ts')
    assert.equal(await editor.getByRole('button',{name:/edit|modify/i}).count(),0)
    await input.evaluate(node => { node.scrollTop = 0 })
    const point = {position:{x:95,y:19}}
    if (mobile) await input.tap(point)
    else await input.click(point)
    const caret = await input.evaluate(node => node.selectionStart)
    assert.ok(caret > 0 && caret < code.indexOf('\n'))
    await page.keyboard.type('a')
    assert.equal(await input.inputValue(),code.slice(0,caret)+'a'+code.slice(caret))
    await editor.getByText('Unsaved changes').waitFor()
    await input.press('Control+z')
    assert.equal(await input.inputValue(),code)
    assert.equal(await button('Save changes').isDisabled(),true)
    await input.fill(edited)
    await input.evaluate(node => { node.scrollTop = 0 })
    assert.equal(await fs.readFile(target,'utf8'),code)
    if (process.env.SPEC_MANAGER_VISUAL_OUTPUT) await page.screenshot({path:path.join(process.env.SPEC_MANAGER_VISUAL_OUTPUT, mobile?'editor-phone.png':'editor-desktop.png')})
    if (mobile) await use('Results')
    await checkImages({page,mobile,use,button,filter,write,root})
    assert.equal(await draft.inputValue(),reply)
    await filter.fill('index.ts')
    await use('src/index.ts')
    await expectText('client')
    if (mobile) await use('Results')
    await filter.fill('server/index')
    await use('server/index.ts')
    await expectText(edited)
    await use('Tasks')
    await use('Repository files')
    assert.equal(await input.inputValue(),edited)
    if (mobile) await use('Save changes')
    else await input.press('Control+s')
    await page.locator('.repo-footer').getByText('Saved',{exact:true}).waitFor()
    assert.equal(await fs.readFile(target,'utf8'),edited)
    assert.equal(await source.inputValue(),edited)
    assert.equal(await draft.inputValue(),reply)
    assert.equal(await filter.inputValue(),'server/index')
    await use('Refresh file')
    await source.waitFor()
    assert.equal(await source.inputValue(),edited)
    await input.fill('My draft')
    await write('server/index.ts','External edit')
    await use('Save changes')
    await use('View disk version')
    assert.equal(await editor.getByLabel('Disk version').inputValue(),'External edit')
    assert.equal(await fs.readFile(target,'utf8'),'External edit')
    await use('Keep draft against this version')
    assert.equal(await input.inputValue(),'My draft')
    await use('Discard changes')
    await expectText('External edit')
    assert.equal(await fs.readFile(target,'utf8'),'External edit')
    if (mobile) await use('Results')
    await filter.fill('SKILL.md')
    await use('.agents/skills/sample/SKILL.md')
    await expectText('Managed package')
    assert.equal(await input.isEditable(),false)
    assert.equal(await editor.getByRole('button',{name:'Save changes'}).count(),0)
    if (mobile) await use('Results')
    await use('Clear filter')
    await page.getByText('Empty folder',{exact:true}).waitFor()
    await use('page.html')
    await source.waitFor()
    assert.equal(await editor.locator('img,script').count(),0)
    if (mobile) await page.setViewportSize({width:320,height:568})
    await input.fill('x'.repeat(5000))
    assert.ok(await input.evaluate(node => node.scrollWidth <= node.clientWidth))
    await use('Wrap long lines')
    assert.ok(await input.evaluate(node => node.scrollWidth > node.clientWidth))
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
    await use('Wrap long lines')
    await use('Discard changes')
    if (mobile) await page.setViewportSize({width:390,height:568})
    await write('page.html','updated')
    await use('Refresh file')
    await expectText('updated')
    await fs.unlink(path.join(root,'page.html'))
    await use('Refresh file')
    await page.getByText(/file was removed or is no longer accessible/).waitFor()
    assert.equal(await source.count(),0)
    await write('page.html','<img src="/should-never-load">')
    for (const [file, reason] of [['large.txt', /2 MiB preview limit/], ['binary.bin', /Binary files/]]) {
      if (mobile) await use('Browse files')
      await use(file)
      await page.getByText(reason).waitFor()
      assert.equal(await source.count(),0)
    }
    if (mobile) await use('Browse files')
    await use('lines.txt')
    await source.waitFor()
    assert.equal(await source.inputValue(),'x\n'.repeat(11000))
    assert.equal(await scroll(source),182)
    await page.locator('.repo-gutter[data-number^="9"]').waitFor()
    assert.equal(await fs.readFile(path.join(root,folder,'tasks.md'),'utf8'),'# Tasks\n\n'+tasks)
    if (!mobile) {
      let release
      const hold = new Promise(resolve => { release = resolve })
      await page.route(url+'?path=package.json', async route => {
        await hold
        await route.fulfill({json:{content:'late response'}}).catch(()=>{})
      })
      const pending = page.waitForRequest(url+'?path=package.json')
      await use('package.json')
      await pending
      await use('Switch project, Files')
      await use('Other')
      await page.getByRole('heading',{name:'No document open'}).waitFor()
      await use('Repository files')
      await use('server')
      await use('server/index.ts')
      await expectText('other project')
      release()
      await page.waitForLoadState('networkidle')
      assert.equal(await source.inputValue(),'other project')
      assert.equal(await filter.inputValue(),'')
      assert.equal(await button('package.json').count(),0)
    }
    assert.deepEqual(unexpected,[])
    await page.close()
  }
})
