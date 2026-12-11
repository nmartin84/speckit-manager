const agentTools = { Codex: 'codex', 'Claude Code': 'claude', 'Devin CLI': 'devin' } as const
export const agents = Object.keys(agentTools) as Array<keyof typeof agentTools>
export const frameworks = ['GitHub Spec Kit', 'Spec Kit Lean', 'SpecDD'] as const
export type ToolId = 'git' | 'python' | 'uv' | 'node' | 'npm' | 'powershell' |
  'codex' | 'claude' | 'devin' | 'specify' | 'specdd'
export type ToolPaths = Partial<Record<ToolId, string>>
export type ToolReport = {
  id: ToolId
  label: string
  path: string | null
  version: string | null
  auth: 'signed in' | 'signed out' | 'unknown' | null
}
export type EnvironmentReport = {
  platform: string
  installation?: 'isolated' | 'manual'
  paths: ToolPaths
  tools: ToolReport[]
}

export function assessTools(report: EnvironmentReport, agent: keyof typeof agentTools, framework: string) {
  const required = new Map<ToolId, string>()
  const minimum = new Map<ToolId, string>()
  required.set(agentTools[agent], 'Selected coding agent')
  const cli = framework === 'SpecDD' ? 'specdd' : 'specify'
  if (framework && report.installation === 'isolated' && !report.tools.some(t => t.id === cli && t.version)) {
    required.set(framework === 'SpecDD' ? 'npm' : 'uv', 'Package manager for isolated CLI installation')
  }
  if (framework === 'SpecDD') {
    required.set('specdd', 'SpecDD project setup')
    required.set('node', 'SpecDD runtime')
    minimum.set('node', '22.0')
  } else if (framework) {
    required.set('specify', 'Spec Kit project setup')
    // An isolated Specify installation can supply its own Python runtime.
    if (!report.tools.some(tool => tool.id === 'specify' && tool.version))
      required.set('python', 'Python runtime for installing Specify')
    minimum.set('python', '3.11')
    if (report.platform === 'win32') {
      required.set('powershell', 'Default Spec Kit scripts on Windows')
      minimum.set('powershell', '5.1')
    }
  }
  return report.tools.map(tool => {
    const floor = minimum.get(tool.id)
    const [major, minor] = (tool.version ?? '').split('.').map(Number)
    const [minMajor, minMinor] = (floor ?? '0.0').split('.').map(Number)
    let status = 'Available'
    if (!tool.path) status = 'Missing'
    else if (!tool.version) status = 'Version unverified'
    else if (major < minMajor || (major === minMajor && minor < minMinor))
      status = 'Update required'
    else if (tool.auth === 'signed out') status = 'Sign-in required'
    else if (tool.auth === 'unknown') status = 'Sign-in unverified'
    return { ...tool, required: required.get(tool.id), minimum: floor, status }
  })
}
