import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { chromium } from 'playwright'
import { WorkspaceStore } from '../server/store.ts'
import { maxBytes } from '../server/repository.ts'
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
  assert.equal((await fetch(url+'?path=src/index.ts',{method:'PUT'})).status,404)
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
  for (const mobile of [false,true]) {
    const page = await browser.newPage({viewport:mobile?{width:390,height:568}:{width:1440,height:900},hasTouch:mobile})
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
    assert.equal(await source.textContent(),code)
    assert.equal(await source.evaluate(node => {
      const selection = getSelection()
      selection.selectAllChildren(node.querySelector('pre'))
      const text = selection.toString()
      selection.removeAllRanges()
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
    if (mobile) await use('Results')
    await use('Clear filter')
    await page.getByText('Empty folder',{exact:true}).waitFor()
    await use('page.html')
    await source.waitFor()
    assert.equal(await source.locator('img,script').count(),0)
    await write('page.html','updated')
    await use('Refresh file')
    await source.getByText('updated',{exact:true}).waitFor()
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
    assert.equal(await source.textContent(),'x\n'.repeat(11000))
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
      await source.getByText('other project',{exact:true}).waitFor()
      release()
      await page.waitForLoadState('networkidle')
      assert.equal(await source.textContent(),'other project')
      assert.equal(await filter.inputValue(),'')
      assert.equal(await button('package.json').count(),0)
    }
    assert.deepEqual(unexpected,[])
    await page.close()
  }
})
