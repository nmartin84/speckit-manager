import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { chromium } from 'playwright'
import { WorkspaceStore } from '../server/store.ts'
import { readDocument } from '../server/repository.ts'
import { observeDocument, changeReview, reviewDetails } from '../server/document-review.ts'
import { startServer } from './local-server.mjs'

const folder = 'specs/004-notification-preferences'
const file = folder + '/spec.md'
const scope = 'speckit:' + folder

async function populate(tmp) {
  const root = path.join(tmp, 'Spec Manager')
  const data = path.join(tmp, 'metadata')
  const requirements = [
    '# Notification preferences', 'Control how you receive application notifications.',
    '## US-01 · Manage notification channels', 'Enable email, in-app and push notifications independently.',
    '## US-02 · Change delivery frequency', 'Choose immediate delivery or a daily summary.',
    '## US-03 · Restore defaults', 'Reset all channels to the organization defaults.',
  ].join('\n\n') + '\n'
  for (const dir of [data, path.join(root, folder), path.join(root, '.specify/memory'), path.join(root, '.claude/commands')])
    await fs.mkdir(dir, {recursive:true})
  await fs.writeFile(path.join(root, '.specify/memory/constitution.md'), '# Project principles\n')
  await fs.writeFile(path.join(root, '.claude/commands/speckit.plan.md'), 'Prepare the implementation plan.')
  await fs.writeFile(path.join(root, file), '# Notification preferences\n')
  const git = (...args) => execFileSync('git', args, {cwd:root, windowsHide:true,
    env:{...process.env, GIT_AUTHOR_DATE:'2026-01-01T12:00:00Z', GIT_COMMITTER_DATE:'2026-01-01T12:00:00Z'}})
  git('init', '-qb', '004-notification-preferences')
  git('config', 'core.autocrlf', 'false')
  git('add', '.')
  git('-c','user.name=Reviewer','-c','user.email=test@example.invalid','-c','commit.gpgsign=false','commit','-qm','Add notification specification')
  await fs.writeFile(path.join(root, file), requirements)

  const store = new WorkspaceStore(path.join(data, 'workspace.sqlite'))
  try {
    const id = store.register(root, 'Spec Manager', 'Claude Code', 'GitHub Spec Kit').id
    const executable = name => path.join(tmp, 'unavailable', name + (process.platform === 'win32' ? '.exe' : ''))
    store.setToolPaths({claude:executable('claude'), specify:executable('specify')})
    store.configure({...store.preferences(), agent:'Claude Code'})
    const chat = store.createChat(id, scope, 'Claude Code', 'Specification review')
    store.createChat(id, scope, 'Claude Code', 'Implementation planning')
    const defaults = {model:'', effort:''}
    const turn = store.beginTurn(id, chat.id, '/speckit.specify\nAdd per-channel notification preferences and sensible defaults.', defaults, '', 'Workspace edits')
    store.updateTurn(turn, 'complete', 'The specification covers channel controls, delivery frequency and resetting preferences. Review the requirements before preparing an implementation plan.', '')
    store.turnMetadata(turn, defaults, [{path:file, operation:'updated'}])
    store.db.prepare('UPDATE turns SET started_at=? WHERE id=?').run('2026-01-01T11:42:00Z', turn)
    const key = [id, file]
    observeDocument(store, key, readDocument(root, file))
    for (const [excerpt, body] of [
      ['Enable email, in-app and push notifications independently.', 'Should channels inherit the organization policy?'],
      ['Reset all channels to the organization defaults.', 'Which settings are restored?'],
    ]) {
      const start = requirements.indexOf(excerpt)
      changeReview(store, key, {...reviewDetails(store, key), operation:'comment', kind:'Question', body, start, end:start + excerpt.length})
    }
  } finally { store.db.close() }
  return data
}

const button = (page, name) => page.getByRole('button', {name, exact:true})
const bounds = async (page, selector) => {
  const box = await page.locator(selector).boundingBox()
  assert.ok(box, selector + ' is visible')
  return box
}
function near(actual, reference, label, tolerance = 2) {
  assert.ok(Math.abs(actual - reference) <= tolerance, label + ': ' + actual + ' vs ' + reference)
}

