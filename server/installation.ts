import path from 'node:path'
import fs from 'node:fs'
import { createHash } from 'node:crypto'
import { inspectTool, resolveToolCommand } from './environment.ts'
import { localExecution } from './execution.ts'
import { RequestError, verifyRoot } from './repository.ts'
import type { WorkspaceStore } from './store.ts'

function parameters(tool: string, operation: string) {
  if (tool !== 'specify' && tool !== 'specdd') throw new RequestError(400,'Choose a framework CLI.')
  if (!['install','repair','update'].includes(operation)) throw new RequestError(400,'Select an installation operation.')
  return tool
}
export async function installationPlan(store: WorkspaceStore, dir: string, name: string, operation: string) {
  const tool = parameters(name,operation)
  const paths = store.toolPaths()
  const manager = tool === 'specify' ? 'uv' : 'npm'
  const current = await inspectTool(tool,paths,dir)
  const destination = path.join(dir,'tools',tool)
  const windows = process.platform === 'win32'
  const bin = windows && tool === 'specdd' ? destination : path.join(destination,'bin')
  const executable = path.join(bin, tool + (windows ? tool === 'specify' ? '.exe' : '.cmd' : ''))
  let note = 'After verification, Spec Manager will use ' + executable + ' for all projects.'
  const pin = operation === 'repair' && current.version ? current.version : ''
  const args = tool === 'specify'
    ? ['tool','install',...(operation === 'repair' ? ['--reinstall'] : operation === 'update' ? ['--upgrade'] : []), 'specify-cli' + (pin ? '=='+pin : '')]
    : ['install','--global','--prefix',destination,'specdd@'+(pin || 'latest')]
  const environment: NodeJS.ProcessEnv = tool === 'specify' ? {UV_TOOL_DIR:path.join(destination,'envs'),UV_TOOL_BIN_DIR:bin} : {}
  let command = resolveToolCommand(manager,args,paths)
  if (store.preferences().installation === 'manual') { command = []; note = 'Manual installation is selected in Settings.' }
  else if (!command.length) note = 'Install '+manager+' or set its executable path in System health, then check again.'
  else if (tool === 'specdd' && Number((await inspectTool('node',paths,dir)).version?.split('.')[0] ?? 0) < 22) {
    command = []; note = 'SpecDD requires Node.js 22 or later.'
  }
  // Reject redirected managed directories, including a junction in the parent path.
  for (const segment of [path.dirname(destination),destination,bin]) if (fs.existsSync(segment)) verifyRoot(segment)
  const plan = {command,destination,executable,note,environment,expectedVersion:pin}
  const token = createHash('sha256').update(JSON.stringify([plan,current,operation,paths])).digest('hex')
  return { ...plan,token }
}

export async function applyInstallation(store: WorkspaceStore, dir: string, name: string, operation: string, token: unknown, output: (text: string) => void) {
  const tool = parameters(name,operation)
  store.claimInstallation(tool)
  try {
    const plan = await installationPlan(store,dir,tool,operation)
    if (!plan.command.length || token !== plan.token) throw new RequestError(409,'Installation changed. Refresh the preview.')
    const paths = store.toolPaths(), manager = tool === 'specify' ? 'uv' : 'npm'
    const prefix = resolveToolCommand(manager,[],paths)
    output('Installing in '+plan.destination+'\n')
    if (!prefix.length || !prefix.every((arg,i) => arg === plan.command[i]))
      throw new RequestError(409,'The package manager changed. Refresh the preview.')
    await localExecution.runTool(dir,paths,manager,plan.command.slice(prefix.length),300000,
      pid => { store.db.prepare('UPDATE tool_installations SET worker_pid=? WHERE tool=?').run(pid,tool) },output,plan.environment)
    const report = await inspectTool(tool,{...paths,[tool]:plan.executable},dir)
    if (!report.version) throw new RequestError(422,'Installation finished but the installed executable did not report a version.')
    if (plan.expectedVersion && report.version !== plan.expectedVersion)
      throw new RequestError(422,'Repair installed a different version than the preview. Check the detected CLI before retrying.')
    if (store.toolPaths()[tool] !== paths[tool]) throw new RequestError(409,'The executable override changed during installation. Recheck System health.')
    store.setToolPaths({...store.toolPaths(),[tool]:plan.executable})
    output('\nVerified '+report.label+' '+report.version+' at '+report.path+'\n')
    return report
  } finally { store.db.prepare('DELETE FROM tool_installations WHERE tool=?').run(tool) }
}
