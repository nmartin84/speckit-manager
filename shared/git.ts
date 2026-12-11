export interface GitChange { path: string; index: string; worktree: string; conflicted: boolean }
export function gitNeedsConfirmation(action: string, change?: GitChange) {
  if (action !== 'stage' && action !== 'unstage') return true
  return !!change && (change.conflicted || (!['?',' '].includes(change.index) && change.worktree !== ' '))
}
export interface GitState {
  reason: string
  branch: string
  merging: boolean
  detached: boolean
  branches: string[]
  remotes: string[]
  changes: GitChange[]
  history: { hash: string; title: string }[]
  token: string
}
