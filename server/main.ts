import http from 'node:http'
import fs from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  directory,
  documentName,
  listDocuments,
  maxBytes,
  readDocument,
  RequestError,
  resolveFileLink,
  saveDocument,
} from './repository.ts'
import { WorkspaceStore } from './store.ts'
import { skillsApi } from './skill-api.ts'
import { inNativeSkillDirectory, packageLimits, within } from './skill-packages.ts'
import { localExecution } from './execution.ts'
import { repositoryFiles, repositoryFile, repositoryReadOnly, prepareRepositorySave } from './repository-files.ts'
import { findTool, inspectEnvironment } from './environment.ts'
import { assignComponent, discussionTask, editFeature, projectWorkspace, updateFeatureStatus } from './feature-workspace.ts'
import { applySetup, setupPlan } from './framework-setup.ts'
import { installationPlan, applyInstallation } from './installation.ts'
import { gitState, gitDiff, gitAction } from './git.ts'
import { ChatService, checkScope } from './chat.ts'
import { agentOptions, modelCatalog, validateSelection } from './catalog.ts'
import { onboard } from './onboarding.ts'
import { discoverWorkspace, frameworkSkillFile } from './frameworks.ts'
import { changeWorkflow } from './workflows.ts'
import { listenHost, listenUrls } from './listen-host.ts'
import { changeReview, historicalContent, observeDocument, reviewDetails } from './document-review.ts'

const configFile = process.env.SPEC_MANAGER_CONFIG || 'spec-manager.local.json'
const config =
  process.env.SPEC_MANAGER_CONFIG || fs.existsSync(configFile)
    ? JSON.parse(fs.readFileSync(configFile, 'utf8'))
    : {}
const port = Number(process.env.SPEC_MANAGER_PORT ?? config.port ?? 4317)
const bindHost = listenHost(process.argv.slice(2))
const allowedHosts = new Set<string>()
const dataDir = path.resolve(
  process.env.SPEC_MANAGER_DATA || config.dataDir || path.join(homedir(), '.spec-manager'),
)
const dist = fileURLToPath(new URL('../dist/', import.meta.url))
const staticTypes = new Map([
  ['/', 'text/html; charset=utf-8'],
  ['/favicon.svg', 'image/svg+xml'],
  ['/manifest.webmanifest', 'application/manifest+json'],
  ['/folded-s-192.png', 'image/png'],
  ['/folded-s-512.png', 'image/png'],
])
fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 })
const store = new WorkspaceStore(path.join(dataDir, 'workspace.sqlite'))
const chatService = new ChatService(store)
const skills = skillsApi(store, dataDir)

function managedFileReason(root: string, file: string) {
  const target = path.resolve(root, file)
  if (inNativeSkillDirectory(target) || within(path.join(dataDir,'skill-library'),target) || frameworkSkillFile(root,file) ||
      store.db.prepare('SELECT destination FROM skill_receipts').all().some(r => within(String(r.destination),target)))
    return 'Edit this package through Skills or its framework setup to review the native location.'
}

async function input(req: http.IncomingMessage, limit = maxBytes * 6 + 4096) {
  if (req.headers['content-type'] !== 'application/json')
    throw new RequestError(415, 'Send JSON data.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req) {
    size += chunk.length
    if (size > limit)
      throw new RequestError(413, 'Request too large.')
    chunks.push(chunk)
  }
  let value
  try {
    value = JSON.parse(Buffer.concat(chunks).toString('utf8'))
  } catch {
    throw new RequestError(400, 'Invalid JSON.')
  }
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new RequestError(400, 'Send an object.')
  return value
}

