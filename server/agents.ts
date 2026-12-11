import { codexDriver } from './codex-agent.ts'
import { claudeDriver } from './claude-agent.ts'
import { devinDriver } from './devin-agent.ts'
import { RequestError } from './repository.ts'

export function agentAdapter(agent: string) {
  if (agent === 'Codex') return { tool: 'codex' as const, driver: codexDriver }
  if (agent === 'Claude Code') return { tool: 'claude' as const, driver: claudeDriver }
  if (agent === 'Devin CLI') return { tool: 'devin' as const, driver: devinDriver }
  throw new RequestError(409, 'Unsupported project agent.')
}
