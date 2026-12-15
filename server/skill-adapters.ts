import { homedir } from 'node:os'
import fs from 'node:fs'
import path from 'node:path'
import { execFile, spawn } from 'node:child_process'
import { promisify } from 'node:util'
import { findTool, toolCommand } from './environment.ts'
import type { ToolPaths } from '../shared/environment.ts'
import type { SkillScope } from '../shared/skills.ts'
import { RequestError } from './repository.ts'
import { checkedPath } from './skill-packages.ts'

export function devinUserBase(platform: NodeJS.Platform, env:NodeJS.ProcessEnv, home:string) {
  return platform === 'win32' ? env.APPDATA || path.win32.join(home,'AppData','Roaming') :
    env.XDG_CONFIG_HOME || path.posix.join(home,'.config')
}
export function skillsAdapter(agent: string) {
  const tool: 'codex' | 'claude' | 'devin' | undefined = agent === 'Codex' ? 'codex' : agent === 'Claude Code' ? 'claude' : agent === 'Devin CLI' ? 'devin' : undefined
  if (!tool) throw new RequestError(409, 'Unknown skills adapter.')
  const folder = tool === 'codex' ? '.agents' : '.' + tool
  function location(projectRoot: string, scope: SkillScope) {
    let base = scope === 'project' ? projectRoot : homedir()
    let relative = folder + '/skills'
    if (scope === 'user' && tool === 'devin') {
      base = devinUserBase(process.platform,process.env,homedir())
      relative = 'devin/skills'
    }
    if (scope === 'user' && tool === 'claude' && process.env.CLAUDE_CONFIG_DIR) {
      base = path.resolve(process.env.CLAUDE_CONFIG_DIR)
      relative = 'skills'
    }
    if (!path.isAbsolute(base)) throw new RequestError(409,'The configured native user directory is relative.')
    while (scope === 'user' && !fs.existsSync(base) && base !== path.dirname(base)) {
      relative = path.basename(base) + '/' + relative
      base = path.dirname(base)
    }
    return { base, relative, root: path.join(base, relative) }
  }
  return { tool, location, roots(project: string) {
    const primary = (['project', 'user'] as const).map(scope => ({ ...location(project, scope), scope }))
    if (tool === 'devin') {
      const user = location(project,'user')
      const enabled: Record<string,unknown> = {}
      for (const [base,relative] of [[user.base,path.posix.join(path.posix.dirname(user.relative),'config.json')],[project,'.devin/config.json']]) {
        const file = checkedPath(base,relative,true)
        if (fs.existsSync(file)) {
          const stat = fs.statSync(file)
          if (!stat.isFile() || stat.size > 1024 * 1024) throw new RequestError(409,'Cannot inspect Devin configuration.')
          Object.assign(enabled,JSON.parse(fs.readFileSync(file,'utf8')).read_config_from)
        }
      }
      function add(source: string, base: string, relative:string, scope: SkillScope) {
        if (enabled[source] !== false) primary.push({ base,relative,scope,root:path.join(base,relative) })
      }
      add('windsurf',project,'.windsurf/skills','project')
      add('windsurf',homedir(),'.codeium/windsurf/skills','user')
      add('claude',project,'.claude/skills','project')
      add('copilot',project,'.github/skills','project')
      add('copilot',process.env.COPILOT_HOME || homedir(),process.env.COPILOT_HOME ? 'skills' : '.copilot/skills','user')
      for (const tool of ['codex','kiro']) {
        add(tool,project,'.' + tool + '/skills','project')
        add(tool,homedir(),'.' + tool + '/skills','user')
      }
    }
    return primary
  } }
}

