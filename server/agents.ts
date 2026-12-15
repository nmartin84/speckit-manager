import { codexDriver } from './codex-agent.ts'
import { skillsAdapter } from './skill-adapters.ts'
import { claudeDriver } from './claude-agent.ts'
import { devinDriver } from './devin-agent.ts'
import { RequestError } from './repository.ts'

export function agentAdapter(agent: string) {
  if (agent === 'Codex') return { tool: 'codex' as const, driver: codexDriver, skills: skillsAdapter(agent) }
  if (agent === 'Claude Code') return { tool: 'claude' as const, driver: claudeDriver, skills: skillsAdapter(agent) }
  if (agent === 'Devin CLI') return { tool: 'devin' as const, driver: devinDriver, skills: skillsAdapter(agent) }
  throw new RequestError(409, 'Unsupported project agent.')
}
