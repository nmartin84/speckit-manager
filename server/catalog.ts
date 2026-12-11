import { execFile } from 'node:child_process'
import { findTool, inspectTool, toolCommand } from './environment.ts'
import { discoverWorkspace } from './frameworks.ts'
import { readDocument, RequestError, verifyRoot } from './repository.ts'
import type { ToolPaths } from '../shared/environment.ts'
import type { AgentOptions, ModelChoice, Selection } from '../shared/workspace.ts'

const cache = new Map<string, { expires: number; models: Promise<ModelChoice[]> }>()
const protocols = {
  Codex: { tool: 'codex', args: ['debug', 'models'], controls: ['Streaming text', 'Tool and file events', 'Token usage', 'Approvals', 'Questions', 'Cancellation'] },
  'Claude Code': { tool: 'claude', args: ['-p', '--verbose', '--input-format', 'stream-json', '--output-format', 'stream-json'], controls: ['Streaming text', 'Tool and file events', 'Token usage', 'Approvals', 'Questions', 'Cancellation'] },
  'Devin CLI': { tool: 'devin', args: ['models', 'list', '--format', 'json'], controls: ['Streaming text', 'Tool and file events', 'Token usage', 'Approvals', 'Cancellation'] },
} as const
export function protocol(agent: string) {
  if (!Object.hasOwn(protocols, agent)) throw new RequestError(400, 'Unknown coding agent.')
  return protocols[agent as keyof typeof protocols]
}

export async function modelCatalog(agent: string, paths: ToolPaths, cwd: string, refresh = false): Promise<ModelChoice[]> {
  const { tool, args } = protocol(agent)
  const exe = findTool(tool, paths)
  const cmd = exe && toolCommand(tool, exe, paths)
  if (!cmd) return []
  const key = JSON.stringify([agent, cmd, cwd])
  const hit = cache.get(key)
  if (!refresh && hit && hit.expires > Date.now()) return hit.models
  const models = new Promise<ModelChoice[]>(resolve => {
    const child = execFile(cmd.program, [...cmd.prefix, ...args], {
      cwd, timeout: 12000, windowsHide: true, maxBuffer: 8 * 1024 * 1024,
    }, (err, stdout) => {
      try {
        if (tool !== 'claude' && err) return resolve([])
        if (tool === 'claude') {
          const result = stdout.trim().split('\n').map(line => JSON.parse(line)).find(e => e.type === 'control_response' && e.response?.request_id === 'catalog')
          return resolve(result.response.response.models.filter((m: any) => m.value !== 'default')
            .map((m: any) => ({ id: m.value, label: m.displayName, efforts: m.supportedEffortLevels ?? [] })))
        }
        const data = JSON.parse(stdout)
        if (tool === 'codex') return resolve(data.models.filter((m: any) => m.visibility === 'list')
          .map((m: any) => ({ id: m.slug, label: m.display_name || m.slug, efforts: m.supported_reasoning_levels.map((r: any) => r.effort) })))
        resolve(data.families.flatMap((family: any) => family.variants.map((v: any) => ({ id: v.model_uid, label: v.label, efforts: [] }))))
      } catch { resolve([]) }
    })
    child.stdin?.on('error', () => {})
    child.stdin?.end(tool === 'claude' ? JSON.stringify({ type: 'control_request', request_id: 'catalog', request: { subtype: 'initialize' } }) + '\n' : undefined)
  })
  const choices = models.then(rows => [...new Map(rows.filter(m => typeof m.id === 'string' && m.id && !m.id.startsWith('-')).map(m => [m.id, m])).values()])
  cache.set(key, { models: choices, expires: Date.now() + 60000 })
  return choices
}

export async function agentOptions(agent: string, paths: ToolPaths, root: string, refresh = false): Promise<AgentOptions> {
  verifyRoot(root)
  const { tool, controls } = protocol(agent)
  const [models, workspace, local] = await Promise.all([modelCatalog(agent, paths, root, refresh), discoverWorkspace(root, agent), inspectTool(tool, paths, root)])
  const setup: string[] = []
  if (!local.path) setup.push('Set the ' + agent + ' executable in System health.')
  if (local.auth === 'signed out') setup.push('Sign in to ' + agent + ' using its local CLI.')
  for (const framework of workspace.frameworks) {
    if (framework.name !== 'SpecDD' && !framework.actions.length)
      setup.push(framework.name + ' has no discovered integration for ' + agent + '. Check its native integration setup.')
    if (framework.name === 'SpecDD') {
      const entry = agent === 'Claude Code' ? 'CLAUDE.md' : 'AGENTS.md'
      const referencesBootstrap = workspace.files.includes(entry) && readDocument(root, entry).content.includes('.specdd/bootstrap.md')
      if (!referencesBootstrap) setup.push('Verify that ' + entry + ' directs ' + agent + ' to .specdd/bootstrap.md.')
    }
  }
  return { agent, controls: local.path ? [...controls] : [], models, catalogAvailable: !!models.length, setup }
}

export function validateSelection(models: ModelChoice[], value: Selection, inheritedModel = '') {
  if (typeof value.model !== 'string' || typeof value.effort !== 'string')
    throw new RequestError(400, 'Choose model and reasoning values from the catalog.')
  const model = models.find(m => m.id === (value.model || inheritedModel))
  if ((value.model && !model) || (value.effort && !model?.efforts.includes(value.effort)))
    throw new RequestError(400, 'Choose a supported model and reasoning level.')
}
