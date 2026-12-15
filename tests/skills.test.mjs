import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { crc32 } from 'node:zlib'
import { WorkspaceStore } from '../server/store.ts'
import { SkillLibrary, catalog } from '../server/skill-library.ts'
import { SkillInstaller } from '../server/skill-installation.ts'
import { PackageTree, readTree, readZip } from '../server/skill-packages.ts'
import { acquireSource } from '../server/skill-sources.ts'
import { skillsApi } from '../server/skill-api.ts'
import { diskInventory } from '../server/skill-inventory.ts'
import { findTool } from '../server/environment.ts'
import { devinUserBase } from '../server/skill-adapters.ts'
import { startServer } from './local-server.mjs'

const instructions = Buffer.from('---\nname: review-notes\ndescription: Review the notes.\ncustom-field: preserved\n---\nRead the notes.\n')
const source = { kind:'editor', locator:'', subdirectory:'' }
function setup(t) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(),'skills-test-'))
  const root = path.join(tmp,'project'), data = path.join(tmp,'data')
  fs.mkdirSync(root); fs.mkdirSync(data)
  const file = path.join(data,'workspace.sqlite')
  const store = new WorkspaceStore(file)
  const id = store.register(root,'Notes','Codex').id
  store.db.prepare('UPDATE projects SET writable=1 WHERE id=?').run(id)
  const library = new SkillLibrary(store,data), installer = new SkillInstaller(library)
  const tree = new PackageTree()
  tree.add('SKILL.md',instructions)
  tree.add('scripts/marker.js',Buffer.from("throw Error('must never execute')"))
  tree.add('assets/sample.bin',Buffer.from([0,1,128,255]))
  tree.add('references/empty')
  const revision = library.publish(tree,source,{})
  const request = { project:id, packageId:revision.packageId, revision:revision.id, scope:'project', action:'install' }
  t.after(() => { store.db.close(); fs.rmSync(tmp,{ recursive:true,force:true,maxRetries:5 }) })
  return { tmp,root,data,file,store,id,library,installer,tree,revision,request }
}

// A stored-entry ZIP, including the central directory fields used to classify links and special files.
function zip(entries) {
  const blocks = [], central = []
  let offset = 0
  for (const [name,bytes,mode = 0o100644] of entries) {
    const filename = Buffer.from(name), crc = crc32(bytes)
    const local = Buffer.alloc(30)
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20,4); local.writeUInt32LE(crc,14)
    local.writeUInt32LE(bytes.length,18); local.writeUInt32LE(bytes.length,22); local.writeUInt16LE(filename.length,26)
    blocks.push(local,filename,bytes)
    const c = Buffer.alloc(46)
    c.writeUInt32LE(0x02014b50); c.writeUInt16LE(0x314,4); c.writeUInt16LE(20,6); c.writeUInt32LE(crc,16)
    c.writeUInt32LE(bytes.length,20); c.writeUInt32LE(bytes.length,24); c.writeUInt16LE(filename.length,28)
    c.writeUInt32LE((mode * 65536) >>> 0,38); c.writeUInt32LE(offset,42); central.push(c,filename)
    offset += local.length + filename.length + bytes.length
  }
  const index = Buffer.concat(central), end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.length,8); end.writeUInt16LE(entries.length,10)
  end.writeUInt32LE(index.length,12); end.writeUInt32LE(offset,16)
  return Buffer.concat([...blocks,index,end])
}

