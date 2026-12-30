import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { WorkspaceStore } from '../server/store.ts'
import { startServer } from './local-server.mjs'

test('General and feature chat open inline HTML references from saved replies', {timeout: 40000}, async t => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'chat-references-')))
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.stop()
    await fs.rm(tmp, {recursive:true, force:true, maxRetries:8, retryDelay:200})
  })
  const root = path.join(tmp, 'Repo'), data = path.join(tmp, 'metadata')
  const feature = 'specs/001-picker'
  const mockup = 'docs/mockups/component-picker.html', other = 'docs/mockups/Picker #2.html'
  for (const folder of [data, path.join(root, 'docs/mockups'), path.join(root, feature), path.join(root, '.specify/memory')]) {
    await fs.mkdir(folder, {recursive:true})
  }
  await fs.writeFile(path.join(root, '.specify/memory/constitution.md'), '# Principles')
  await fs.writeFile(path.join(root, feature, 'spec.md'), '# Picker')
  for (const file of [mockup, other, '../outside.html']) await fs.writeFile(path.join(root, file), '<h1>Mockup</h1>')
  const store = new WorkspaceStore(path.join(data, 'workspace.sqlite'))
  const id = store.register(root, 'Link project', 'Codex').id
  const reference = file => '\uE200visualize\uE202' + JSON.stringify({path:file, mode:'wide'}) + '\uE201'
  store.ensureDefaults(id, ['', 'speckit:' + feature], 'Codex')
  function save(scope, reply) {
    const [chat] = store.chats(id, scope, 'Codex')
    const turn = store.beginTurn(id, chat.id, 'Show the mockup.', {model:'', effort:''}, '', '')
    store.updateTurn(turn, 'complete', reply, '')
  }
  save('', 'Open ' + reference(path.join(root, mockup).replaceAll('\\', '/')) + '.')
  save('speckit:' + feature, '[View mockup](' + mockup + '), ' + reference(other) +
    ' or ' + reference(path.join(root, other)) + '.\n\n' + reference('missing.html') + ' ' +
    reference('../outside.html') + ' [Web](https://example.org/mockup)')
  store.db.close()
  server = await startServer(data)
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const endpoint = server.url.origin + '/api/projects/' + id + '/repository-file?href='
  const requests = []
  page.on('request', r => { if (r.url().startsWith(endpoint)) requests.push(r.url()) })
  await page.goto(server.url.href)
  let reply = page.locator('#project-chat .chat-message:not(.user-message)')
  const link = name => reply.getByRole('link', {name, exact:true})
  const featureButton = page.locator('[data-scope="speckit:' + feature + '"]')
  await featureButton.waitFor()
  await page.getByRole('button', {name:'Project chat', exact:true}).click()
  await page.getByLabel('Project conversation', {exact:true}).click()
  await page.getByRole('option', {name:'General', exact:true}).click()
  await reply.waitFor()
  await page.reload()
  await page.getByRole('button', {name:'Project chat', exact:true}).click()
  await reply.waitFor()
  assert.equal(await link('component-picker.html').count(), 1)
  assert.equal((await reply.textContent()).trim(), 'Open component-picker.html.')
  assert.equal(requests.length, 0)
  async function activate(locator, target, action) {
    const response = page.waitForResponse(r => r.url().startsWith(endpoint))
    if (action === 'Enter') await locator.press('Enter')
    else await locator.click()
    const file = await (await response).json()
    assert.equal(file.path, target)
    await page.locator('.repository-tab[aria-pressed=true]').waitFor()
    await page.locator('.repo-source').waitFor()
    assert.equal(await page.locator('.repo-path').textContent(),target)
    assert.equal(await page.locator('.repo-source').inputValue(),'<h1>Mockup</h1>')
    assert.equal(await page.locator('.repo-reader h1').count(),0)
    assert.equal(page.url(), server.url.href)
  }
  await activate(link('component-picker.html'), mockup, 'Enter')
  await page.getByRole('button', {name:'Close project chat'}).click()
  reply = page.locator('.chat-panel .chat-message:not(.user-message)')
  await featureButton.click()
  await activate(link('View mockup'), mockup, 'click')
  await activate(link('Picker #2.html').first(), other, 'click')
  await activate(link('Picker #2.html').nth(1), other, 'Enter')
  await link('missing.html').click()
  await page.getByRole('alert').filter({hasText:/no longer accessible/}).waitFor()
  await link('outside.html').click()
  await page.getByRole('alert').filter({hasText:/inside the registered repository/}).waitFor()
  assert.equal(requests.length, 6)
  await page.setViewportSize({width:390,height:568})
  const chatTab = page.getByRole('button',{name:'Chat',exact:true})
  await chatTab.click()
  await activate(link('View mockup'), mockup, 'click')
  assert.equal(await page.locator('.repo-browser').isVisible(),false)
  await chatTab.click()
  await page.route('https://example.org/mockup', route => route.fulfill({body:'Web mockup'}))
  await link('Web').click()
  await page.waitForURL('https://example.org/mockup')
  assert.equal(requests.length, 7)
  assert.ok(requests.every(url => !new URL(url).searchParams.has('source')))
})