test('production views match the desktop demo frame with a populated feature under review', {timeout:90000}, async t => {
  const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'spec-manager-visual-'))
  let browser, server
  t.after(async () => {
    await browser?.close()
    await server?.stop()
    await fs.rm(tmp, {recursive:true, force:true, maxRetries:8, retryDelay:200})
  })
  server = await startServer(await populate(tmp))
  browser = await chromium.launch({executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH || undefined})
  const viewport = {width:1440, height:900}
  const context = await browser.newContext({viewport, deviceScaleFactor:1, colorScheme:'dark', locale:'en-US', timezoneId:'UTC'})
  context.setDefaultTimeout(10000)
  const demo = await context.newPage()
  const app = await context.newPage()
  await demo.goto(new URL('../docs/mockups/mock-live-demo.html', import.meta.url).href)
  await app.goto(server.url.href)
  const manifestUrl = await app.locator('link[rel="manifest"]').evaluate(link => link.href)
  const response = await app.request.get(manifestUrl)
  assert.match(response.headers()['content-type'], /^application\/manifest\+json/)
  const manifest = await response.json()
  assert.equal(manifest.name, await app.title())
  for (const size of [192, 512]) {
    const icon = manifest.icons.find(icon => icon.sizes === size + 'x' + size && icon.type === 'image/png')
    assert.ok(icon, 'Install icon at ' + size + 'px')
    const dimensions = await app.evaluate(async url => {
      const image = new Image()
      image.src = url
      await image.decode()
      return [image.naturalWidth, image.naturalHeight]
    }, new URL(icon.src, manifestUrl).href)
    assert.deepEqual(dimensions, [size, size])
  }
  await app.locator('[data-scope="' + scope + '"]').click()
  const featurePicker = app.getByRole('combobox', {name:'Feature conversation'})
  await featurePicker.click()
  await app.getByRole('option', {name:'Specification review'}).click()
  await app.locator('.file-event').waitFor()
  const highlight = app.locator('.story [data-review-ids]').first()
  await highlight.waitFor()
  assert.equal(await app.locator('.inline-threads').count(),0)
  await app.locator('.feature-meta .pending').getByText('Under review').waitFor()
  await app.locator('.doc-footer').getByText('2 unresolved · Under review').waitFor()
  assert.ok(await button(app, 'Approve').isDisabled())
  await app.getByRole('button', {name:/plan stage, blocked/i}).waitFor()
  await app.locator('.doc-body').evaluate(el => { el.scrollTop = 0 })
  const output = process.env.SPEC_MANAGER_VISUAL_OUTPUT
  if (output) await fs.mkdir(output, {recursive:true})
  const comparisons = []
  async function capture(name, state, demoSelector, appSelector) {
    await app.locator('.readiness').filter({hasText:/Missing/}).waitFor({state:'attached'})
    const reference = await bounds(demo, demoSelector)
    const production = await bounds(app, appSelector)
    const tool = appSelector === '.tool-dialog'
    near(production.width, tool ? 1040 : reference.width - (name === 'workspace' ? 26 : 0), name + ' width')
    const center = tool || name === 'onboarding' ? viewport.width / 2 : reference.x + reference.width / 2
    near(production.x + production.width / 2, center, name + ' center')
    comparisons.push({name, state, viewport, theme:'dark', reference, production})
    for (const [kind, page] of [['demo',demo], ['production',app]]) {
      assert.equal(await page.evaluate(() => devicePixelRatio * visualViewport.scale), 1)
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), viewport.width)
      if (output) {
        await page.mouse.move(0,0)
        const mask = kind === 'production' && name === 'settings'
          ? [app.getByLabel('Repository location'), app.getByText('Metadata directory').locator('code')] : []
        await page.screenshot({path:path.join(output, name + '-' + kind + '.png'), animations:'disabled', caret:'hide', mask, maskColor:'#333945'})
      }
    }
  }
  await capture('workspace', 'Specification review, two highlighted questions, plan gated', '.mainpanes', '.panes')
  // The sidebar retains the demo width and now uses the full window height.
  const sidebar = await bounds(demo, '.sidebar')
  const actualSidebar = await bounds(app, '.sidebar')
  for (const prop of ['x','width']) near(actualSidebar[prop], sidebar[prop], 'sidebar ' + prop)
  const title = await bounds(app,'.inline-feature'), rail = await bounds(app,'.workflow-rail')
  near(actualSidebar.y,0,'sidebar top')
  near(actualSidebar.height,viewport.height,'sidebar height')
  const footer = await bounds(app,'.sidebar-foot')
  near(footer.y + footer.height,viewport.height,'tools bottom')
  const chat = await bounds(app,'.chat-panel'), docs = await bounds(app,'.documents-panel')
  near(title.height,49,'title height')
  near(rail.height,58,'workflow height')
  near(title.y + title.height + 12,rail.y,'workflow top')
  near(rail.x,chat.x,'workflow left')
  near(rail.x + rail.width,docs.x + docs.width,'workflow right')
  near(rail.y + rail.height + 12,chat.y,'chat top')
  near(chat.y,docs.y,'aligned panes')
  near(chat.x + chat.width + 12,docs.x,'document left')
  near(chat.width,(title.width - 26) * .36,'chat share')
  for (const selector of ['.chat-panel .pane-heading','.documents-panel .pane-heading']) {
    const heading = await bounds(app,selector)
    near(heading.y + heading.height,chat.y + 48,selector + ' bottom')
  }
  for (const selector of ['.composer','.doc-footer']) {
    const box = await bounds(app,selector)
    near(box.y + box.height,viewport.height - 13,selector + ' bottom')
  }
  for (const [selector,size] of [['.inline-feature h1','14px'],['.chat-panel .conversation-trigger','13px']]) {
    assert.equal(await app.locator(selector).evaluate(el => getComputedStyle(el).fontSize),size)
  }
  async function checkReviewColors(theme) {
    for (const [selector, property, dark, light] of [
      ['[data-scope][aria-current=true]', 'backgroundColor', 'rgb(4, 57, 94)', 'rgb(232, 232, 232)'],
      ['.doc-footer .primary', 'backgroundColor', 'rgb(0, 120, 212)', 'rgb(0, 95, 184)'],
      ['.feature-meta .pending', 'color', 'rgb(226, 192, 141)', 'rgb(137, 85, 3)'],
    ]) {
      const actual = await app.locator(selector).first().evaluate((el, key) => getComputedStyle(el)[key], property)
      assert.equal(actual, theme === 'dark' ? dark : light, theme + ' ' + selector + ' ' + property)
    }
  }
  await checkReviewColors('dark')
  const reader = await bounds(app,'.doc-body')
  for (const locator of [app.locator('.doc-body h1'), app.locator('.review-banner'), highlight]) {
    const b = await locator.boundingBox()
    assert.ok(b && b.y >= reader.y && b.y + b.height <= reader.y + reader.height, 'Initial reading pane shows ' + locator)
  }

  await button(demo, 'Feature settings').click()
  await button(app, 'Feature settings').press('Enter')
  const dialog = app.getByRole('dialog', {name:'Feature settings'})
  await dialog.getByText(/Model catalog unavailable/).waitFor()
  assert.ok(await dialog.getByLabel('Reasoning effort').isDisabled())
  await capture('feature-settings', 'Feature overrides with an unavailable local catalog', '.modal', 'dialog[open]')
  await app.keyboard.press('Tab')
  assert.ok(await dialog.evaluate(el => el.contains(document.activeElement)))
  await app.keyboard.press('Escape')
  assert.ok(await button(app, 'Feature settings').evaluate(el => el === document.activeElement))
  await demo.locator('.modal .ghost').click()
  for (const name of ['Workflows','Git','Settings']) {
    await button(demo, name).click()
    await button(app, name).click()
    await app.getByRole('dialog', {name, exact:true}).waitFor()
    if (name === 'Git') {
      await app.locator('.git-paths').getByRole('button').filter({hasText:file}).click()
      await app.locator('.git-comparison pre').filter({hasText:'+## US-01'}).waitFor()
    } else if (name === 'Settings') await app.getByLabel('Model', {exact:true}).waitFor()
    else await app.getByLabel('Stage name', {exact:true}).waitFor()
    await capture(name.toLowerCase(), {Workflows:'Published feature workflow and stage properties', Git:'Selected unstaged specification diff', Settings:'Project defaults and permissions'}[name], '.pagegrid', '.tool-dialog')
    await button(app, 'Close dialog').click()
  }
  await button(demo, 'Add project').last().click()
  await app.getByRole('button', { name: /^Switch project,/ }).click()
  await button(app, 'Register another project').click()
  await app.locator('.readiness-card dd').first().waitFor()
  await capture('onboarding', 'Register existing project with local readiness results', '.pagegrid', 'dialog[open]')
  await app.keyboard.press('Escape')
  await button(app, 'Settings').click()
  await app.getByLabel('Appearance').selectOption('light')
  await button(app, 'Save settings').click()
  await app.waitForFunction(() => document.documentElement.dataset.theme === 'light')
  await button(app, 'Close dialog').click()
  await app.locator('.doc-body h1').filter({hasText:'Notification preferences'}).waitFor()
  await checkReviewColors('light')
  if (output) await app.screenshot({path:path.join(output, 'workspace-light-production.png'), animations:'disabled', caret:'hide'})
  const draft = app.getByRole('textbox', {name:'Message', exact:true})
  await draft.fill('Keep this while reviewing')
  const specTab = button(app, 'Specification')
  assert.equal(await specTab.getAttribute('aria-description'), '2 unresolved')
  await button(app, 'Reviews').click()
  const reviews = app.getByRole('group', {name:'Document reviews'})
  await reviews.getByRole('button', {name:/spec\.md.*Under review/}).click()
  await app.locator('.document-review header strong').filter({hasText:'Under review'}).waitFor()
  assert.equal(await featurePicker.innerText(), 'Specification review')
  assert.ok(await reviews.isHidden())
  assert.equal(await draft.inputValue(), 'Keep this while reviewing')
  await button(app, 'New conversation').click()
  const name = app.locator('.chat-panel').getByLabel('New conversation name')
  assert.ok(await name.evaluate(el => el === document.activeElement))
  assert.equal(await name.inputValue(), '')
  await button(app, 'Cancel new conversation').click()
  assert.equal(await draft.inputValue(), 'Keep this while reviewing')
  if (output) await fs.writeFile(path.join(output,'comparisons.json'), JSON.stringify({
    browser:browser.version(), os:os.version(), release:os.release(), deviceScaleFactor:1, zoom:1, comparisons,
  }, null, 2) + '\n')
})