test('directory, ZIP and committed Git blobs produce identical bytes without materializing a checkout', async t => {
  const {tmp,tree,data,root} = setup(t)
  const folder = path.join(tmp,'source')
  fs.mkdirSync(folder); tree.write(folder)
  const entries = [...tree.files].map(([name,entry]) => [name,entry.bytes])
  const archive = path.join(tmp,'source.zip')
  fs.writeFileSync(archive,zip(entries))
  const git = findTool('git',{})
  assert.ok(git)
  const run = (...args) => execFileSync(git,args,{ cwd:folder,windowsHide:true })
  run('init','-q'); run('-c','core.autocrlf=false','add','.')
  run('-c','user.name=Test','-c','user.email=test@example.invalid','commit','-qm','fixture')
  const server = await startServer(data)
  try {
    for (const [kind,locator] of [['git',folder],['directory',folder],['zip',archive]]) {
      const response = await fetch(new URL('/api/skills/import',server.url),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({source:{kind,locator}})})
      assert.equal(response.status,200)
      const result = await response.json()
      assert.deepEqual(result.files,tree.manifest())
      if (kind === 'git') assert.match(result.source.commit,/^[a-f0-9]{40,64}$/)
    }
    const inventory = await (await fetch(new URL('/api/skills/catalog',server.url))).json()
    assert.deepEqual(inventory.assignments,[])
    assert.deepEqual(inventory.receipts,[])
    assert.equal(fs.existsSync(path.join(root,'.agents')),false)
  } finally { await server.stop() }
  fs.mkdirSync(path.join(folder,'second')); fs.writeFileSync(path.join(folder,'second/SKILL.md'),instructions)
  assert.deepEqual((await acquireSource({kind:'directory',locator:folder},null)).choices,['','second'])
})

test('archive validation rejects conflicting entries, malformed data, unsafe paths and links before publication', async () => {
  for (const entries of [
    [['../outside',instructions]],[['/absolute',instructions]],[['NUL.txt',instructions]],[['folder/link',instructions,0o120777]],
    [['a',instructions],['A',instructions]],[['a',instructions],['a/b',instructions]],[['a',instructions],['a',instructions]],
  ]) await assert.rejects(readZip(zip(entries)))
  await assert.rejects(readZip(Buffer.from('invalid')))
  const bad = zip([['SKILL.md',instructions]])
  bad[37] ^= 8
  await assert.rejects(readZip(bad))
})

test('preview binds live bytes, current agent, destination and version; repairs and removal retain unmanaged data', t => {
  const {store,id,root,installer,library,revision,request,tree} = setup(t)
  const preview = installer.preview(request)
  assert.equal(fs.existsSync(preview.destination),false)
  installer.apply(preview.token)
  assert.throws(() => installer.apply(preview.token),/expired/)
  assert.equal(readTree(preview.destination).fingerprint(),tree.fingerprint())
  const asset = path.join(preview.destination,'assets/sample.bin')
  const stale = installer.preview(request)
  fs.unlinkSync(asset)
  assert.throws(() => installer.apply(stale.token),/changed/)
  assert.equal(fs.existsSync(asset),false)
  assert.equal(diskInventory(store,id).copies.find(c => c.packageId === revision.packageId).health,'modified')
  installer.apply(installer.preview(request).token)
  const edited = path.join(preview.destination,'scripts/marker.js'), extra = path.join(preview.destination,'user.txt')
  fs.writeFileSync(extra,'keep'); fs.writeFileSync(edited,'local edits')
  tree.add('references/new.md',Buffer.from('version 2'))
  const v2 = library.publish(tree,source,{ id:revision.packageId,expected:revision.id })
  assert.deepEqual(library.publish(tree,source,{ id:revision.packageId,expected:revision.id }),v2)
  assert.equal(fs.existsSync(path.join(preview.destination,'references/new.md')),false)
  const remove = installer.preview({ ...request,action:'remove' })
  assert.ok(remove.keep.includes('scripts/marker.js'))
  installer.apply(remove.token)
  assert.equal(fs.readFileSync(extra,'utf8'),'keep')
  assert.equal(fs.readFileSync(edited,'utf8'),'local edits')
  assert.equal(fs.existsSync(asset),false)
  const changedAgent = installer.preview(request)
  store.db.prepare('UPDATE projects SET agent=? WHERE id=?').run('Claude Code',id)
  assert.throws(() => installer.apply(changedAgent.token),/changed/)
  assert.equal(fs.existsSync(path.join(root,'.claude')),false)
})

