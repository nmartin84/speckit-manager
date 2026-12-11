import { execFile } from 'node:child_process'
import path from 'node:path'
import { resolveToolCommand } from './environment.ts'
import type { ToolId, ToolPaths } from '../shared/environment.ts'
import { verifyRoot, RequestError } from './repository.ts'

export function frameworkCommand(root: string, paths: ToolPaths, tool: ToolId, args: string[], timeout = 10000, started?: (pid: number) => void, output?: (chunk: string) => void, environment?: NodeJS.ProcessEnv, acceptedExitCodes: readonly number[] = []) {
  verifyRoot(root)
  const [program, ...argv] = resolveToolCommand(tool, args, paths)
  if (!program) throw new RequestError(409, 'Configure ' + tool + ' in System health.')
  return new Promise<string>((resolve, reject) => {
    const env = { ...process.env, ...environment }
    // Specify's inherited project overrides must not redirect a registered workspace.
    for (const key of Object.keys(env)) if (/^(SPECIFY_(INIT_DIR|FEATURE.*)|GIT_(DIR|WORK_TREE|INDEX_FILE))$/i.test(key)) delete env[key]
    if (tool === 'git' && args[0] === 'clone') {
      const allowed = path.isAbsolute(args.at(-2)!) ? ['file'] : ['https', 'ssh']
      env.GIT_ALLOW_PROTOCOL = allowed.filter(p => !process.env.GIT_ALLOW_PROTOCOL || process.env.GIT_ALLOW_PROTOCOL.split(':').includes(p)).join(':')
      env.GIT_TERMINAL_PROMPT = '0'
    }
    if (tool === 'git') {
      env.GIT_TERMINAL_PROMPT = '0'
      env.GIT_MERGE_AUTOEDIT = 'no'
      env.GIT_LITERAL_PATHSPECS = '1'
    }
    const child = execFile(program, argv, {
      cwd: root, windowsHide: true, timeout, env, maxBuffer: 4 * 1024 * 1024, encoding: 'utf8',
    }, (err, stdout) => {
      if (!err || (typeof err.code === 'number' && acceptedExitCodes.includes(err.code))) return resolve(stdout)
      const operation = tool + ' ' + args[0]
      if (err.code === 'ENOENT') return reject(new RequestError(409, 'The ' + tool + ' executable is missing. Check its path in System health.'))
      const reason = err.code === 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' ? 'exceeded the output limit' : err.killed ? 'timed out after ' + timeout / 1000 + ' seconds' :
        typeof err.code === 'number' ? 'exited with code ' + err.code : 'could not finish'
      reject(new RequestError(422, operation + ' ' + reason + '. Check the tool in System health and inspect the repository before retrying.'))
    })
    child.stdin?.end()
    if (output) for (const stream of [child.stdout, child.stderr]) stream?.setEncoding('utf8').on('data', output)
    if (child.pid) started?.(child.pid)
  })
}

type Artifact = { kind: string; name: string; stack?: { active: boolean; sourcePath: string | null }[] }
const cache = new Map<string, { until: number; value: Promise<Artifact[] | null> }>()
export function invalidateInventory() { cache.clear() }
export function inventory(root: string, paths: ToolPaths) {
  const key = JSON.stringify([root, paths.specify])
  const old = cache.get(key)
  if (old && old.until > Date.now()) return old.value
  const value = (async () => {
    try {
      const data = JSON.parse(await frameworkCommand(root, paths, 'specify', ['artifact', 'list', '--json']))
      return Array.isArray(data) ? data as Artifact[] : null
    } catch { return null }
  })()
  cache.set(key, { until: Date.now() + 15000, value })
  return value
}
