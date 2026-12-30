import fs from 'node:fs'
import path from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { isRepositoryHref } from '../shared/repository-link.ts'

export class RequestError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export const documentName = /\.(md|markdown|sdd)$/i
const ignored = new Set([
  '.git',
  'node_modules',
  'dist',
  'build',
  '.spec-manager',
  '.venv',
])
export const maxBytes = 2 * 1024 * 1024

export function directory(value: unknown) {
  if (typeof value !== 'string' || !path.isAbsolute(value))
    throw new RequestError(400, 'Enter an absolute directory path.')
  const root = fs.realpathSync.native(value)
  if (!fs.statSync(root).isDirectory())
    throw new RequestError(400, 'Choose a directory.')
  return root
}

export function verifyRoot(root: string) {
  if (path.relative(root, fs.realpathSync.native(root)) !== '') {
    throw new RequestError(
      403,
      'The registered directory now points elsewhere.',
    )
  }
}

export function excludedSegment(p: string) {
  return !p || p === '.' || p === '..' || ignored.has(p.toLowerCase()) ||
    (process.platform === 'win32' && /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(p)) ||
    /[\\:\x00-\x1f]/.test(p) || /[. ]$/.test(p)
}

export function resolveRepositoryPath(root: string, name: string, allowMissing = false, allowMissingParents = false) {
  verifyRoot(root)
  const parts = name.split('/')
  if (parts.some(excludedSegment)) {
    throw new RequestError(
      400,
      'Choose a file inside the registered repository.',
    )
  }
  return resolveParts(root, parts, allowMissing, allowMissingParents)
}

function resolveDocument(root: string, name: string, allowMissing = false, allowMissingParents = false) {
  if (!documentName.test(name)) throw new RequestError(400, 'Choose a repository-relative Markdown or .sdd file.')
  return resolveRepositoryPath(root, name, allowMissing, allowMissingParents)
}

export function resolveFileLink(root: string, href: unknown, source?: unknown) {
  if (typeof href !== 'string' || href.length > 8192 || !isRepositoryHref(href))
    throw new RequestError(400, 'Choose a local repository file link.')
  const fileUrl = /^file:/i.test(href)
  let name: string
  try {
    name = fileUrl ? fileURLToPath(href) : decodeURIComponent(href.split(/[?#]/, 1)[0])
  } catch { throw new RequestError(400, 'Invalid repository file link.') }
  name = name.replace(/(:\d+){1,2}$/, '')
  if (!name || /^[\\/]{2}/.test(name) || /[\x00-\x1f]/.test(name))
    throw new RequestError(400, 'Choose a local repository file link.')
  if (process.platform === 'win32') name = name.replace(/^\/(?=[a-z]:[\\/])/i, '')
  let base = root
  if (source !== undefined) {
    if (typeof source !== 'string') throw new RequestError(400, 'Invalid source document.')
    base = path.dirname(resolveDocument(root, source, true, true))
  }
  // A leading slash in Markdown can name a file from the repository root.
  // An absolute host path already inside the repository keeps its host meaning.
  const relative = path.relative(root, name)
  if (!fileUrl && name.startsWith('/') && (path.isAbsolute(relative) || relative === '..' || relative.startsWith('..' + path.sep))) {
    base = root
    name = name.slice(1)
  }
  // Return a repository name only. The same reader as a tree selection checks
  // eligibility, links, regular files, size and content before returning bytes.
  const local = path.relative(root, path.resolve(base, name))
  if (!local || path.isAbsolute(local) || local === '..' || local.startsWith('..' + path.sep))
    throw new RequestError(400, 'Choose a file inside the registered repository.')
  return local.split(path.sep).join('/')
}

export function checkNewDocument(root: string, name: string) {
  const target = resolveDocument(root, name, true, true)
  if (fs.existsSync(target)) throw new RequestError(409, 'The target document already exists.')
}

// Native agents can report absolute paths. Apply the same containment and link checks as the editor.
function reportedPath(root: string, reported: unknown) {
  if (typeof reported !== 'string' || !reported || reported.length > 4096 ||
      reported.split(/[\\/]/).includes('..')) return
  return path.relative(root, path.resolve(root, reported)).split(path.sep).join('/')
}

export function activityPath(root: string, reported: unknown) {
  const name = reportedPath(root, reported)
  if (!name || name.length > 512) return
  try {
    resolveRepositoryPath(root, name)
    return name
  } catch { return }
}

export function changedFilePath(root: string, reported: unknown, deleted: boolean) {
  const name = reportedPath(root, reported)
  if (!name) return
  try {
    if (!deleted && documentName.test(name)) readDocument(root, name)
    else {
      const resolved = resolveRepositoryPath(root, name, deleted, deleted)
      if (!deleted && !fs.statSync(resolved).isFile()) return
    }
    return name
  } catch { return }
}

function resolveParts(root: string, parts: string[], allowMissing: boolean, allowMissingParents = false) {
  let current = root
  for (const part of parts) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current, { throwIfNoEntry: false })
    if (!stat && allowMissingParents) return path.join(root, ...parts)
    if (!stat && allowMissing && current === path.join(root, ...parts)) break
    if (!stat) throw new RequestError(404, 'Document no longer exists.')
    if (
      stat.isSymbolicLink() ||
      path.relative(current, fs.realpathSync.native(current)) !== ''
    ) {
      throw new RequestError(403, 'Linked paths cannot be opened.')
    }
  }
  return current
}

// Only these CLI-owned metadata files are needed for discovery.
export function readSpecKitMetadata(root: string, name: 'integration.json' | 'feature.json' | 'presets/.registry' | 'workflows/workflow-registry.json' | `integrations/${'codex' | 'devin' | 'claude'}.manifest.json`) {
  verifyRoot(root)
  try {
    const file = resolveParts(root, ['.specify', ...name.split('/')], false)
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size > maxBytes)
      throw new Error()
    const value = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''))
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error()
    return value
  } catch (error) {
    if (error instanceof RequestError && error.status === 404) return null
    if (error instanceof RequestError) throw error
    throw new RequestError(422, 'Could not read .specify/' + name + '.')
  }
}

