import type { SkillBinding, StageSkillReference } from './skills.ts'

export const featureStatuses = ['Draft', 'Under review', 'Changes requested', 'Needs re-review', 'Complete'] as const
export type FeatureStatus = typeof featureStatuses[number]

export type Feature = {
  components?: string[]
  key: string; name: string; documents: string[]; description?: string; linked?: string[]
  branch?: string; review?: FeatureStatus; stage?: string; outstanding?: string[]; tasks?: { done: number; total: number }
  guidance?: Guidance
}
export type NativeAction = {
  id: string; invocation: string; document: string; scope: 'project' | 'feature' | 'create'
  requires: string[]; produces: string[]; optional: boolean; writes: boolean
}
export type NativeFramework = {
  name: 'GitHub Spec Kit' | 'Spec Kit Lean' | 'SpecDD'
  version: string | null
  features: Feature[]
  projectDocuments: string[]
  workflowVersion: string
  actions: NativeAction[]
  templates: { name: string; document: string }[]
  checks: string[]
  workflows?: WorkflowOption[]
  defaultWorkflow?: string
}
export type WorkflowOption = { id: string; label: string; template?: string; version?: number }
export type WorkflowDeletion = { versions: { id: string; label: string }[]; assignments: string[]; token: string }
export type WorkflowStage = {
  id: string; label: string; description: string; enabled: boolean; optional: boolean
  kind: 'command' | 'prompt' | 'review' | 'artifact'; scope: 'feature' | 'project'
  command: string; instruction: string; readOnly: boolean
  needs: string[]; inputs: string[]; outputs: string[]; next: string[]
  validation: 'none' | 'framework' | 'resolved' | 'approved' | 'tasks'
  completion: 'submission' | 'artifacts'
  skills?: StageSkillReference[]; skillInstructions?: string
}
export type WorkflowTemplate = { framework: NativeFramework['name']; name: string; stages: WorkflowStage[] }
export type StageState = 'blocked' | 'active' | 'optional' | 'outstanding' | 'completed' | 'skipped'
export type GuidedStage = {
  id: string; label: string; state: StageState; reason: string; optional: boolean
  scope: 'project' | 'feature'; prompt?: string; stale: boolean; retry: boolean
  keepTasksToken?: string
  resume?: boolean
  skillBindings?: SkillBinding[]; skillIssues?: string[]; missingPackage?: string
  description?: string; next?: string[]; outputs?: string[]; manual?: boolean; command?: string; reviewDocuments?: string[]
}
export type Guidance = { workflow: string; stages: GuidedStage[] }
export type WorkflowTransition = { token: string; rows: { id: string; label: string; before?: StageState; after?: StageState; beforeRequirement?: string; requirement: string; changed: boolean; skills?: string[] }[] }
export type Workspace = {
  files: string[]; frameworks: NativeFramework[]; branch?: string; frameworkReady?: boolean | null
  reviews?: Record<string, string>; unresolved?: Record<string, number>; runningFeature?: string
}
export type FrameworkPlan = { framework: string; commands: string[][]; note: string; ready: boolean; instructionFile?: string; affected?: string[] }
export type SetupPreview = FrameworkPlan & {
  token: string; root: string; invocations: string[][]; repositoryReady: boolean; originals: string[]
  cli: { path: string | null; version: string | null }
  checks: { label: string; status: string }[]
}
export type ModelChoice = { id: string; label: string; efforts: string[] }
export type Selection = { model: string; effort: string }
export type AgentOptions = {
  agent: string; models: ModelChoice[]; controls: string[]; setup: string[]; catalogAvailable: boolean
}
export type Chat = { id: string; title: string; scope: string; agent: string; stage: string; archived: number; taskId?: string | null }
export type Decision = { id: string; label: string; description: string; options: string[]; freeText: boolean }
export type FileChange = { operation: 'created' | 'updated' | 'deleted'; path: string }
export type AgentActivity = {
  action: string
  target?: string
  status: 'pending' | 'running' | 'completed' | 'failed' | 'declined'
}
export type TurnEvent = string | FileChange | AgentActivity
export type FollowUp = {
  prompt: string; sentAt: string; replyOffset: number; imageStart: number; imageCount: number
}
export type Turn = {
  id: string; prompt: string; reply: string; imageCount?: number
  followUps?: FollowUp[]; followUpUnavailable?: string
  status: 'running' | 'complete' | 'failed' | 'interrupted' | 'cancelled'
  detail: string
  currentStep?: string
  agent: string; model: string; effort: string; stage: string; mode: string; events: TurnEvent[]; requests?: Decision[]
  workflow?: string; deletedWorkflowLabel?: string | null; createdScope?: string; startedAt?: string | null
}
