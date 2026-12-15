import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { crc32 } from 'node:zlib'
import { fromBufferPromise } from 'yauzl'
import { parseDocument } from 'yaml'
import { RequestError, verifyRoot } from './repository.ts'
import type { SkillFile } from '../shared/skills.ts'

const MiB = 1024 * 1024
export const packageLimits = { entries: 512, file: 4 * MiB, total: 12 * MiB, archive: 16 * MiB }
export const digest = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex')
export function invalid(message: string): never { throw new RequestError(422, message) }
export function safeName(name: string) {
  if (typeof name !== 'string' || !name || name.length > 512 || name.split('/').some(p =>
    !p || p.length > 160 || p === '.' || p === '..' || /[\\:*?"<>|\x00-\x1f]/.test(p) ||
    /[. ]$/.test(p) || /^\.git$/i.test(p) || /^(con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³])(\.|$)/i.test(p)))
    invalid('Invalid package path: ' + name)
  return name
}
export function inNativeSkillDirectory(absolute: string) {
  return /(?:^|[\\/])(?:\.(?:agents|claude|codex|devin|windsurf|github|kiro)|devin)[\\/]skills(?:[\\/]|$)/i.test(absolute)
}
export function within(parent: string, target: string) {
  const relative = path.relative(parent,target)
  return !relative || relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)
}
export function checkedPath(root: string, relative: string, missing = false) {
  verifyRoot(root)
  let current = root
  for (const part of safeName(relative).split('/')) {
    current = path.join(current, part)
    const stat = fs.lstatSync(current, { throwIfNoEntry: false })
    if (!stat && missing) break
    if (!stat || stat.isSymbolicLink() || path.relative(current, fs.realpathSync.native(current)))
      invalid('Missing or linked package path: ' + relative)
  }
  return path.join(root, relative)
}
export function invocationRestriction(agent: string, fields: Record<string,unknown>) {
  if (agent === 'Claude Code' && fields['user-invocable'] === false ||
      agent === 'Devin CLI' && Array.isArray(fields.triggers) && !fields.triggers.includes('user')) return 'Model-only skill.'
  const overrides = agent === 'Devin CLI' ? ['model','agent','subagent','allowed-tools','permissions'] :
    agent === 'Claude Code' ? ['model','agent','context','allowed-tools','hooks','effort'] : []
  const override = overrides.find(key => fields[key] !== undefined && fields[key] !== false)
  return override ? 'Native execution override requires review: ' + override : undefined
}
export class PackageTree {
  files = new Map<string, { bytes: Buffer; executable: boolean }>()
  directories = new Set<string>()
  private names = new Map<string, string>()
  private size = 0

  add(name: string, bytes?: Buffer, executable = false) {
    safeName(name)
    const parts = name.split('/')
    for (let i = 1; i <= parts.length; i++) {
      const part = parts.slice(0, i).join('/')
      const key = part.normalize('NFC').toLowerCase()
      if (this.names.has(key) && this.names.get(key) !== part || this.files.has(part))
        invalid('Conflicting package path: ' + part)
      this.names.set(key, part)
      if (this.names.size > packageLimits.entries) invalid('Too many package entries.')
      if (i < parts.length || !bytes) this.directories.add(part)
    }
    if (bytes) {
      if (this.directories.has(name)) invalid('A directory and file share a path: ' + name)
      this.size += bytes.length
      if (bytes.length > packageLimits.file || this.size > packageLimits.total) invalid('Package exceeds the size limit.')
      this.files.set(name, { bytes, executable })
    }
  }
  manifest(): SkillFile[] {
    return [...this.files.keys()].sort().map(path => {
      const { bytes, executable } = this.files.get(path)!
      return { path, size: bytes.length, digest: digest(bytes), executable }
    })
  }
  fingerprint() { return digest(JSON.stringify([this.manifest(), [...this.directories].sort()])) }
  subtree(directory: string) {
    const result = new PackageTree()
    const prefix = directory ? safeName(directory) + '/' : ''
    for (const dir of this.directories) if (dir.startsWith(prefix) && dir !== directory) result.add(dir.slice(prefix.length))
    for (const [file, entry] of this.files) if (file.startsWith(prefix)) result.add(file.slice(prefix.length), entry.bytes, entry.executable)
    return result
  }
  metadata(directoryName?: string) {
    const bytes = this.files.get('SKILL.md')?.bytes
    if (!bytes || bytes.length > 256 * 1024) invalid('Expected a SKILL.md of up to 256 KiB.')
    const raw = bytes.toString('utf8')
    if (!Buffer.from(raw).equals(bytes)) invalid('SKILL.md requires UTF-8.')
    const header = raw.replace(/^\uFEFF/, '').match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/)
    if (!header && (!directoryName || /^---/.test(raw))) invalid('SKILL.md requires valid YAML frontmatter for Codex.')
    const doc = parseDocument(header?.[1] || '{}', { schema: 'core' })
    if (doc.errors.length || doc.warnings.length) invalid('Invalid SKILL.md frontmatter.')
    let fields
    try { fields = doc.toJS({ maxAliasCount: 0 }) } catch { invalid('Unsupported YAML alias in SKILL.md.') }
    if (directoryName && fields && typeof fields === 'object' && !Array.isArray(fields)) {
      fields.name ??= directoryName
      fields.description ??= raw.slice(header?.[0].length ?? 0).trim().split('\n')[0].slice(0,1024) || directoryName
    }
    if (!fields || typeof fields.name !== 'string' || !/^[a-z0-9][a-z0-9-]{0,63}$/.test(fields.name))
      invalid('Use a portable skill name of 1–64 lowercase letters, digits or hyphens.')
    safeName(fields.name)
    if (typeof fields.description !== 'string' || !fields.description.trim() || fields.description.length > 1024)
      invalid('Provide a skill description of up to 1,024 characters.')
    return fields as Record<string, unknown> & { name: string; description: string }
  }
  write(root: string) {
    for (const dir of this.directories) fs.mkdirSync(checkedPath(root, dir, true), { recursive: true, mode: 0o700 })
    for (const [name, entry] of this.files) fs.writeFileSync(checkedPath(root, name, true), entry.bytes,
      { flag: 'wx', mode: entry.executable ? 0o700 : 0o600 })
  }
}

