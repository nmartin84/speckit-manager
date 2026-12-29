import fs from 'node:fs'
import path from 'node:path'
import ignore, { type Ignore } from 'ignore'
import { excludedSegment, maxBytes, RequestError, resolveRepositoryPath, verifyRoot } from './repository.ts'

const privateNames = new Set([
  '.aws', '.azure', '.ssh', '.gnupg', '.kube', '.docker', '.config', '.npmrc', '.yarnrc', '.yarnrc.yml',
  '.netrc', '_netrc', '.pypirc', '.git-credentials', '.gitconfig', '.gitcookies', '.pgpass', '.htpasswd', '.envrc',
  '.env', '.vault-token', '.authinfo', '.credentials', '.npm', 'spec-manager.local.json',
  'auth.json', 'kubeconfig', 'application_default_credentials.json', 'local.settings.json',
])
function excluded(name: string) {
  return excludedSegment(name) || privateNames.has(name.toLowerCase()) ||
    /^\.env[._-]/i.test(name) || /^id_(?:rsa|dsa|ecdsa|ed25519|ed448)(?:$|[._-])/i.test(name) ||
    /(?:^|[._-])(?:credentials?|secrets?|private[_-]?key|service[_-]?account|(?:access[_-]?)?tokens?)(?:$|[._-])/i.test(name) ||
    /\.(?:pem|key|p12|pfx|ppk|jks|keystore|kdbx|gpg|asc)$/i.test(name)
}

function unavailable() {
  return new RequestError(403, 'This file is no longer accessible in the project.')
}

// Check the opened handle against the validated file. Bound the read even if
// another process appends data between stat and read.
async function bytes(file: string, headerOnly = false) {
  const before = await fs.promises.lstat(file)
  if (!before.isFile() || before.nlink !== 1) throw unavailable()
  if (!headerOnly && before.size > maxBytes) throw new RequestError(413, 'This file exceeds the 2 MiB preview limit.')
  const handle = await fs.promises.open(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0))
  try {
    const stat = await handle.stat()
    if (!stat.isFile() || stat.dev !== before.dev || stat.ino !== before.ino ||
        stat.nlink !== 1 || path.relative(file, fs.realpathSync.native(file)) !== '') throw unavailable()
    const buffer = Buffer.alloc(headerOnly ? Math.min(stat.size, 256) : Math.min(stat.size, maxBytes) + 1)
    let length = 0
    while (length < buffer.length) {
      const { bytesRead } = await handle.read(buffer, length, buffer.length - length)
      if (!bytesRead) break
      length += bytesRead
    }
    if (length > maxBytes) throw new RequestError(413, 'This file exceeds the 2 MiB preview limit.')
    if (!headerOnly && length !== stat.size) throw new RequestError(409, 'The file changed while reading. Refresh to try again.')
    return buffer.subarray(0, length)
  } finally {
    await handle.close()
  }
}

const privateKey = /^(?:-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----|PuTTY-User-Key-File-\d+:)/im

type Rule = { base: string; matcher: Ignore }
async function rulesFor(directory: string, folder: string, inherited: Rule[]) {
  const rules = [...inherited]
  // Only read local ignore metadata. Never follow an external Git directory,
  // run repository commands or require a Git installation.
  async function add(...parts: string[]) {
    let target = directory
    for (const part of parts) {
      target = path.join(target, part)
      const stat = fs.lstatSync(target, { throwIfNoEntry: false })
      if (!stat || stat.isSymbolicLink()) return
      if (part === parts.at(-1) ? !stat.isFile() : !stat.isDirectory()) return
    }
    const source = (await bytes(target)).toString('utf8')
    rules.push({ base: folder ? folder + '/' : '', matcher: ignore({ ignorecase: process.platform === 'win32' }).add(source) })
  }
  if (!folder) await add('.git', 'info', 'exclude')
  await add('.gitignore')
  return rules
}

function ignored(rules: Rule[], relative: string) {
  for (let i = rules.length - 1; i >= 0; i--) {
    const { base, matcher } = rules[i]
    const match = matcher.test(relative.slice(base.length))
    if (match.ignored || match.unignored) return match.ignored
  }
  return false
}

// Direct reads walk only the requested ancestors, applying exactly the same
// filters and on-disk spelling as inventory (including on case-insensitive hosts).
async function children(root: string, folder: string, inherited: Rule[], dataDir: string) {
  verifyRoot(root)
  const directory = folder ? resolveRepositoryPath(root, folder) : root
  const rules = await rulesFor(directory, folder, inherited)
  const entries = await fs.promises.readdir(directory, { withFileTypes: true })
  const paths: string[] = []
  for (const entry of entries) {
    if (excluded(entry.name) || (!entry.isFile() && !entry.isDirectory())) continue
    if (path.relative(dataDir, path.join(directory, entry.name)) === '') continue
    const relative = (folder ? folder + '/' : '') + entry.name + (entry.isDirectory() ? '/' : '')
    if (!ignored(rules, relative)) paths.push(relative)
  }
  return { paths, rules }
}

export async function repositoryFiles(root: string, dataDir: string) {
  const result: string[] = []
  // Check only a short header to exclude renamed keys. Bound parallel file
  // handles and discard the bytes immediately, including for oversized files.
  async function includeFile(name: string) {
    try {
      const header = await bytes(path.join(root, name), true)
      if (!privateKey.test(header.toString('utf8').trimStart())) result.push(name)
    } catch (error) {
      if (!inaccessible(error)) throw error
    }
  }
  function inaccessible(error: unknown) {
    return error instanceof RequestError ||
      ['EACCES','EPERM','ENOENT','ENOTDIR','ELOOP','EBUSY'].includes((error as NodeJS.ErrnoException).code ?? '')
  }
  async function visit(folder: string, inherited: Rule[]) {
    const { paths, rules } = await children(root, folder, inherited, dataDir)
    const files = paths.filter(name => !name.endsWith('/'))
    for (let i = 0; i < files.length; i += 16) {
      await Promise.all(files.slice(i, i+16).map(includeFile))
    }
    for (const name of paths.filter(name => name.endsWith('/'))) {
      try {
        await visit(name.slice(0,-1), rules)
        result.push(name)
      } catch (error) {
        if (!inaccessible(error)) throw error
      }
    }
  }
  await visit('', [])
  verifyRoot(root)
  return result.sort()
}

export async function repositoryFile(root: string, name: string, dataDir: string) {
  const parts = name.split('/')
  if (parts.some(excluded)) throw unavailable()
  let folder = '', rules: Rule[] = []
  for (const [i, part] of parts.entries()) {
    const current = await children(root, folder, rules, dataDir)
    folder = folder ? folder + '/' + part : part
    if (!current.paths.includes(i === parts.length - 1 ? folder : folder + '/'))
      throw new RequestError(404, 'The file was removed or is no longer accessible.')
    rules = current.rules
  }
  const data = await bytes(resolveRepositoryPath(root, name))
  resolveRepositoryPath(root, name)
  if (data.includes(0)) throw new RequestError(415, 'Binary files cannot be previewed as text.')
  let content: string
  try { content = new TextDecoder('utf-8', { fatal: true }).decode(data) }
  catch { throw new RequestError(415, 'This file uses an unsupported encoding. Only UTF-8 text can be previewed.') }
  if (privateKey.test(content.trimStart())) throw unavailable()
  return { content }
}
