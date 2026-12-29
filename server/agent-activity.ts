import type { AgentActivity } from '../shared/workspace.ts'
import type { NativeMessage } from './agent-wire.ts'
import { activityPath } from './repository.ts'

export type Action = Omit<AgentActivity, 'status'>

export function toolAction(name: unknown): Action {
  return { action: 'Use tool', target: typeof name === 'string' && /^[\w.-]{1,100}$/.test(name) ? name : undefined }
}

// Use parsed native actions where possible. For opaque shell calls recognize
// common operations, but never copy command text, queries or arguments into chat.
export function commandAction(root: string, command: unknown, actions?: NativeMessage[]): Action {
  const first = actions?.[0]
  if (first?.type === 'read' || first?.type === 'search' || first?.type === 'listFiles') {
    const action = first.type === 'read' ? 'Read file' : first.type === 'search' ? 'Search files' : 'List files'
    return { action, target: activityPath(root, first.path) }
  }
  const text = typeof command === 'string' ? command.trim()
    .replace(/^(?:"[^"]*"|\S*(?:powershell|pwsh|bash|sh)(?:\.exe)?)\s+(?:-NoProfile\s+)?(?:-Command|-l?c)\s+["']?/i, '') : ''
  if (/^(?:(?:npm|pnpm|yarn|bun|cargo)\s+(?:run\s+)?test|node\s+--test|(?:python\s+-m\s+)?pytest)\b/i.test(text)) return { action: 'Run tests' }
  if (/^(?:npm|pnpm|yarn|bun|cargo)\s+(?:run\s+)?build\b/i.test(text)) return { action: 'Build project' }
  if (/^git\s+status\b/i.test(text)) return { action: 'Check Git status' }
  if (/^git\s+diff\b/i.test(text)) return { action: 'Inspect Git diff' }
  if (/^(?:Get-Content|cat|head|tail)\s/i.test(text)) return { action: 'Read file' }
  if (/^(?:Get-ChildItem|ls|dir|rg\s+--files)\b/i.test(text)) return { action: 'List files' }
  if (/^(?:Select-String|rg|grep)\s/i.test(text)) return { action: 'Search files' }
  return { action: 'Run command' }
}
