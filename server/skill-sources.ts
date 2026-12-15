import fs from 'node:fs'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { directory, verifyRoot, RequestError } from './repository.ts'
import { invalid, packageLimits, PackageTree, readRegularFile, readTree, readZip } from './skill-packages.ts'
import type { SkillSource } from '../shared/skills.ts'

async function fetchBounded(url: URL, limit: number, signal?:AbortSignal) {
  const deadline = AbortSignal.timeout(30000)
  const response = await fetch(url, { signal:signal ? AbortSignal.any([deadline,signal]) : deadline, redirect:'error' })
  if (!response.ok || !response.body) invalid('Git source returned HTTP ' + response.status + '.')
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of response.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length
    if (size > limit) invalid('Git download exceeds package limits.')
    chunks.push(Buffer.from(chunk))
  }
  return Buffer.concat(chunks)
}

async function gitTree(locator: string, ref: string, executable: string | null, signal?:AbortSignal) {
  if (!/^[a-zA-Z0-9][a-zA-Z0-9_./-]{0,199}$/.test(ref) || ref.includes('..')) invalid('Invalid Git ref.')
  if (!path.isAbsolute(locator)) {
    const repo = locator.match(/^https:\/\/github\.com\/([\w.-]+\/[\w.-]+?)(?:\.git)?\/?$/i)?.[1]
    if (!repo || repo.split('/').some(p => p === '.' || p === '..')) invalid('Choose a local Git directory or a public GitHub HTTPS repository.')
    const response = await fetchBounded(new URL('https://api.github.com/repos/' + repo + '/commits/' + encodeURIComponent(ref)), 2 * 1024 * 1024,signal)
    const commit = JSON.parse(response.toString()).sha
    if (!/^[0-9a-f]{40}$/.test(commit)) invalid('Unable to resolve the Git commit.')
    const tree = await readZip(await fetchBounded(new URL('https://codeload.github.com/' + repo + '/zip/' + commit),packageLimits.archive,signal))
    const first = [...tree.directories].find(d => !d.includes('/'))
    if (!first) invalid('No package in Git export.')
    return { commit, tree: tree.subtree(first) }
  }
  if (!executable) throw new RequestError(409, 'Configure Git in System health.')
  const cwd = directory(locator)
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.toUpperCase().startsWith('GIT_')))
  const run = async (args: string[], maxBuffer: number) => {
    try {
      return (await promisify(execFile)(executable, ['--no-replace-objects', '--no-lazy-fetch', '-c', 'core.hooksPath=/dev/null', ...args], {
        cwd, signal, windowsHide: true, timeout: 5000, maxBuffer, encoding: 'buffer', env: { ...env, GIT_OPTIONAL_LOCKS: '0', GIT_TERMINAL_PROMPT: '0' },
      })).stdout
    } catch { invalid('Git could not read the selected ref within package limits.') }
  }
  const commit = (await run(['rev-parse', '--verify', '--end-of-options', ref + '^{commit}'], 128)).toString().trim()
  if (!/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(commit)) invalid('Invalid Git commit.')
  const listing = (await run(['ls-tree', '-rlz', commit], 512 * 1024)).toString('utf8').split('\0').filter(Boolean)
  if (listing.length > packageLimits.entries) invalid('Too many Git entries.')
  const tree = new PackageTree()
  for (const line of listing) {
    const match = line.match(/^(100644|100755) blob ([a-f0-9]+) +(\d+)\t([^\0]+)$/)
    if (!match || Number(match[3]) > packageLimits.file) invalid('Unsupported or oversized Git entry.')
    tree.add(match[4], await run(['cat-file', 'blob', match[2]], packageLimits.file), match[1] === '100755')
  }
  return { tree, commit }
}

export async function acquireSource(source: SkillSource, git: string | null, signal?:AbortSignal) {
  signal?.throwIfAborted()
  if (!source || typeof source.locator !== 'string' || source.locator.length > 4096) invalid('Choose a package source.')
  let tree: PackageTree
  let commit: string | undefined
  if (source.kind === 'git') {
    const result = await gitTree(source.locator,source.ref || 'HEAD',git,signal)
    tree = result.tree
    commit = result.commit
  } else {
    if (!path.isAbsolute(source.locator)) invalid('Choose an absolute source path.')
    verifyRoot(path.resolve(source.locator))
    if (source.kind === 'directory') tree = readTree(directory(source.locator), true)
    else if (source.kind === 'zip') {
      const stat = fs.lstatSync(source.locator)
      if (!stat.isFile() || stat.size > packageLimits.archive) invalid('Choose a ZIP of up to 16 MiB.')
      tree = await readZip(readRegularFile(path.dirname(source.locator),path.basename(source.locator),stat,packageLimits.archive))
    } else invalid('Unknown package source.')
  }
  const choices = [...tree.files.keys()].filter(p => p === 'SKILL.md' || p.endsWith('/SKILL.md')).map(p => p.slice(0, -8).replace(/\/$/, '')).sort()
  if (!choices.length) invalid('The source contains no SKILL.md.')
  const selected = source.subdirectory ?? (choices.length === 1 ? choices[0] : undefined)
  if (selected === undefined) return { choices }
  if (!choices.includes(selected)) invalid('Choose one of the available package directories.')
  const provenance: SkillSource = { kind: source.kind, locator: source.locator, subdirectory: selected,
    ...(commit ? { commit, ref: source.ref || 'HEAD' } : {}) }
  return { choices, tree: tree.subtree(selected), source: provenance }
}