export async function listDocuments(root: string): Promise<string[]> {
  verifyRoot(root)
  const result: string[] = []
  async function walk(folder: string) {
    const entries = await fs.promises.readdir(path.join(root, folder), {
      withFileTypes: true,
    })
    for (const entry of entries) {
      const relative = folder ? folder + '/' + entry.name : entry.name
      if (entry.isSymbolicLink() || ignored.has(entry.name.toLowerCase()))
        continue
      if (entry.isDirectory()) await walk(relative)
      else if (entry.isFile() && documentName.test(entry.name))
        result.push(relative)
    }
  }
  await walk('')
  return result.sort()
}

export function snapshot(bytes: Buffer) {
  return {
    content: bytes.toString('utf8'),
    revision: createHash('sha256').update(bytes).digest('hex'),
  }
}

export function readDocument(root: string, name: string) {
  const file = resolveDocument(root, name)
  const st = fs.statSync(file)
  if (!st.isFile() || st.size > maxBytes)
    throw new RequestError(413, 'Open a text document of 2 MiB or less.')
  const bytes = fs.readFileSync(file)
  if (!Buffer.from(bytes.toString('utf8')).equals(bytes))
    throw new RequestError(415, 'This editor supports UTF-8 documents.')
  return snapshot(bytes)
}

// Keep the revision check and replacement synchronous inside the project's
// write transaction. The temporary file must be on the destination volume.
export function replaceExistingFile(file: string, bytes: Buffer, validate: () => void) {
  const temp = path.join(path.dirname(file), '.spec-manager-' + randomUUID() + '.tmp')
  const mode = fs.statSync(file).mode & 0o777
  const fd = fs.openSync(temp, 'wx', 0o600)
  try {
    try {
      fs.writeFileSync(fd, bytes)
      if (process.platform !== 'win32') fs.fchmodSync(fd, mode)
    } finally { fs.closeSync(fd) }
    validate()
    fs.renameSync(temp, file)
  } finally {
    fs.rmSync(temp, { force: true })
  }
}

export function saveDocument(
  root: string,
  name: string,
  content: unknown,
  revision: unknown,
) {
  if (typeof content !== 'string' || Buffer.byteLength(content) > maxBytes)
    throw new RequestError(400, 'Invalid document text or size.')
  const file = resolveDocument(root, name, revision === null)
  const bytes = Buffer.from(content)
  if (revision === null) {
    fs.writeFileSync(file, bytes, { flag: 'wx' })
  } else {
    replaceExistingFile(file, bytes, () => {
      if (readDocument(root, name).revision !== revision)
        throw new RequestError(409, 'This file has changed on disk.')
    })
  }
  return snapshot(bytes)
}
