import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { chromium } from 'playwright'
import { WorkspaceStore } from '../server/store.ts'
import { openDesktopFile, openRepositoryLink } from '../server/open-file.ts'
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
  const endpoint = server.url.origin + '/api/projects/' + id + '/open-file'
  const opened = []
  let requests = 0
  await page.route(endpoint, async route => {
    requests++
    const {href, source} = route.request().postDataJSON()
    assert.equal(source, undefined)
    if (href === 'missing.html' || href === '../outside.html') return route.continue()
    await openRepositoryLink(root, href, source, async file => { opened.push(file) })
    await route.fulfill({json:{}})
  })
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
  assert.equal(requests, 0)
  async function activate(locator, target, action) {
    const response = page.waitForResponse(endpoint)
    const previous = opened.length
    if (action === 'Enter') await locator.press('Enter')
    else await locator.click()
    assert.equal((await response).status(), 200)
    assert.deepEqual(opened.slice(previous), [path.join(root, target)])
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
  await page.getByRole('alert').filter({hasText:/no longer exists/}).waitFor()
  await link('outside.html').click()
  await page.getByRole('alert').filter({hasText:/inside the registered repository/}).waitFor()
  await page.route('https://example.org/mockup', route => route.fulfill({body:'Web mockup'}))
  await link('Web').click()
  await page.waitForURL('https://example.org/mockup')
  assert.equal(requests, 6)
  assert.equal(opened.length, 4)
})

test('repository links hand only contained regular files to the desktop association', async t => {
  const tmp = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'file-links-')))
  t.after(() => fs.rm(tmp, { recursive: true, force: true }))
  const project = path.join(tmp, 'Project')
  const docs = path.join(project, 'docs')
  await fs.mkdir(docs, { recursive: true })
  const name = "Notes & team's #1.txt"
  const file = path.join(project, name)
  const encoded = encodeURIComponent(name)
  await fs.writeFile(file, 'Open with the default editor.')
  await fs.writeFile(path.join(project, 'start.cmd'), '')
  await fs.writeFile(path.join(tmp, 'outside.md'), '')
  await fs.symlink(tmp, path.join(project, 'linked'), process.platform === 'win32' ? 'junction' : 'dir')
  const opened = []
  const open = async (href, source) => openRepositoryLink(project, href, source, async target => { opened.push(target) })
  for (const href of ['./' + encoded, '/' + encoded, pathToFileURL(file).href + '#L12',
    file.split(path.sep).map(part => encodeURIComponent(part)).join('/').replace('%3A', ':')]) {
    await open(href)
    assert.equal(opened.at(-1), file)
  }
  await open('../' + encoded + '?view=1#details', 'docs/readme.md')
  assert.equal(opened.at(-1), file)
  for (const href of ['missing.md', 'docs', '../outside.md', '%2e%2e/outside.md',
    'linked/outside.md', 'start.cmd', pathToFileURL(path.join(tmp, 'outside.md')).href,
    'file://other-host/share/note.md', 'https://example.org/file.md', '%00test', '%xy']) {
    await assert.rejects(open(href), undefined, href)
  }
  assert.equal(opened.length, 5)
  for (const [platform, program] of [['linux', 'xdg-open'], ['darwin', '/usr/bin/open'], ['win32', 'powershell.exe']]) {
    await openDesktopFile(file, platform, async (command, args, options) => {
      if (platform === 'win32') {
        assert.equal(path.win32.basename(command), program)
        assert.equal(options.env.SPEC_MANAGER_OPEN_FILE, file)
        assert.ok(!args.join(' ').includes(file))
      } else {
        assert.equal(command, program)
        assert.deepEqual(args, [file])
      }
    })
  }
  await assert.rejects(openDesktopFile(file, 'linux', async () => { throw Error('No association') }), /default application/)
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
  await fs.writeFile(path.join(root, 'docs/readme.md'), '[Document link](../test%20notes.txt#details)')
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
  const endpoint = server.url.origin + '/api/projects/' + id + '/open-file'
  const opened = []
  await page.route(endpoint, async route => {
    assert.equal(route.request().method(), 'POST')
    const {href, source} = route.request().postDataJSON()
    if (href === 'missing.txt') return route.continue()
    await openRepositoryLink(root, href, source, async file => { opened.push({file, source}) })
    await route.fulfill({json:{}})
  })
  await page.goto(server.url.href)
  await page.getByRole('button', {name:'Project chat', exact:true}).click()
  await page.getByLabel('Project conversation', {exact:true}).click()
  await page.getByRole('option', {name:chat.title, exact:true}).click()
  const link = name => page.getByRole('link', {name, exact:true})
  await link('Prompt link').waitFor()
  assert.deepEqual(opened, [])
  for (const name of ['Prompt link', 'Reply link', 'Document link']) {
    const response = page.waitForResponse(endpoint)
    if (name === 'Prompt link') await link(name).press('Enter')
    else await link(name).click()
    assert.equal((await response).status(), 200)
    assert.deepEqual(opened.at(-1), {file:target, source:name === 'Document link' ? 'docs/readme.md' : undefined})
    assert.equal(page.url(), server.url.href)
  }
  await link('Missing').click()
  await page.getByRole('alert').filter({hasText:/no longer exists/}).waitFor()
  assert.equal(await page.locator('.chat-message img').count(), 0)
  assert.equal(await link('Web').getAttribute('href'), 'https://example.org/')
  await link('Section').click()
  assert.equal(new URL(page.url()).hash, '#details')
  assert.equal(opened.length, 3)
  assert.equal((await fetch(endpoint)).status, 404)
  assert.equal((await fetch(endpoint, {method:'POST', headers:{'Content-Type':'application/json', Origin:'https://example.org'}, body:'{}'})).status, 403)
})
