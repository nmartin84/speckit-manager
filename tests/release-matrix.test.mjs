import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import path from 'node:path'
import os from 'node:os'
import { createHash } from 'node:crypto'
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
