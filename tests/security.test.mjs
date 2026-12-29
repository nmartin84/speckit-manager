import test from 'node:test'
import assert from 'node:assert/strict'
import { ESLint } from 'eslint'
import { dependencyResult, sourceResult, decide } from '../scripts/security-results.mjs'
import { policy } from '../scripts/security-policy.mjs'
import config from '../scripts/security-eslint.mjs'

const revision = { commit: 'a'.repeat(40), dirty: false }
const files = new Map(['src/app.tsx', 'server/api.ts', 'shared/utils.js'].map(file => ['/checkout/' + file, file]))
const packages = { '': {}, 'node_modules/parent': { version: '2.0.0', dev: true },
  'node_modules/parent/node_modules/example': { version: '1.0.0', dev: true } }
const secret = 'credential-MUST-NOT-APPEAR'

function audit(severity, fixAvailable = true) {
  const vulnerabilities = {}
  const counts = { info: 0, low: 0, moderate: 0, high: 0, critical: 0, total: 0 }
  if (severity) {
    counts[severity] = counts.total = 1
    vulnerabilities.example = {
      name: 'example', severity, nodes: ['node_modules/parent/node_modules/example'], fixAvailable,
      via: [{ source: 1234, severity, title: secret, url: 'https://github.com/advisories/GHSA-abcd-1234-abcd' }],
    }
  }
  return { packages, consistent: true, status: severity ? 1 : 0, data: { auditReportVersion: 2, vulnerabilities,
    metadata: { vulnerabilities: counts, dependencies: { total: 2 } } } }
}

function source(ruleId) {
  const data = [...files.keys()].map(filePath => ({
    filePath, messages: [], errorCount: 0, warningCount: 0, suppressedMessages: [], fatalErrorCount: 0, source: secret,
  }))
  if (ruleId) {
    data[1].messages.push({ ruleId, line: 42, severity: 2, message: secret })
    data[1].errorCount++
  }
  return { files, data, status: ruleId ? 1 : 0 }
}

function check(a = audit(), s = source(), rev = revision, required) {
  return decide(dependencyResult(a), sourceResult(s), rev, required)
}

test('clean and lower severities pass, including npm exit 1 for advisory-only results', () => {
  assert.equal(check().exit, 0)
  for (const level of ['info', 'low', 'moderate']) {
    const result = check(audit(level))
    assert.equal(result.exit, 0)
    assert.equal(result.counts[level], 1)
  }
})

test('High transitive dev package, Critical code, mixed and no-fix findings block', () => {
  for (const severity of ['high', 'critical']) assert.equal(check(audit(severity)).exit, 1)
  assert.equal(check(audit(), source('no-eval')).exit, 1)
  assert.equal(check(audit(), source('no-unsanitized/property')).exit, 1)
  const result = check(audit('high', false), source('no-eval'))
  assert.equal(result.result, 'blocked')
  assert.equal(result.counts.high, 1)
  assert.equal(result.counts.critical, 1)
  const [item] = result.dependencies.findings
  assert.equal(item.version, '1.0.0')
  assert.match(item.remediation, /No fix/)
  assert.equal(item.advisories[0].id, 'GHSA-abcd-1234-abcd')
  assert.equal(result.source.findings[0].file, 'server/api.ts')
  assert.equal(result.source.findings[0].line, 42)
  assert.doesNotMatch(JSON.stringify(result), /MUST-NOT-APPEAR|checkout/)
})

test('report retains only advisory identifiers, package versions and validated upgrade targets', () => {
  const a = audit('high', { name: 'parent', version: '2.1.0', note: secret })
  const item = a.data.vulnerabilities.example
  item.via[0].url = 'https://user:' + secret + '@registry.example/'
  a.data.vulnerabilities.parent = { name: 'parent', severity: 'high', nodes: ['node_modules/parent'],
    via: ['example'], fixAvailable: true }
  a.data.metadata.vulnerabilities.high = a.data.metadata.vulnerabilities.total = 2
  const result = check(a)
  assert.equal(result.exit, 1)
  assert.equal(result.dependencies.findings[1].advisories[0].id, 'npm-1234')
  assert.match(result.dependencies.findings[0].remediation, /parent@2.1.0/)
  assert.ok(!JSON.stringify(result).includes(secret))
})

test('missing, unavailable, inconsistent and malformed dependency checks preserve known code findings', () => {
  for (const change of [
    a => { a.data = null }, a => { a.status = null }, a => { a.status = 1 },
    a => { a.consistent = false }, a => { a.data = { error: secret } },
    a => { a.data.vulnerabilities = [] }, a => { a.data.metadata.dependencies.total = 1 },
    a => { a.data.metadata.vulnerabilities.high = 1 }, a => { a.data.vulnerabilities.bad = null },
  ]) {
    const a = audit()
    change(a)
    const result = check(a, source('no-eval'))
    assert.equal(result.exit, 2)
    assert.deepEqual(result.failures, ['dependency audit'])
    assert.equal(result.counts.critical, 1)
  }
  assert.equal(check(audit('unknown')).exit, 2)
  const a = audit('high')
  a.data.vulnerabilities.example.via[0].severity = 'unknown'
  assert.equal(check(a).exit, 2)
  assert.equal(check(a).counts.high, 1)
  a.status = 0
  assert.equal(check(a).exit, 2)
})

test('skipped, missing, suppressed, malformed, failed and unclassified analysis cannot pass', () => {
  for (const change of [
    s => { s.data = null }, s => { s.status = null }, s => { s.status = 2 },
    s => { s.data.pop() }, s => { s.data[2] = s.data[0] }, s => { s.data[2].messages = null },
    s => { s.data[0].fatalErrorCount = 1 }, s => { s.data[0].suppressedMessages.push({}) },
    s => { s.data[0].messages.push({ ruleId: secret, line: 1, severity: 2 }) },
    s => { s.data[0].messages.push({ ruleId: 'no-eval', line: 1, severity: 9 }) },
  ]) {
    const s = source('no-eval')
    change(s)
    const result = check(audit('high'), s)
    assert.equal(result.exit, 2)
    assert.deepEqual(result.failures, ['source analysis'])
    assert.equal(result.counts.high, 1)
    if (s.data) assert.ok(result.counts.critical > 0)
    assert.ok(!JSON.stringify(result).includes(secret))
  }
  assert.equal(check(audit(), { ...source('no-eval'), status: 0 }).exit, 2)
  assert.equal(check(audit(), { ...source(), data: [], files: new Map() }).exit, 2)
})

test('required commit must be known, clean and identical to the scanned revision', () => {
  assert.equal(check(undefined, undefined, revision, revision.commit).exit, 0)
  assert.equal(check(undefined, undefined, revision, 'b'.repeat(40)).exit, 2)
  assert.equal(check(undefined, undefined, { ...revision, dirty: true }, revision.commit).exit, 2)
  assert.equal(check(undefined, undefined, null).exit, 2)
})

test('real configured analyzer covers JS, TS and TSX without inline suppression', async () => {
  const eslint = new ESLint({ overrideConfigFile: true, overrideConfig: config, allowInlineConfig: false })
  for (const filePath of files.values()) {
    const [report] = await eslint.lintText('/* eslint-disable */\neval(input)', { filePath })
    assert.ok(report.messages.some(message => message.ruleId === 'no-eval' && message.severity === 2))
  }
  for (const id of Object.keys(config[0].plugins.security.configs.recommended.rules)) assert.ok(policy.has(id))
})
