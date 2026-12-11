import { execFile, spawn, type ChildProcessWithoutNullStreams } from 'node:child_process'
import path from 'node:path'
import { promisify } from 'node:util'
import { findTool, toolCommand } from './environment.ts'
import type { ToolPaths } from '../shared/environment.ts'
import { RequestError, verifyRoot } from './repository.ts'
import { frameworkCommand } from './framework-cli.ts'

const runFile = promisify(execFile)

export interface ExecutionProvider {
  runTool: typeof frameworkCommand
  startAgent(tool: 'codex' | 'claude' | 'devin', args: string[], directory: string, paths: ToolPaths, featureDirectory?: string): ChildProcessWithoutNullStreams
  currentBranch(directory: string, git?: string | null): Promise<string | null>
}

export const localExecution: ExecutionProvider = {
  runTool: frameworkCommand,
  startAgent(tool, args, directory, paths, featureDirectory) {
    verifyRoot(directory)
    const executable = findTool(tool, paths)
    const command = executable && toolCommand(tool, executable, paths)
    if (!command) throw new RequestError(409, 'Configure the agent executable in System health.')
    const env = { ...process.env }
    for (const key of Object.keys(env)) if (/^(SPECIFY_(INIT_DIR|FEATURE.*)|GIT_(DIR|WORK_TREE|INDEX_FILE))$/i.test(key)) delete env[key]
    if (featureDirectory) {
      env.SPECIFY_FEATURE_DIRECTORY = path.resolve(directory, featureDirectory)
      env.SPECIFY_FEATURE_NO_PERSIST = '1'
    }
    return spawn(command.program, [...command.prefix, ...args], {
      cwd: directory, env, windowsHide: true, stdio: 'pipe',
    })
  },
  async currentBranch(directory, git = findTool('git', {})) {
    if (!git) return null
    try {
      const { stdout } = await runFile(
        git,
        ['-C', directory, 'symbolic-ref', '--short', 'HEAD'],
        {
          timeout: 2500,
          windowsHide: true,
          maxBuffer: 16384,
        },
      )
      return stdout.trim() || null
    } catch {
      return null
    }
  },
}
