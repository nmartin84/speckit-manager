import type { ToolId } from './environment.ts'

export const installationGuides: Record<ToolId,string> = {
  git:'https://git-scm.com/downloads', python:'https://www.python.org/downloads/',
  node:'https://nodejs.org/en/download', npm:'https://docs.npmjs.com/downloading-and-installing-node-js-and-npm',
  uv:'https://docs.astral.sh/uv/getting-started/installation/', powershell:'https://learn.microsoft.com/powershell/scripting/install/installing-powershell',
  codex:'https://developers.openai.com/codex/cli/', claude:'https://code.claude.com/docs/en/setup', devin:'https://docs.devin.ai/cli',
  specify:'https://github.github.com/spec-kit/installation.html', specdd:'https://github.com/specdd/cli#install',
}
export interface InstallationPlan {
  command: string[]
  environment: Record<string,string>
  destination: string
  executable: string
  note: string
  token: string
}
