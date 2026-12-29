import { policy } from './security-policy.mjs'

const levels = ['info', 'low', 'moderate', 'high', 'critical']
const counts = () => Object.fromEntries(levels.map(level => [level, 0]))
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value)
const validName = name => typeof name === 'string' && /^(?:@[\w.-]+\/)?[\w.-]+$/.test(name)
export const validVersion = value => typeof value === 'string' && /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/.test(value)

function advisoryId(entry) {
  const ghsa = typeof entry?.url === 'string' && /^https:\/\/github\.com\/advisories\/(GHSA-[\da-z]{4}-[\da-z]{4}-[\da-z]{4})$/i.exec(entry.url)
  if (ghsa) return ghsa[1]
  if (Number.isSafeInteger(entry?.source) && entry.source > 0) return 'npm-' + entry.source
}

function remediation(fix) {
  if (fix === false) return 'No fix available. Remove, replace or wait for a patch.'
  if (fix === true) return 'Update the dependency or its parent and refresh the lockfile.'
  if (validName(fix?.name) && validVersion(fix.version)) return 'Review upgrade to ' + fix.name + '@' + fix.version + '.'
}

// npm groups advisories by affected package. Follow transitive "via" references
// back to the originating advisory, without copying arbitrary text or URLs.
function advisories(name, vulnerabilities, seen = new Set()) {
  if (seen.has(name)) return []
  seen.add(name)
  const via = vulnerabilities[name]?.via
  if (!Array.isArray(via) || !via.length) return [null]
  return via.flatMap(entry => {
    if (typeof entry === 'string') return advisories(entry, vulnerabilities, seen)
    const id = advisoryId(entry)
    return id && levels.includes(entry?.severity) ? [{ id, severity: entry.severity }] : [null]
  })
}

export function dependencyResult({ data, status, packages, consistent }) {
  const vulnerabilities = record(data?.vulnerabilities) ? data.vulnerabilities : {}
  const expected = data?.metadata?.vulnerabilities
  const total = Object.keys(vulnerabilities).length
  const packageCount = Object.keys(packages).filter(Boolean).length
  let complete = consistent === true && data?.auditReportVersion === 2 && !data.error &&
    record(data.vulnerabilities) && status === (total ? 1 : 0) &&
    packageCount > 0 && data.metadata?.dependencies?.total === packageCount &&
    expected?.total === total && Object.keys(expected).length === levels.length + 1
  const found = counts()
  const findings = []
  for (const [name, item] of Object.entries(vulnerabilities)) {
    const via = advisories(name, vulnerabilities)
    const ids = via.filter(Boolean)
    const fix = remediation(item?.fixAvailable)
    if (via.includes(null) || !ids.length || !fix || item?.name !== name) complete = false
    if (!validName(name) || !levels.includes(item?.severity) || !Array.isArray(item.nodes) || !item.nodes.length) {
      complete = false
      continue
    }
    found[item.severity]++
    if (Array.isArray(item.via) && item.via.some(entry =>
      record(entry) && levels.indexOf(entry.severity) > levels.indexOf(item.severity))) complete = false
    const versions = new Set()
    for (const node of item.nodes) {
      const version = typeof node === 'string' && packages[node]?.version
      if (!validVersion(version) || !('/' + node).endsWith('/node_modules/' + name)) {
        complete = false
        continue
      }
      versions.add(version)
    }
    for (const version of versions) {
      findings.push({ package: name, version, severity: item.severity, advisories: ids, remediation: fix })
    }
  }
  if (!levels.every(level => found[level] === expected?.[level])) complete = false
  return { complete, packageCount, findings }
}

export function sourceResult({ data, status, files }) {
  const remaining = new Map(files)
  const findings = []
  let complete = Array.isArray(data) && ['src/', 'server/', 'shared/'].every(dir =>
    [...remaining.values()].some(file => file.startsWith(dir)))
  let errors = 0
  for (const result of Array.isArray(data) ? data : []) {
    const file = remaining.get(result?.filePath)
    if (!file || !Array.isArray(result.messages)) {
      complete = false
      continue
    }
    remaining.delete(result.filePath)
    let fileErrors = 0
    for (const message of result.messages) {
      const rule = policy.get(message?.ruleId)
      if (!rule || !Number.isSafeInteger(message.line) || message.line < 1 || message.fatal) {
        complete = false
        continue
      }
      const [severity, remediation] = rule
      const blocking = severity === 'critical' || severity === 'high'
      if (message.severity !== (blocking ? 2 : 1)) complete = false
      if (blocking) fileErrors++
      findings.push({ rule: message.ruleId, file, line: message.line, severity, remediation })
    }
    if (result.fatalErrorCount !== 0 || result.errorCount !== fileErrors ||
        result.warningCount !== result.messages.length - fileErrors ||
        !Array.isArray(result.suppressedMessages) || result.suppressedMessages.length) complete = false
    errors += fileErrors
  }
  if (remaining.size || status !== (errors ? 1 : 0)) complete = false
  return { complete, fileCount: files.size - remaining.size, expectedFiles: files.size, findings }
}

export function decide(dependencies, source, revision, required) {
  const totals = counts()
  for (const finding of [...dependencies.findings, ...source.findings]) totals[finding.severity]++
  const failures = []
  if (!dependencies.complete) failures.push('dependency audit')
  if (!source.complete) failures.push('source analysis')
  if (!revision || (required !== undefined && (revision.dirty || revision.commit !== required))) failures.push('revision')
  const exit = failures.length ? 2 : totals.high || totals.critical ? 1 : 0
  return { result: ['passed', 'blocked', 'incomplete'][exit], exit, failures, counts: totals, revision, dependencies, source }
}
