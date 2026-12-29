import { spawnSync } from 'node:child_process'
import { lstatSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { isDeepStrictEqual } from 'node:util'
import path from 'node:path'
import { decide, dependencyResult, sourceResult, validVersion } from './security-results.mjs'

const root = path.resolve(import.meta.dirname, '..')
const output = 'specs/022-security-scanning/security-report.json'
const startedAt = new Date().toISOString()
const include = ['--include=prod', '--include=dev', '--include=optional', '--include=peer']
const npm = (...args) => run(process.execPath, [process.env.npm_execpath, ...args])

function run(command, args) {
  const { status, stdout, error } = spawnSync(command, args, {
    cwd: root, encoding: 'utf8', windowsHide: true, timeout: 120_000, maxBuffer: 64 * 1024 * 1024,
  })
  // Never forward stderr, unparsed stdout or exception messages into logs.
  return { status: error ? null : status, stdout: stdout?.trim() }
}

function parse(json) {
  try { return JSON.parse(json) } catch { return null }
}

function read(file) {
  try { return parse(readFileSync(path.join(root, file), 'utf8')) } catch { return null }
}

function revision() {
  const head = run('git', ['rev-parse', '--verify', 'HEAD'])
  const changes = run('git', ['status', '--porcelain', '--untracked-files=all'])
  if (head.status !== 0 || changes.status !== 0 ||
      !/^[a-f0-9]{40}$/.test(head.stdout)) return null
  return { commit: head.stdout, dirty: !!changes.stdout }
}

function audit(manifest, packages) {
  const lock = packages['']
  const match = manifest && lock && ['name', 'version', 'dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
    .every(key => isDeepStrictEqual(manifest[key], lock[key]))
  const check = npm('ci', '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund', ...include)
  // npm can return an empty, successful audit in offline mode without consulting advisories.
  const scan = npm('audit', '--package-lock-only', '--audit=true', '--offline=false', '--prefer-online',
    '--fetch-retries=1', '--audit-level=info', '--json', ...include)
  const consistent = !!match && check.status === 0
  return { ...dependencyResult({ data: parse(scan.stdout), status: scan.status, packages, consistent }), consistent }
}

function sources() {
  const files = new Map()
  let readable = true
  for (const directory of ['src', 'server', 'shared']) {
    try {
      const base = path.join(root, directory)
      if (!lstatSync(base).isDirectory()) throw new Error()
      for (const entry of readdirSync(base, { recursive: true, withFileTypes: true })) {
        if (entry.isSymbolicLink()) readable = false
        if (!entry.isFile() || !/\.[cm]?[jt]sx?$/i.test(entry.name)) continue
        const file = path.join(entry.parentPath, entry.name)
        files.set(file, path.relative(root, file).split(path.sep).join('/'))
      }
    } catch { readable = false }
  }
  const scan = files.size ? run(process.execPath, ['node_modules/eslint/bin/eslint.js', '--config', 'scripts/security-eslint.mjs',
    '--no-ignore', '--no-inline-config', '--format', 'json', ...files.values()]) : {}
  const result = sourceResult({ data: parse(scan.stdout), status: scan.status, files })
  if (!readable) result.complete = false
  return result
}

function scan() {
  const before = revision()
  const manifest = read('package.json')
  const packages = read('package-lock.json')?.packages ?? {}
  const npmVersion = npm('--version')
  const tools = { node: process.versions.node, npm: validVersion(npmVersion.stdout) ? npmVersion.stdout : null }
  const dependencies = audit(manifest, packages)
  if (npmVersion.status !== 0 || !tools.npm) dependencies.complete = false
  const source = sources()
  for (const name of ['eslint', '@typescript-eslint/parser', 'eslint-plugin-security', 'eslint-plugin-no-unsanitized', 'typescript']) {
    const folder = 'node_modules/' + name
    const version = read(folder + '/package.json')?.version
    tools[name] = validVersion(version) ? version : null
    if (!tools[name] || version !== manifest?.devDependencies?.[name] || version !== packages[folder]?.version) source.complete = false
  }
  const after = revision()
  const args = process.argv.slice(2)
  const required = args.length === 0 ? undefined : args.length === 2 && args[0] === '--require-commit' ? args[1] : ''
  const decision = decide(dependencies, source, isDeepStrictEqual(before, after) ? after : null, required)
  return { startedAt, finishedAt: new Date().toISOString(), tools, ...decision }
}

try {
  const report = scan()
  const target = path.join(root, output)
  const temp = target + '.' + process.pid
  writeFileSync(temp, JSON.stringify(report, null, 2) + '\n', { flag: 'wx' })
  renameSync(temp, target)
  const { result, revision, failures, counts, dependencies, source } = report
  console.log('Security', result, revision?.commit ?? 'unknown', revision?.dirty ? '(dirty)' : '', report.startedAt)
  console.log('Packages', dependencies.packageCount, 'Source files', source.fileCount + '/' + source.expectedFiles, counts)
  if (!dependencies.consistent) console.log('Lockfile validation failed.')
  if (failures.length) console.log('Incomplete checks:', failures.join(', '))
  for (const item of [...dependencies.findings, ...source.findings]) {
    if (item.severity !== 'high' && item.severity !== 'critical') continue
    const location = item.package ? item.package + '@' + item.version : item.file + ':' + item.line
    console.log(item.severity, location, item.rule ?? item.advisories.map(a => a.id).join(', '), item.remediation)
  }
  console.log('Report', output)
  process.exitCode = report.exit
} catch {
  console.error('Security incomplete. Runner or report write failed.')
  process.exitCode = 2
}