test('assignments and receipts survive reopening, pin independent versions and protect framework locations', async t => {
  const {tmp,file,data,store,root,id,tree,revision,request,installer,library} = setup(t)
  installer.apply(installer.preview(request).token)
  const api = skillsApi(store,data), query = new URLSearchParams()
  await api('assignment','POST',query,{ id:revision.packageId,project:id,revision:revision.id,pinned:true,hidden:true })
  tree.add('test.txt',Buffer.from('new'))
  const v2 = library.publish(tree,source,{ id:revision.packageId,expected:revision.id })
  assert.throws(() => installer.preview({...request,revision:v2.id}),/Unpin/)
  const second = path.join(tmp,'second'); fs.mkdirSync(second)
  const project2 = store.register(second,'Second','Codex').id
  store.db.prepare('UPDATE projects SET writable=1 WHERE id=?').run(project2)
  installer.apply(installer.preview({...request,project:project2,revision:v2.id}).token)
  const reopened = new WorkspaceStore(file)
  try {
    const data = catalog(reopened)
    assert.deepEqual(data.receipts.map(r => r.revision).sort(),[v2.id,revision.id].sort())
    assert.equal(data.assignments.find(a => a.project === id).pinned,true)
  } finally { reopened.db.close() }
  const manifest = path.join(root,'.specify/integrations')
  fs.mkdirSync(manifest,{recursive:true}); fs.writeFileSync(path.join(manifest,'codex.manifest.json'),JSON.stringify({files:{'.agents/skills/review-notes/SKILL.md':{}}}))
  assert.throws(() => installer.preview(request),/Framework setup/)
  const endpoint = await startServer(data)
  try {
    const res = await fetch(new URL('/api/projects/' + id + '/document?path=.agents/skills/review-notes/SKILL.md',endpoint.url),{
      method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({content:'unapproved',revision:null}),
    })
    assert.equal(res.status,409); assert.match((await res.json()).error,/framework setup/)
  } finally { await endpoint.stop() }
})

test('linked source directories and swapped native ancestors cannot authorize an outside write', async t => {
  const {tmp,root,installer,request} = setup(t)
  const outside = path.join(tmp,'outside'); fs.mkdirSync(outside)
  const plan = installer.preview(request)
  fs.symlinkSync(outside,path.join(root,'.agents'),process.platform === 'win32' ? 'junction' : 'dir')
  assert.throws(() => installer.apply(plan.token))
  assert.deepEqual(fs.readdirSync(outside),[])
  await assert.rejects(acquireSource({kind:'directory',locator:path.join(root,'.agents')},null))
})

test('interrupted replacement restores the prior copy, or completes the receipt for verified new bytes', t => {
  const {store,installer,library,tree,revision,request,root} = setup(t)
  const first = installer.apply(installer.preview(request).token)
  const before = readTree(first.destination).fingerprint()
  tree.add('references/later.md',Buffer.from('later'))
  const v2 = library.publish(tree,source,{id:revision.packageId,expected:revision.id})
  const relative = '.agents/skills/review-notes'
  for (const installed of [false,true]) {
    const scratch = '.spec-manager-skill-recovery-' + installed
    const dir = path.join(root,scratch); fs.mkdirSync(dir)
    fs.renameSync(first.destination,path.join(dir,'previous'))
    if (installed) { fs.mkdirSync(first.destination); tree.write(first.destination) }
    const receipt = {...catalog(store).receipts[0],revision:v2.id}
    const journal = {receipt,action:'install',base:root,relative,scratch,before,after:tree.fingerprint(),keepBackup:true,
      affected:[request.project],owner:2147483647}
    store.db.prepare('INSERT INTO skill_operations VALUES(?,?)').run(first.destination,JSON.stringify(journal))
    assert.throws(() => store.assertIdle(request.project),/recovery/)
    new SkillInstaller(library)
    assert.equal(catalog(store).receipts[0].revision,installed ? v2.id : revision.id)
    assert.equal(readTree(first.destination).fingerprint(),installed ? tree.fingerprint() : before)
    assert.equal(store.db.prepare('SELECT count(*) AS n FROM skill_operations').get().n,0)
  }
})