export function readRegularFile(root: string, name: string, before: fs.Stats, limit = packageLimits.file) {
  const file = checkedPath(root,name)
  const fd = fs.openSync(file,fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0))
  try {
    const stat = fs.fstatSync(fd)
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > limit || stat.dev !== before.dev || stat.ino !== before.ino)
      invalid('Package file changed during inspection: ' + name)
    checkedPath(root,name)
    const bytes = Buffer.alloc(stat.size)
    let offset = 0
    while (offset < bytes.length) {
      const count = fs.readSync(fd,bytes,offset,bytes.length - offset,offset)
      if (!count) invalid('Package file shortened during inspection: ' + name)
      offset += count
    }
    const after = fs.fstatSync(fd)
    if (after.size !== stat.size || stat.mtimeMs !== after.mtimeMs) invalid('Package file changed during inspection: ' + name)
    return bytes
  } finally { fs.closeSync(fd) }
}

export function readTree(root: string, skipGit = false) {
  verifyRoot(root)
  const tree = new PackageTree()
  function walk(dir: string) {
    const handle = fs.opendirSync(dir ? checkedPath(root, dir) : root)
    try {
      for (let entry; (entry = handle.readSync());) {
        if (skipGit && entry.name === '.git') continue
        const name = dir ? dir + '/' + entry.name : entry.name
        const file = checkedPath(root, name)
        const stat = fs.lstatSync(file)
        if (stat.isDirectory()) { tree.add(name); walk(name) }
        else if (stat.isFile() && stat.size <= packageLimits.file && stat.nlink === 1)
          tree.add(name,readRegularFile(root,name,stat),process.platform !== 'win32' && !!(stat.mode & 0o111))
        else invalid('Unsupported, linked or oversized package file: ' + name)
      }
    } finally { handle.closeSync() }
  }
  walk('')
  return tree
}

export async function readZip(bytes: Buffer) {
  if (bytes.length > packageLimits.archive) invalid('ZIP exceeds 16 MiB.')
  const tree = new PackageTree()
  const seen = new Set<string>()
  const zip = await fromBufferPromise(bytes, { strictFileNames: true }).catch(() => invalid('Invalid ZIP archive.'))
  let size = 0
  try {
    if (zip.entryCount > packageLimits.entries) invalid('Too many ZIP entries.')
    for await (const entry of zip.eachEntry()) {
      const dir = entry.fileName.endsWith('/')
      const name = safeName(dir ? entry.fileName.slice(0, -1) : entry.fileName)
      const mode = entry.externalFileAttributes >>> 16
      const type = mode & 0o170000
      if (seen.has(name) || entry.isEncrypted() || type && type !== (dir ? 0o040000 : 0o100000) ||
          (entry.externalFileAttributes & 0x400) || dir && entry.uncompressedSize)
        invalid('Conflicting or unsupported ZIP entry: ' + name)
      const local = await zip.readLocalFileHeaderPromise(entry)
      if (!local.fileName.equals(entry.fileNameRaw) || local.compressionMethod !== entry.compressionMethod ||
          local.generalPurposeBitFlag !== entry.generalPurposeBitFlag) invalid('Inconsistent ZIP headers: ' + name)
      seen.add(name)
      size += entry.uncompressedSize
      if (entry.uncompressedSize > packageLimits.file || size > packageLimits.total) invalid('ZIP expansion exceeds package limits.')
      if (dir) { tree.add(name); continue }
      const stream = await zip.openReadStreamPromise(entry)
      const chunks: Buffer[] = []
      let count = 0
      for await (const chunk of stream) {
        count += chunk.length
        if (count > entry.uncompressedSize) invalid('Unexpected ZIP expansion.')
        chunks.push(chunk)
      }
      const data = Buffer.concat(chunks)
      if (count !== entry.uncompressedSize || crc32(data) !== entry.crc32) invalid('ZIP checksum mismatch: ' + name)
      tree.add(name, data, !!(mode & 0o111))
    }
    return tree
  } catch (error) {
    if (error instanceof RequestError) throw error
    invalid('Invalid or unsupported ZIP archive.')
  } finally { zip.close() }
}