test('linked files use the same access checks as direct repository reads', async t => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'file-links-')))
  let server
  t.after(async () => {
    await server?.stop()
    await fs.rm(tmp, { recursive: true, force: true, maxRetries:8, retryDelay:150 })
  })
  const project = path.join(tmp, 'Project'), data = path.join(tmp,'data')
  await fs.mkdir(path.join(project,'docs'), { recursive: true })
  await fs.mkdir(data)
  const name = "Notes & team's #1.txt"
  const file = path.join(project, name)
  const encoded = encodeURIComponent(name)
  await fs.writeFile(file, 'Saved contents')
  await fs.writeFile(path.join(project,'docs/readme.md'), '# Docs')
  await fs.writeFile(path.join(project,'.env'), 'private')
  await fs.writeFile(path.join(project,'.gitignore'), 'ignored.txt')
  await fs.writeFile(path.join(project,'ignored.txt'), 'private')
  await fs.writeFile(path.join(project,'code.sh'), 'echo hello', {mode:0o755})
  await fs.writeFile(path.join(tmp, 'outside.md'), 'private')
  await fs.symlink(tmp, path.join(project, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
  const store = new WorkspaceStore(path.join(data,'workspace.sqlite'))
  const id = store.register(project,'Links','Codex').id
  store.db.close()
  server = await startServer(data)
  const base = server.url.origin+'/api/projects/'+id
  const read = (href,source) => fetch(base+'/repository-file?'+new URLSearchParams(source ? {href,source} : {href}))
  for (const href of ['./' + encoded, '/' + encoded, pathToFileURL(file).href + '#L12',
    file.split(path.sep).map(part => encodeURIComponent(part)).join('/').replace('%3A', ':')]) {
    const saved = await (await read(href)).json()
    assert.equal(saved.path,name)
    assert.equal(saved.content,'Saved contents')
  }
  assert.equal((await (await read('../' + encoded + '?view=1#details', 'docs/readme.md')).json()).path,name)
  assert.equal((await (await read('code.sh:12:3')).json()).content,'echo hello')
  for (const href of ['missing.md', 'docs', '../outside.md', '%2e%2e/outside.md', '.env', 'ignored.txt',
    'linked/outside.md', pathToFileURL(path.join(tmp, 'outside.md')).href,
    'file://other-host/share/note.md', 'https://example.org/file.md', '%00test', '%xy']) {
    const response = await read(href)
    assert.ok([400,403,404].includes(response.status),href)
    assert.deepEqual(Object.keys(await response.json()),['error'])
  }
  assert.equal((await fetch(base+'/open-file',{method:'POST',headers:{'Content-Type':'application/json'},
    body:JSON.stringify({href:'code.sh'})})).status,404)
})

