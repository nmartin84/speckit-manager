import test from 'node:test'
import assert from 'node:assert/strict'
import path from 'node:path'
import { assessTools } from '../shared/environment.ts'
import { validateToolPaths, findTool } from '../server/environment.ts'

test('required tools follow the framework, platform and selected agent', () => {
  const ids = ['node', 'npm', 'git', 'uv', 'python', 'powershell', 'specify', 'specdd', 'codex', 'claude', 'devin']
  const tools = ids.map(id => ({
    id, label: id, path: null, version: null, auth: null,
  }))
  Object.assign(tools[0], { path: '/bin/node', version: '21.12.0' })
  const assess = (platform, agent, framework) => assessTools({ platform, paths: {}, tools }, agent, framework)
  const required = report => report.filter(tool => tool.required).map(tool => tool.id).sort()
  assert.deepEqual(required(assess('win32', 'Codex', '')), ['codex'])
  const specdd = assess('win32', 'Devin CLI', 'SpecDD')
  assert.deepEqual(required(specdd), ['devin', 'node', 'specdd'])
  assert.equal(specdd[0].status, 'Update required')
  const isolated = assessTools({platform:'linux',paths:{},tools,installation:'isolated'}, 'Codex', 'SpecDD')
  assert.ok(isolated.find(t => t.id === 'npm').required)
  assert.equal(isolated.find(t => t.id === 'uv').required, undefined)
  tools[0].version = '22.0.0'
  assert.equal(assess('linux', 'Codex', 'SpecDD')[0].status, 'Available')
  assert.deepEqual(required(assess('win32', 'Codex', 'Spec Kit Lean')), ['codex', 'powershell', 'python', 'specify'])
  Object.assign(tools.find(tool => tool.id === 'specify'), { path: '/bin/specify', version: '1.4.8' })
  const claude = tools.find(tool => tool.id === 'claude')
  Object.assign(claude, { path: '/bin/claude', version: '2.1.0', auth: 'unknown' })
  const standard = assess('linux', 'Claude Code', 'GitHub Spec Kit')
  assert.deepEqual(required(standard), ['claude', 'specify'])
  assert.equal(standard.find(tool => tool.id === 'claude').status, 'Sign-in unverified')
})

test('overrides accept an executable path, reject commands and never silently fall back', () => {
  assert.deepEqual(validateToolPaths({ node: process.execPath, git: '' }), { node: process.execPath })
  assert.equal(findTool('node', { node: process.execPath }), process.execPath)
  const missing = path.join(path.dirname(process.execPath), 'missing-tool-directory', path.basename(process.execPath))
  assert.equal(findTool('node', { node: missing }), null)
  for (const value of [{ node: 'node --version' }, { unknown: process.execPath }, { git: process.execPath }, []])
    assert.throws(() => validateToolPaths(value))
})