test('explicit user install is inherited; unassignment and removal of a project copy retain the shared copy', async t => {
  const {tmp,root,id,data,store,request,installer} = setup(t)
  const oldHome = process.env.CLAUDE_CONFIG_DIR
  const personal = path.join(tmp,'personal'); fs.mkdirSync(personal)
  process.env.CLAUDE_CONFIG_DIR = personal
  try {
    store.db.prepare("UPDATE projects SET agent='Claude Code' WHERE id=?").run(id)
    const other = path.join(tmp,'other'); fs.mkdirSync(other)
    const second = store.register(other,'Other notes','Claude Code').id
    const preview = installer.preview({...request,scope:'user'})
    assert.deepEqual(preview.affected.sort(),[id,second].sort())
    assert.equal(fs.existsSync(path.join(personal,'skills')),false)
    installer.apply(preview.token)
    const projectCopy = installer.apply(installer.preview(request).token)
    assert.equal(diskInventory(store,id).copies.find(c => c.destination === projectCopy.destination).reason,'A personal command shadows the project copy.')
    const api = skillsApi(store,data)
    await api('assignment','POST',new URLSearchParams(),{project:id,id:request.packageId,unassign:true})
    assert.equal(diskInventory(store,second).copies.find(c => c.name === 'review-notes').scope,'user')
    installer.apply(installer.preview({...request,action:'remove'}).token)
    assert.equal(fs.existsSync(path.join(root,'.claude/skills/review-notes')),false)
    assert.equal(fs.existsSync(path.join(preview.destination,'SKILL.md')),true)
  } finally {
    if (oldHome === undefined) delete process.env.CLAUDE_CONFIG_DIR
    else process.env.CLAUDE_CONFIG_DIR = oldHome
  }
})

test('concurrent edits preserve the draft base, binary assets, raw metadata and source provenance', async t => {
  const {store,data,tmp,tree} = setup(t)
  const dir = path.join(tmp,'import'); fs.mkdirSync(dir); tree.write(dir)
  const api = skillsApi(store,data), query = new URLSearchParams()
  const body = {source:{kind:'directory',locator:dir}}
  const original = await api('import','POST',query,body)
  assert.deepEqual(await api('import','POST',query,body),original)
  const edit = {id:original.packageId,expected:original.id,changes:[{path:'references/draft.md',base64:Buffer.from('one').toString('base64')}]}
  const saved = await api('save','POST',query,edit)
  await assert.rejects(api('save','POST',query,{...edit,changes:[{path:'two',base64:'Mg=='}]}),/newer revision/)
  for (const file of ['SKILL.md','assets/sample.bin']) {
    const result = await api('file','GET',new URLSearchParams({id:saved.packageId,revision:saved.id,path:file}),{})
    assert.deepEqual(Buffer.from(result.base64,'base64'),tree.files.get(file).bytes)
  }
  assert.equal(catalog(store).revisions.find(r => r.id === original.id).source.locator,dir)
})

test('Devin uses platform-specific user config, respects disabled imports and reports trigger conflicts', t => {
  const {root,id,store,tree} = setup(t)
  assert.equal(devinUserBase('win32',{APPDATA:'X:\\profile'},'C:\\home'),'X:\\profile')
  assert.equal(devinUserBase('linux',{XDG_CONFIG_HOME:'/xdg'},'/home/user'),'/xdg')
  assert.equal(devinUserBase('darwin',{},'/home/user'),'/home/user/.config')
  store.db.prepare("UPDATE projects SET agent='Devin CLI' WHERE id=?").run(id)
  const custom = path.join(root,'.devin/skills/model-only'), imported = path.join(root,'.claude/skills/other')
  for (const folder of [custom,imported]) { fs.mkdirSync(folder,{recursive:true}); tree.write(folder) }
  fs.writeFileSync(path.join(custom,'SKILL.md'),'---\nname: notes\ndescription: For the model\ntriggers: [model]\n---\nRead the notes.')
  fs.writeFileSync(path.join(root,'.devin/config.json'),'{"read_config_from":{"claude":false}}')
  let copies = diskInventory(store,id).copies
  assert.equal(copies.some(c => c.destination === imported),false)
  assert.equal(copies.find(c => c.destination === custom).callable,false)
  fs.writeFileSync(path.join(root,'.devin/config.json'),'{"read_config_from":{"claude":true}}')
  copies = diskInventory(store,id).copies
  assert.ok(copies.some(c => c.destination === imported && !c.callable))
})
