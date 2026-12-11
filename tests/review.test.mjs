import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { ChatService } from '../server/chat.ts'
import { WorkspaceStore } from '../server/store.ts'
import { projectWorkspace } from '../server/feature-workspace.ts'
import { readDocument } from '../server/repository.ts'
import { observeDocument, changeReview, reviewDetails } from '../server/document-review.ts'

test('failed feedback can be retried and restoring an approved file requires fresh approval', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'document-review-'))
  const db = path.join(root,'state.sqlite')
  let store = new WorkspaceStore(db)
  t.after(async () => { store.db.close(); await fs.rm(root,{recursive:true,force:true}) })
  const file = 'notes.md', nativePath = path.join(root,file), original = '# Notes\nQuestion here.\n'
  await fs.writeFile(nativePath,original)
  const project = store.register(root,'Notes','Claude Code').id, key = [project,file]
  const refresh = () => store.transaction(() => {
    observeDocument(store,key,readDocument(root,file))
    return reviewDetails(store,key)
  })
  const act = data => store.transaction(() => changeReview(store,key,{...reviewDetails(store,key),...data}))
  refresh()
  const commented = act({operation:'comment',kind:'Question',body:'What is the answer?',start:8,end:21})
  let child
  let failLaunch = true
  const service = new ChatService(store,{startAgent() {
    if (failLaunch) throw new Error('Fixture launch failure')
    child = spawn(process.execPath,['-e',`process.stdin.once('data', () =>
      console.log(JSON.stringify({type:'result',subtype:'success',result:'Question answered.'})))`],
      {cwd:root,stdio:'pipe',windowsHide:true})
    return child
  }})
  await assert.rejects(service.submitReview(project,file,commented), /Fixture launch failure/)
  const failed = refresh()
  assert.equal(failed.comments[0].status,'Open')
  assert.equal(failed.feedback.status,'failed')
  assert.equal(failed.feedback.turn,failed.comments[0].turn)
  assert.equal(failed.status,'Under review')
  const chat = store.chats(project,'','Claude Code')[0].id
  assert.equal(store.history(chat)[0].status,'failed')
  await assert.rejects(service.submitReview(project,file,commented),/comments changed/)
  assert.equal(store.history(chat).length,1)
  failLaunch = false
  const retried = await service.submitReview(project,file,failed)
  assert.equal(refresh().status,'Revision pending')
  const closed = once(child,'close')
  await closed
  assert.equal(retried.chat,chat)
  assert.equal(refresh().feedback.status,'complete')
  assert.equal(store.history(chat).length,2)
  for (const turn of store.history(chat)) {
    const bundle = JSON.parse(turn.prompt.split('\n\n').at(-1))
    assert.deepEqual(bundle.comments.map(c => c.id),[commented.comments[0].id])
  }
  refresh()
  assert.throws(() => act({operation:'approve'}),/Resolve outstanding comments/)
  act({operation:'resolve',id:failed.comments[0].id})
  const approved = act({operation:'approve'})
  store.db.close()
  store = new WorkspaceStore(db)
  assert.deepEqual(refresh(),approved)
  await fs.unlink(nativePath)
  await projectWorkspace(store,project)
  await fs.writeFile(nativePath,original)
  const restored = refresh()
  assert.equal(restored.status,'Needs re-review')
  assert.equal(restored.comments[0].status,'Resolved')
  assert.equal(restored.history.length,2)
  assert.equal(restored.history[0].approved,null)
  assert.ok(restored.history[1].approved)
  assert.equal(store.db.prepare('SELECT approved_revision FROM workflow_reviews WHERE project=? AND document=?').get(...key).approved_revision,null)
})

test('duplicate formatted passages keep exact revision offsets and retain context across ambiguous rewrites', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'review-anchors-'))
  const store = new WorkspaceStore(path.join(root,'review.sqlite'))
  t.after(async () => { store.db.close(); await fs.rm(root,{recursive:true,force:true}) })
  const file = 'spec.md', native = path.join(root,file)
  const key = [store.register(root,'Contracts').id,file]
  const quote = 'Return **matching** keys.'
  const original = ['# Lookup','## First',quote,'## Second',quote,''].join('\r\n')
  const observe = () => store.transaction(() => {
    observeDocument(store,key,readDocument(root,file))
    return reviewDetails(store,key)
  })
  const act = (head, data) => store.transaction(() => changeReview(store,key,{version:head.version,revision:head.revision,...data}))
  await fs.writeFile(native,original)
  const start = original.lastIndexOf(quote)
  const reviewed = act(observe(),{operation:'comment',kind:'Question',body:'Which keys?',start,end:start+quote.length})
  const anchor = reviewed.comments[0]
  assert.equal(anchor.line,5)
  assert.equal(anchor.excerpt,quote)
  const prefix = '# Preface\r\n'
  await fs.writeFile(native,prefix + original)
  assert.equal(observe().comments[0].position,start+prefix.length)
  assert.throws(() => act(reviewed,{operation:'approve'}),/latest version/)
  await fs.writeFile(native,original + original)
  const rewritten = observe()
  assert.deepEqual({...rewritten.comments[0]},{...anchor,position:null,status:'Outdated'})
  assert.throws(() => act(rewritten,{operation:'approve'}),/outstanding comments/)
  const resolved = act(rewritten,{operation:'resolve',id:anchor.id})
  assert.equal(act(resolved,{operation:'reopen',id:anchor.id}).comments[0].excerpt,quote)
})