const server = http.createServer(async (req, res) => {
  function json(status: number, data: unknown) {
    res.writeHead(status, {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
    })
    res.end(JSON.stringify(data))
  }
  async function operation(run: (output: (chunk:string) => void) => Promise<unknown>) {
    if (req.headers.accept !== 'application/x-ndjson') return json(200,await run(() => {}))
    res.writeHead(200,{'Content-Type':'application/x-ndjson','Cache-Control':'no-store'})
    const send = (event: object) => { if (!res.destroyed) res.write(JSON.stringify(event)+'\n') }
    try { send({result:await run(output => send({output}))}) }
    catch (e) { send({error:e instanceof RequestError ? e.message : 'The operation failed. Inspect the current setup and refresh the preview.'}) }
    finally { res.end() }
  }
  try {
    const host = req.headers.host?.toLowerCase()
    if (!host || !allowedHosts.has(host))
      throw new RequestError(403, 'Use a server address printed at startup.')
    if (req.headers.origin && req.headers.origin !== new URL('http://' + host).origin)
      throw new RequestError(403, 'Open the app on this server.')
    const url = new URL(req.url || '/', 'http://' + host)
    const route = url.pathname
    const method = req.method
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'self'",
    )
    if (route.startsWith('/api/skills/')) {
      const controller = new AbortController()
      res.once('close',() => { if (!res.writableEnded) controller.abort() })
      const limit = route === '/api/skills/save' ? Math.ceil(packageLimits.total * 4 / 3) + 1024 * 1024 : undefined
      const result = await skills(route.slice('/api/skills/'.length),method || '',url.searchParams,method === 'POST' ? await input(req,limit) : {},controller.signal)
      if (!res.destroyed) json(200,result)
      return
    }
    if (route === '/api/state' && method === 'GET')
      return json(200, {
        projects: store.projects(),
        settings: store.preferences(),
        dataDir,
      })
    if (route === '/api/settings' && method === 'PUT')
      return json(200, store.configure(await input(req)))
    if (route === '/api/environment' && method === 'POST') {
      await input(req)
      return json(200, { ...await inspectEnvironment(store.toolPaths(), dataDir), installation: store.preferences().installation ?? 'isolated' })
    }
    if (route === '/api/environment/paths' && method === 'PUT')
      return json(200, store.setToolPaths(await input(req)))
    if (route === '/api/environment/install') {
      const tool = url.searchParams.get('tool') ?? '', action = url.searchParams.get('operation') ?? 'install'
      if (method === 'GET') return json(200,await installationPlan(store,dataDir,tool,action))
      if (method === 'POST') {
        const {token} = await input(req)
        return await operation(output => applyInstallation(store,dataDir,tool,action,token,output))
      }
    }
    const gitRoute = route.match(/^\/api\/projects\/([\w-]+)\/git(?:\/(diff))?$/)
    if (gitRoute) {
      if (method === 'GET') return json(200,gitRoute[2] ? await gitDiff(store,gitRoute[1],url.searchParams.get('path') || '',url.searchParams.get('staged') === '1',url.searchParams.get('token')) : await gitState(store,gitRoute[1]))
      if (method === 'POST' && !gitRoute[2]) return json(200,await gitAction(store,gitRoute[1],await input(req)))
    }
    if (route === '/api/onboarding/models' && method === 'GET')
      return json(200, await modelCatalog(url.searchParams.get('agent') || '', store.toolPaths(), dataDir))
    if (route === '/api/onboarding/git' && method === 'GET')
      return json(200, !!findTool('git', store.toolPaths()))
    if (route === '/api/onboarding/detect' && method === 'POST') {
      const data = await input(req)
      const workspace = await discoverWorkspace(directory(data.root), String(data.agent), undefined, [], false)
      return json(200, workspace.frameworks.map(f => f.name))
    }
    if (route === '/api/projects' && method === 'POST')
      return json(200, await onboard(store, await input(req), dataDir))
    const workspace = route.match(/^\/api\/projects\/([\w-]+)\/(identity|workspace|workflows|chats|agent-settings|features|framework-setup)(?:\/([\w-]+)(?:\/(turns|follow-up|cancel|answer))?)?$/)
    const imageRoute = route.match(/^\/api\/projects\/([\w-]+)\/chats\/([\w-]+)\/turns\/([\w-]+)\/images\/(\d+)$/)
    if (imageRoute && method === 'GET') {
      const [, project, chat, turn, position] = imageRoute
      const image = store.turnImage(project, chat, turn, Number(position))
      res.writeHead(200, { 'Content-Type': image.mime, 'Cache-Control': 'no-store', 'Cross-Origin-Resource-Policy': 'same-origin' })
      return res.end(image.data)
    }
    if (workspace) {
      const [, id, resource, chatId, action] = workspace
      const project = store.project(id)
      const root = String(project.root)
      const agent = String(project.agent)
      if (resource === 'identity' && !chatId && method === 'PUT') {
        const { name } = await input(req)
        if (typeof name !== 'string' || !name.trim() || name.length > 160)
          throw new RequestError(400, 'Enter a project name of up to 160 characters.')
        store.db.prepare('UPDATE projects SET name=? WHERE id=?').run(name.trim(), id)
        return json(200, store.project(id))
      }
      if (resource === 'workflows' && !chatId && method === 'POST') {
        const data = await input(req)
        const ws = await projectWorkspace(store, id)
        const fw = ws.frameworks.find(f => f.name === data.framework)
        const feature = fw?.features.find(f => f.key === data.scope)
        if (!fw || (data.scope !== '' && !feature)) throw new RequestError(409, 'Select an available framework and feature.')
        return json(200, store.transaction(() => changeWorkflow(store, id, fw, feature, data)))
      }
      if (resource === 'framework-setup' && !chatId) {
        const name = url.searchParams.get('framework') || ''
        const update = url.searchParams.get('operation') === 'update'
        if (method === 'GET') return json(200, await setupPlan(store, id, name, update))
        if (method === 'PUT') {
          const data = await input(req)
          const plan = await setupPlan(store, id, name)
          if (!plan.ready || plan.token !== data.token || store.project(id).agent !== agent)
            throw new RequestError(409, 'Setup changed. Refresh the preview.')
          store.assertIdle(id)
          store.db.prepare('UPDATE projects SET framework=? WHERE id=?').run(name, id)
          return json(200, plan)
        }
        if (method === 'POST') {
          const {token} = await input(req)
          return await operation(output => applySetup(store,id,name,token,update,output))
        }
      }
      if (resource === 'workspace' && !chatId && method === 'GET') {
        return json(200, await projectWorkspace(store, id))
      }
      if (resource === 'features' && !chatId && method === 'PUT')
        return json(200, await editFeature(store, id, await input(req)))
      if (resource === 'features' && !chatId && method === 'PATCH') {
        const data = await input(req)
        return json(200, 'review' in data ? await updateFeatureStatus(store, id, data) : await assignComponent(store, id, data))
      }
      if (resource === 'features' && !chatId && method === 'POST') {
        const data = await input(req)
        if (typeof data.name !== 'string' || !data.name.trim() || data.name.length > 160)
          throw new RequestError(400, 'Enter a feature name of up to 160 characters.')
        if (!project.writable) throw new RequestError(409, 'Enable workspace edits in Settings to create a feature.')
        store.assertIdle(id)
        const chat = store.createChat(id, '', agent, data.name.trim().slice(0, 120))
        try {
          const turn = await chatService.start(id, chat.id, data.description, { framework: data.framework,
            id: data.framework === 'SpecDD' ? 'create' : 'specify', name: data.name, target: data.target })
          return json(202, { chat: chat.id, turn: turn.id })
        } catch (e) {
          store.db.prepare('DELETE FROM chats WHERE id=? AND NOT EXISTS(SELECT 1 FROM turns WHERE chat=?)').run(chat.id, chat.id)
          throw e
        }
      }
      if (resource === 'agent-settings' && !chatId) {
        const scope = url.searchParams.get('scope') || ''
        const target = url.searchParams.get('agent') ?? agent
        if (scope && target !== agent) throw new RequestError(400, 'Features inherit the project agent.')
        if (method === 'GET') {
          if (url.searchParams.get('effective') === '1') return json(200, store.selections(id, scope).effective)
          const options = await agentOptions(target, store.toolPaths(), root, url.searchParams.has('refresh'))
          return json(200, { ...options, ...store.selections(id, scope), writable: !!project.writable })
        }
        if (method === 'PUT') {
          const data = await input(req)
          store.assertIdle(id)
          if (data.expectedAgent !== agent || typeof data.writable !== 'boolean')
            throw new RequestError(409, 'Reopen settings for the current project agent.')
          await checkScope(store, id, scope)
          const options = await agentOptions(target, store.toolPaths(), root)
          const selection = { model: data.model, effort: data.effort }
          validateSelection(options.models, selection, scope ? store.selections(id, '').defaults.model : '')
          if (!scope && agent === target) store.validateInheritedEfforts(id, selection.model, options.models)
          return json(200, store.configureAgent(id, scope, target, agent, selection, data.writable, data.confirmed === true))
        }
      }
      if (resource === 'chats' && !chatId) {
        const scope = url.searchParams.get('scope') ?? ''
        if (method === 'GET') return json(200, store.chats(id, scope, agent))
        if (method === 'POST') {
          const { title, taskId } = await input(req)
          if (taskId !== undefined) {
            const feature = await checkScope(store, id, scope)
            if (store.project(id).agent !== agent) throw new RequestError(409, 'The project agent changed. Reopen chat.')
            const task = discussionTask(root, feature, taskId)
            return json(200, store.taskChat(id, scope, agent, task.id))
          }
          if (typeof title !== 'string' || !title.trim() || title.length > 120)
            throw new RequestError(400, 'Enter a conversation name of up to 120 characters.')
          await checkScope(store, id, scope)
          if (store.project(id).agent !== agent) throw new RequestError(409, 'The project agent changed. Reopen chat.')
          return json(201, store.createChat(id, scope, agent, title.trim()))
        }
      }
      if (resource === 'chats' && chatId) {
        store.chat(id, chatId)
        if (!action && method === 'GET') return json(200, chatService.history(chatId))
        if (!action && method === 'PATCH') return json(200, store.editChat(id, chatId, await input(req)))
        if (action === 'answer' && method === 'POST') {
          chatService.answer(chatId, await input(req))
          return json(200, {})
        }
        if (action === 'turns' && method === 'POST') {
          const data = await input(req)
          return json(202, await chatService.start(id, chatId, data.prompt, data.action, { images: data.images, skills:data.skills }))
        }
        if (action === 'follow-up' && method === 'POST') {
          await chatService.followUp(id, chatId, await input(req))
          return json(202, {})
        }
        if (action === 'cancel' && method === 'POST') {
          chatService.cancel(chatId, (await input(req)).turn)
          return json(200, {})
        }
      }
    }
    const match = route.match(
      /^\/api\/projects\/([\w-]+)\/(files|branch|document|review|repository-files|repository-file)$/,
    )
    if (match) {
      const root = String(store.project(match[1]).root)
      const file = url.searchParams.get('path') || ''
      if (method === 'GET' && match[2] === 'repository-files')
        return json(200, await repositoryFiles(root, dataDir))
      const key: [string,string] = [match[1], file]
      if (match[2] === 'repository-file' && method === 'GET') {
        const href = url.searchParams.get('href')
        const target = href === null ? file : resolveFileLink(root, href, url.searchParams.get('source') ?? undefined)
        const current = await repositoryFile(root, target, dataDir)
        const readOnly = current.image ? undefined : managedFileReason(root, target) || repositoryReadOnly(root, target)
        return json(200, { ...current, readOnly, path: href === null ? undefined : target })
      }
      if (match[2] === 'repository-file' && method === 'PUT') {
        const edit = await input(req)
        const save = await prepareRepositorySave(root, file, dataDir, edit.content, edit.revision)
        const saved = store.transaction(() => {
          store.assertIdle(key[0])
          const reason = managedFileReason(root, file)
          if (reason) throw new RequestError(403, reason)
          if (documentName.test(file)) observeDocument(store, key, readDocument(root, file))
          const next = save()
          if (documentName.test(file)) observeDocument(store, key, next)
          return next
        })
        return json(200, { revision: saved.revision, content: saved.content.replace(/^\uFEFF/, '') })
      }
      if (match[2] === 'review') {
        if (method === 'GET') return json(200, store.transaction(() => {
          observeDocument(store, key, readDocument(root, file))
          const revision = url.searchParams.get('revision')
          return revision ? { revision, content: historicalContent(store, key, revision) } : reviewDetails(store, key)
        }))
        if (method === 'POST') {
          const data = await input(req)
          if (data.operation === 'submit') return json(202, await chatService.submitReview(match[1], file, data))
          return json(200, store.transaction(() => changeReview(store, key, data)))
        }
      }
      if (method === 'GET' && match[2] === 'files')
        return json(200, await listDocuments(root))
      if (method === 'GET' && match[2] === 'branch')
        return json(200, await localExecution.currentBranch(root, findTool('git', store.toolPaths())))
      if (method === 'GET' && match[2] === 'document')
        return json(200, store.transaction(() => observeDocument(store, key, readDocument(root, file))))
      if (method === 'PUT' && match[2] === 'document') {
        const data = await input(req)
        const saved = store.transaction(() => {
          store.assertIdle(match[1])
          const reason = managedFileReason(root, file)
          if (reason) throw new RequestError(409, reason)
          if (data.revision !== null) observeDocument(store, key, readDocument(root, file))
          return observeDocument(store, key, saveDocument(root, file, data.content, data.revision))
        })
        if (store.preferences().logging)
          console.info(
            JSON.stringify({ event: 'document.saved', project: match[1] }),
          )
        return json(200, saved)
      }
    }
    const contentType = /^\/assets\/[\w.-]+\.(js|css)$/.test(route)
      ? (route.endsWith('.js') ? 'text/javascript' : 'text/css')
      : staticTypes.get(route)
    if (method === 'GET' && contentType) {
      const asset = path.join(
        dist,
        route === '/' ? 'index.html' : route.slice(1),
      )
      res.setHeader('Content-Type', contentType)
      return res.end(await fs.promises.readFile(asset))
    }
    throw new RequestError(404, 'Resource not found.')
  } catch (err) {
    if (err instanceof RequestError)
      return json(err.status, { error: err.message })
    const code = (err as NodeJS.ErrnoException).code
    if (code === 'EEXIST')
      return json(409, { error: 'A file already exists at this path.' })
    if (code === 'ENOENT')
      return json(404, { error: 'File or directory no longer exists.' })
    if (code === 'EACCES' || code === 'EPERM')
      return json(403, { error: 'Permission denied.' })
    json(500, { error: 'The server could not complete this operation.' })
  }
})
server.listen(port, bindHost, () => {
  const addr = server.address() as { address: string; port: number }
  const urls = listenUrls(bindHost, addr.address, addr.port)
  for (const url of urls) {
    allowedHosts.add(url.host)
    allowedHosts.add(url.hostname + ':' + addr.port)
    console.info('Spec Manager at ' + url.origin)
  }
})
function shutdown() {
  server.close()
  chatService.shutdown()
}
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