export type NativeSkill = { name: string; path: string; description: string; enabled: boolean; scope: string }
export async function codexSkills(cwd: string, paths: ToolPaths): Promise<NativeSkill[]> {
  const result = await codexRequest(cwd,paths,'skills/list',{ cwds:[cwd],forceReload:true })
  const row = result?.data?.find((r: {cwd:string}) => typeof r.cwd === 'string' && !path.relative(cwd,r.cwd))
  if (!Array.isArray(row?.skills) || row.errors?.length) throw new RequestError(409,'Codex returned an incomplete skill catalog.')
  return row.skills.filter((s:NativeSkill) => s && typeof s.name === 'string' && typeof s.path === 'string' && path.isAbsolute(s.path))
}
export async function codexRequest(cwd: string, paths: ToolPaths, method: string, params: Record<string,unknown>): Promise<Record<string,any>> {
  const exe = findTool('codex', paths)
  const cmd = exe && toolCommand('codex', exe, paths)
  if (!cmd) throw new RequestError(409, 'Codex executable unavailable.')
  return new Promise((resolve, reject) => {
    const child = spawn(cmd.program, [...cmd.prefix, 'app-server'], { cwd, windowsHide: true, stdio: ['pipe','pipe','ignore'] })
    const timer = setTimeout(() => finish(), 10000)
    let done = false
    let pending = ''
    let size = 0
    function finish(result?: Record<string,any>) {
      if (done) return
      done = true
      clearTimeout(timer)
      child.kill()
      if (result) resolve(result)
      else reject(new RequestError(409,'Codex could not confirm ' + method + '. Refresh the preview or catalog.'))
    }
    const send = (value: unknown) => child.stdin.write(JSON.stringify(value) + '\n')
    child.on('error', () => finish()).on('close', () => finish())
    child.stdin.on('error', () => finish())
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      size += chunk.length
      if (size > 4 * 1024 * 1024) return finish()
      pending += chunk
      const lines = pending.split('\n')
      pending = lines.pop()!
      try {
        for (const line of lines) {
          if (!line.trim()) continue
          const msg = JSON.parse(line)
          if (msg.error) return finish()
          if (msg.id === 1) {
            send({ method: 'initialized', params: {} })
            send({ id:2,method,params })
          } else if (msg.id === 2) return finish(msg.result)
        }
      } catch { finish() }
    })
    send({ id: 1, method: 'initialize', params: { clientInfo: { name: 'spec_manager', version: '1' }, capabilities: {} } })
  })
}

export type ClaudeCommand = { name: string; description: string }
export async function devinSkills(cwd: string, paths: ToolPaths) {
  const exe = findTool('devin',paths)
  const cmd = exe && toolCommand('devin',exe,paths)
  if (!cmd) throw new RequestError(409,'Devin CLI executable unavailable.')
  const options = {cwd, windowsHide:true, timeout:10000, maxBuffer:2 * 1024 * 1024}
  const run = (args:string[]) => promisify(execFile)(cmd.program,[...cmd.prefix,...args],options)
  const {stdout:version} = await run(['--version'])
  if (!/^devin 3000\.11\.1\b/.test(version.trim())) throw new RequestError(409,'Skill invocation has not been verified for this Devin CLI version.')
  const {stdout} = await run(['skills','list'])
  return stdout.split(/\r?\n/).flatMap(line => {
    const match = /^\s*\/(\S+) \[([^\]]*)\] \((.*?)\) - (.*)$/.exec(line)
    if (!match) return []
    const [,name,triggers,dir,description] = match
    const base = /^~[\\/]/.test(dir) ? path.join(homedir(),dir.slice(2)) : path.resolve(cwd,dir)
    return [{name,description,destination:dir ? base : '',user:triggers.split(',').some(t => t.trim() === 'user')}]
  })
}
export async function claudeSkills(cwd: string, paths: ToolPaths): Promise<ClaudeCommand[]> {
  const exe = findTool('claude',paths)
  const cmd = exe && toolCommand('claude',exe,paths)
  if (!cmd) throw new RequestError(409,'Claude executable unavailable.')
  const options = { cwd, windowsHide:true, timeout:8000, maxBuffer:2 * 1024 * 1024 }
  const { stdout } = await promisify(execFile)(cmd.program,[...cmd.prefix,'--version'],options)
  if (!/^2\.1\.263\b/.test(stdout.trim())) throw new RequestError(409,'Explicit stream-JSON invocation is unverified for this Claude Code version.')
  return new Promise((resolve,reject) => {
    const child = execFile(cmd.program,[...cmd.prefix,'-p','--verbose','--input-format','stream-json','--output-format','stream-json',
      '--permission-mode','manual','--permission-prompts','host','--strict-mcp-config','--settings','{"disableAllHooks":true}'],options,(err,stdout) => {
      try {
        const frame = stdout.trim().split('\n').map(line => JSON.parse(line)).find(m => m.type === 'control_response' && m.response?.request_id === 'skills')
        const commands = frame?.response?.response?.commands
        if (frame.response.subtype === 'success' && Array.isArray(commands)) return resolve(commands)
      } catch { /* Native initialization failed. */ }
      reject(new RequestError(409,'Claude could not confirm its effective command catalog.'))
    })
    child.stdin?.on('error',() => {})
    child.stdin?.end(JSON.stringify({type:'control_request',request_id:'skills',request:{subtype:'initialize'}}) + '\n')
  })
}

export function existingRoot(base: string, relative: string) {
  if (!fs.existsSync(base)) return false
  return fs.existsSync(checkedPath(base, relative, true))
}
