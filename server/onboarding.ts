import fs from 'node:fs'
import path from 'node:path'
import { frameworks } from '../shared/environment.ts'
import { modelCatalog, protocol, validateSelection } from './catalog.ts'
import { findTool } from './environment.ts'
import { frameworkCommand } from './framework-cli.ts'
import { discoverWorkspace } from './frameworks.ts'
import { directory, RequestError, verifyRoot } from './repository.ts'
import type { WorkspaceStore } from './store.ts'

function newDirectory(value: unknown) {
  if (typeof value !== 'string' || !path.isAbsolute(value) || /[\x00-\x1f]/.test(value))
    throw new RequestError(400, 'Enter an absolute path for the new directory.')
  const target = path.resolve(value)
  const parent = path.dirname(target)
  const name = path.basename(target)
  if (!name || value.split(/[\\/]/).some(part => ['..', '.git'].includes(part.toLowerCase())) ||
      (process.platform === 'win32' && (!/^[a-z]:[\\/]/i.test(value) || /[<>:"|?*]|[. ]$/.test(name) ||
        /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name))))
    throw new RequestError(400, 'Choose a new project folder in an existing directory.')
  verifyRoot(parent)
  fs.mkdirSync(target) // Exclusive, including when two requests choose the same destination.
  return directory(target)
}

function cloneSource(value: unknown) {
  if (typeof value !== 'string' || !value || /[\x00-\x1f]/.test(value))
    throw new RequestError(400, 'Enter the repository URL or absolute local repository path.')
  if (path.isAbsolute(value)) return directory(value)
  if (/^(?:[a-z0-9_][\w.-]*@)?[a-z0-9][\w.-]*:(?![:/])[\w./~+-]+$/i.test(value)) return value
  try {
    const url = new URL(value)
    if (['https:', 'ssh:'].includes(url.protocol) && /^([a-z0-9]|\[)/i.test(url.hostname) &&
        !url.password && !url.search && !url.hash && (!url.username ||
          (url.protocol === 'ssh:' && /^[\w][\w.-]*$/.test(url.username))) &&
        value.startsWith(url.protocol + '//') && !/[\s\\]/.test(value)) return value
  } catch { /* Report the supported transports below. */ }
  throw new RequestError(400, 'Use an HTTPS or SSH repository address without embedded credentials, or an absolute local repository path.')
}

export async function onboard(store: WorkspaceStore, data: Record<string, unknown>, catalogRoot: string) {
  const source = data.source ?? 'existing'
  const agent = data.agent ?? store.preferences().agent
  const framework = data.framework ?? ''
  const name = data.name ?? ''
  if (typeof source !== 'string' || !['existing', 'new', 'clone'].includes(source) || typeof agent !== 'string' ||
      typeof name !== 'string' || name.length > 160 || typeof framework !== 'string' ||
      (framework && !frameworks.some(f => f === framework)) ||
      (data.gitInit !== undefined && typeof data.gitInit !== 'boolean'))
    throw new RequestError(400, 'Check the project source, name, agent and framework.')
  protocol(agent)
  let root = source === 'existing' ? directory(data.root) : ''
  if (root) {
    const existing = store.db.prepare('SELECT * FROM projects WHERE root=?').get(root)
    if (existing) return existing
  }
  const paths = store.toolPaths()
  const selection = { model: data.model ?? '', effort: data.effort ?? '' }
  if (typeof selection.model !== 'string' || typeof selection.effort !== 'string')
    throw new RequestError(400, 'Select a model and reasoning level from the catalog.')
  const defaults = { model: selection.model, effort: selection.effort }
  validateSelection(defaults.model || defaults.effort ? await modelCatalog(agent, paths, catalogRoot) : [], defaults)
  const remote = source === 'clone' ? cloneSource(data.remote) : ''
  const init = source === 'new' && data.gitInit === true
  if ((remote || init) && !findTool('git', paths))
    throw new RequestError(409, 'Configure Git in System health to clone or initialize a repository.')
  if (!root) {
    root = newDirectory(data.root)
    try {
      if (remote) await frameworkCommand(root, paths, 'git', ['clone', '--no-local', '--no-recurse-submodules', '--', remote, '.'], 300000)
      if (init) await frameworkCommand(root, paths, 'git', ['init', '--quiet'])
    } catch (error) {
      // Remove only an empty destination. Preserve anything written concurrently.
      try { verifyRoot(root); fs.rmdirSync(root) } catch {
        throw new RequestError(422, 'Git setup failed. Inspect the destination before retrying or registering it.')
      }
      throw error
    }
  }
  let preferred = framework
  if (!preferred && data.source !== undefined) {
    try {
      const detected = (await discoverWorkspace(root, agent, undefined, [], false)).frameworks
      if (detected.length === 1) preferred = detected[0].name
    } catch {
      // A damaged framework can still be registered and inspected in the workspace.
    }
  }
  return store.transaction(() => store.register(root, name, agent, preferred, defaults))
}
