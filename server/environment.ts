import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { stripVTControlCharacters } from 'node:util'
import type { EnvironmentReport, ToolId, ToolPaths, ToolReport } from '../shared/environment.ts'
import { RequestError } from './repository.ts'

const windows = process.platform === 'win32'
type Definition = { label: string; names: string[]; npmEntry?: string }
const tools: Record<ToolId, Definition> = {
  git: { label: 'Git', names: ['git'] },
  python: { label: 'Python', names: windows ? ['python', 'py', 'python3'] : ['python3', 'python'] },
  uv: { label: 'uv', names: ['uv'] },
  node: { label: 'Node.js', names: ['node'] },
  npm: { label: 'npm', names: ['npm'], npmEntry: 'npm/bin/npm-cli.js' },
  powershell: { label: 'PowerShell', names: windows ? ['pwsh', 'powershell'] : ['pwsh'] },
  codex: { label: 'Codex', names: ['codex'], npmEntry: '@openai/codex/bin/codex.js' },
  claude: { label: 'Claude Code', names: ['claude'], npmEntry: '@anthropic-ai/claude-code/cli.js' },
  devin: { label: 'Devin CLI', names: ['devin'] },
  specify: { label: 'Specify', names: ['specify'] },
  specdd: { label: 'SpecDD', names: ['specdd'], npmEntry: 'specdd/dist/main.js' },
}

function namesFor(id: ToolId) {
  const tool = tools[id]
  if (!windows) return tool.names
  return tool.names.flatMap(name => tool.npmEntry ? [name + '.exe', name + '.cmd'] : [name + '.exe'])
}

export function validateToolPaths(input: unknown): ToolPaths {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new RequestError(400, 'Send executable paths by tool name.')
  const paths: ToolPaths = {}
  for (const [key, value] of Object.entries(input)) {
    if (!Object.hasOwn(tools, key) || typeof value !== 'string')
      throw new RequestError(400, 'Unknown tool or invalid executable path.')
    const id = key as ToolId
    if (value === '') continue
    const name = path.basename(value)
    const absolute = windows ? /^[a-z]:[\\/]/i.test(value) : path.isAbsolute(value)
    if (!absolute || /[\x00-\x1f]/.test(value) ||
        !namesFor(id).includes(windows ? name.toLowerCase() : name))
      throw new RequestError(400, 'Choose an absolute path to ' + namesFor(id).join(' or ') + '.')
    paths[id] = path.normalize(value)
  }
  return paths
}

function executable(file: string) {
  try {
    fs.accessSync(file, fs.constants.X_OK)
    return fs.statSync(file).isFile()
  } catch {
    return false
  }
}

export function findTool(id: ToolId, paths: ToolPaths): string | null {
  const override = paths[id]
  if (override) return executable(override) ? override : null
  const dirs = (process.env.PATH ?? '').split(path.delimiter)
    .map(dir => dir.replace(/^"(.*)"$/, '$1')).filter(dir => path.isAbsolute(dir))
  for (const name of namesFor(id)) {
    for (const dir of dirs) {
      const file = path.join(dir, name)
      // Skip the Windows Store placeholder, which can open the Store during discovery.
      if (windows && id === 'python' && /\\Microsoft\\WindowsApps\\/i.test(file)) continue
      if (executable(file)) return file
    }
  }
  return null
}

function probe(file: string, args: string[], cwd: string) {
  return new Promise<{ code: string | number | null; output: string }>(resolve => {
    const child = execFile(file, args, {
      cwd, windowsHide: true, timeout: 6000, maxBuffer: 64 * 1024, encoding: 'utf8',
      env: { ...process.env, NO_COLOR: '1', CI: '1' },
    }, (err, stdout, stderr) => {
      resolve({
        code: err ? err.code ?? null : 0,
        output: stripVTControlCharacters(stdout + '\n' + stderr).trim(),
      })
    })
    child.stdin?.end()
  }).catch(() => ({ code: null, output: '' }))
}