test('clicking a repository href in chat or document preview uses the selected project', {timeout: 40000}, async t => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'file-link-browser-')))
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.stop()
    await fs.rm(tmp, {recursive:true, force:true, maxRetries:8, retryDelay:200})
  })
  const root = path.join(tmp, 'Repo'), data = path.join(tmp, 'metadata')
  await fs.mkdir(path.join(root, 'docs'), {recursive:true})
  await fs.mkdir(data)
  const target = path.join(root, 'test notes.txt')
  await fs.writeFile(target, 'File contents')
  await fs.writeFile(path.join(root, 'docs/readme.md'), '[Document link](../test%20notes.txt#details) [Image](logo.png)')
  await fs.copyFile(new URL('../public/folded-s-192.png',import.meta.url),path.join(root,'docs/logo.png'))
  const store = new WorkspaceStore(path.join(data, 'workspace.sqlite'))
  const id = store.register(root, 'Link project', 'Codex').id
  const chat = store.createChat(id, '', 'Codex', 'File links')
  const turn = store.beginTurn(id, chat.id, '[Prompt link](test%20notes.txt)', {model:'', effort:''}, '', '')
  const fileUrl = pathToFileURL(target).href
  store.updateTurn(turn, 'complete', '[**Reply link**](' + fileUrl + '#L7)\n\n[Missing](missing.txt)\n\n[Section](#details)\n\n[Web](https://example.org/)\n\n![local image](' + fileUrl + ')', '')
  store.db.close()
  server = await startServer(data)
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
  const page = await browser.newPage()
  page.setDefaultTimeout(6000)
  const endpoint = server.url.origin + '/api/projects/' + id + '/repository-file?href='
  const requests = []
  page.on('request', r => { if (r.url().startsWith(endpoint)) requests.push(new URL(r.url()).searchParams) })
  await page.goto(server.url.href)
  await page.getByRole('button', {name:'Project chat', exact:true}).click()
  await page.getByLabel('Project conversation', {exact:true}).click()
  await page.getByRole('option', {name:chat.title, exact:true}).click()
  const link = name => page.getByRole('link', {name, exact:true})
  await link('Prompt link').waitFor()
  assert.equal(requests.length,0)
  const source = page.locator('.repo-source')
  const tab = name => page.getByRole('button',{name,exact:true})
  for (const name of ['Prompt link', 'Reply link', 'Document link']) {
    const response = page.waitForResponse(r => r.url().startsWith(endpoint))
    if (name === 'Prompt link') await link(name).press('Enter')
    else await link(name).click()
    assert.equal((await response).status(), 200)
    await source.waitFor()
    assert.equal(await tab('Repository files').getAttribute('aria-pressed'),'true')
    assert.equal(await page.locator('.repo-path').textContent(),'test notes.txt')
    assert.equal(requests.at(-1).get('source'),name === 'Document link' ? 'docs/readme.md' : null)
    assert.equal(page.url(), server.url.href)
    if (name === 'Prompt link') await source.fill('Unsaved notes')
    else assert.equal(await source.inputValue(),'Unsaved notes')
    if (name === 'Reply link') await tab('readme.md').click()
  }
  await source.press('Control+s')
  await page.locator('.repo-footer').getByText('Saved',{exact:true}).waitFor()
  assert.equal(await fs.readFile(target,'utf8'),'Unsaved notes')
  await tab('readme.md').click()
  await link('Image').click()
  await page.locator('.repo-reader img[alt="docs/logo.png"]').waitFor()
  assert.equal(await source.count(),0)
  await link('Missing').click()
  await page.getByRole('alert').filter({hasText:/no longer accessible/}).waitFor()
  assert.equal(await page.locator('.repo-reader img').count(),0)
  assert.equal(await page.locator('.chat-message img').count(), 0)
  assert.equal(await link('Web').getAttribute('href'), 'https://example.org/')
  const count = requests.length
  await link('Section').click()
  assert.equal(new URL(page.url()).hash, '#details')
  assert.equal(requests.length,count)
  await page.setViewportSize({width:390,height:568})
  await page.locator('#project-chat.overlay').waitFor()
  await link('Prompt link').click()
  await source.waitFor()
  assert.equal(await page.locator('#project-chat').isVisible(),false)
  assert.equal(await source.inputValue(),'Unsaved notes')
  await tab('readme.md').click()
  await link('Image').click()
  await page.locator('.repo-reader img[alt="docs/logo.png"]').waitFor()
  assert.equal(await page.locator('.repo-browser').isVisible(),false)
})
