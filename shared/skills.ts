export type SkillScope = 'project' | 'user'
export function usesSlashSkills(agent: string) { return agent === 'Claude Code' || agent === 'Devin CLI' }
export type SkillOwner = 'managed' | 'framework' | 'external'
export type SkillSource = {
  kind: 'directory' | 'zip' | 'git' | 'editor'
  locator: string
  subdirectory: string
  ref?: string
  commit?: string
}
export type SkillFile = { path: string; size: number; digest: string; executable: boolean }
export type SkillRevision = {
  id: string; packageId: string; name: string; description: string; created: string; displayVersion?: string
  files: SkillFile[]; directories: string[]; source: SkillSource
  restrictions?: Partial<Record<'Codex'|'Claude Code'|'Devin CLI',string>>
}
export type SkillPackage = { id: string; category: string; project: string; latest: string; removed: boolean }
export type SkillAssignment = { project: string; packageId: string; revision: string; pinned: boolean; hidden: boolean }
export type SkillReceipt = {
  project: string; agent: string; scope: SkillScope; destination: string; packageId: string; revision: string
}
export type SkillCapability = { callable: boolean; reason: string }
export type ObservedSkill = SkillCapability & {
  name: string; description: string; destination: string; scope: SkillScope; owner: SkillOwner
  health: 'present' | 'missing' | 'modified' | 'unreadable'; hidden: boolean; packageId?: string; revision?: string
  fingerprint?: string; nativeEnabled?: boolean
}
export type StageSkillReference = { packageId: string; name: string; source: string; level: 'required' | 'recommended' }
export type SkillCatalog = {
  packages: SkillPackage[]; revisions: SkillRevision[]; assignments: SkillAssignment[]; receipts: SkillReceipt[]
}
export type SkillInventory = { agent: string; copies: ObservedSkill[]; issues: string[] }
export type SkillBinding = { name: string; destination: string; fingerprint: string; required?: boolean }
export function mentionsSkill(prompt: string, name: string, agent = 'Codex') {
  const tokens = prompt.trim().split(/\s+/)
  return usesSlashSkills(agent) ? tokens[0] === '/' + name : tokens.includes('$' + name)
}
export type SkillPreview = {
  token: string; action: 'install' | 'remove'; destination: string; scope: SkillScope; affected: string[]
  add: string[]; replace: string[]; remove: string[]; keep: string[]; modified: string[]; owner: SkillOwner | 'new'
  revision: string; pinned: boolean
}