function authentication(id: ToolId, code: string | number | null, output: string): ToolReport['auth'] {
  if (typeof code !== 'number') return 'unknown'
  if (id === 'claude') {
    try {
      const status = JSON.parse(output)
      if (status.loggedIn === true && code === 0) return 'signed in'
      if (status.loggedIn === false) return 'signed out'
    } catch { /* Older clients may lack structured status. */ }
  }
  if (/\b(?:not (?:logged in|signed in|authenticated)|logged out|unauthenticated)\b/i.test(output))
    return 'signed out'
  if (code === 0 && (id === 'codex' || /\b(?:logged in|signed in|authenticated)\b/i.test(output)))
    return 'signed in'
  return 'unknown'
}

function specddPackageVersion(entry: string) {
  try {
    const script = fs.realpathSync(entry)
    const root = path.dirname(path.dirname(script))
    const manifest = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'))
    if (manifest.name === 'specdd' && typeof manifest.bin?.specdd === 'string' &&
        path.resolve(root, manifest.bin.specdd) === script &&
        typeof manifest.version === 'string' && /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(manifest.version))
      return manifest.version as string
  } catch { /* Non-npm installations may not ship a package manifest. */ }
  return null
}

export function toolCommand(id: ToolId, file: string, paths: ToolPaths) {
  let program = file
  const prefix: string[] = []
  if (windows && file.toLowerCase().endsWith('.cmd')) {
    // Run the package entry point directly, including for install paths with spaces.
    const bin = path.dirname(file)
    const modules = path.basename(bin) === '.bin' ? path.dirname(bin) : path.join(bin, 'node_modules')
    const entry = path.join(modules, tools[id].npmEntry!)
    const node = findTool('node', paths)
    if (!node || !fs.existsSync(entry)) return null
    program = node
    prefix.push(entry)
  }
  return { program, prefix }
}

export function resolveToolCommand(id: ToolId, args: string[], paths: ToolPaths) {
  const executable = findTool(id, paths)
  const command = executable && toolCommand(id, executable, paths)
  return command ? [command.program, ...command.prefix, ...args] : []
}

export async function inspectTool(id: ToolId, paths: ToolPaths, cwd: string): Promise<ToolReport> {
  const file = findTool(id, paths)
  const result: ToolReport = { id, label: tools[id].label, path: file, version: null, auth: null }
  const command = file && toolCommand(id, file, paths)
  if (!command) return result
  const { program, prefix } = command
  let args = ['--version']
  if (id === 'specify') args = ['version']
  if (id === 'powershell')
    args = ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', '$PSVersionTable.PSVersion.ToString()']
  const version = await probe(program, [...prefix, ...args], cwd)
  if (id === 'specdd' && version.code !== 0) {
    // Some releases expose --version only on init/update, to select a framework release.
    const help = await probe(program, [...prefix, '--help'], cwd)
    if (help.code === 0 && /\bspecdd\b/i.test(help.output))
      result.version = specddPackageVersion(prefix[0] ?? program)
    return result
  }
  if (version.code !== 0) return result
  const pattern = id === 'specify'
    ? /(?:CLI\s+Version|Specify(?:\s+CLI)?\s+Version)\s*[:│]?\s*v?(\d+\.\d+(?:\.\d+)*)/i
    : /\bv?(\d+\.\d+(?:\.\d+)*)/i
  result.version = version.output.match(pattern)?.[1] ?? null
  if (result.version && ['codex', 'claude', 'devin'].includes(id)) {
    const auth = await probe(program, [...prefix, id === 'codex' ? 'login' : 'auth', 'status'], cwd)
    result.auth = authentication(id, auth.code, auth.output)
  }
  return result
}

export async function inspectEnvironment(paths: ToolPaths, cwd: string): Promise<EnvironmentReport> {
  const ids = Object.keys(tools) as ToolId[]
  return { platform: process.platform, paths, tools: await Promise.all(ids.map(id => inspectTool(id, paths, cwd))) }
}
