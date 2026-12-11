import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { frameworks } from '../shared/environment.ts'
import type { FrameworkPlan, NativeFramework } from '../shared/workspace.ts'
import { discoverWorkspace } from './frameworks.ts'
import { invalidateInventory } from './framework-cli.ts'
import { localExecution } from './execution.ts'
import { RequestError, readDocument, readSpecKitMetadata, saveDocument, verifyRoot } from './repository.ts'
import { inspectTool, resolveToolCommand } from './environment.ts'
import type { WorkspaceStore } from './store.ts'

function containingGit(root: string) {
  let dir = root
  while (true) {
    if (fs.existsSync(path.join(dir, '.git'))) return true
    const parent = path.dirname(dir)
    if (parent === dir) return false
    dir = parent
  }
}
function setupFiles(root: string, names: string[]) {
  const files: Record<string,string> = {}
  function inspect(file: string) {
    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    if (!stat) return
    if (stat.isSymbolicLink()) throw new RequestError(409, 'Native setup would traverse a linked path: ' + path.relative(root, file))
    if (stat.isDirectory()) for (const child of fs.readdirSync(file).sort()) inspect(path.join(file, child))
    else if (stat.isFile()) files[path.relative(root,file).split(path.sep).join('/')] = createHash('sha256').update(fs.readFileSync(file)).digest('hex')
    else throw new RequestError(409,'Inspect the non-regular setup path before continuing.')
  }
  names.forEach(name => inspect(path.join(root, name)))
  return files
}

function nativeTargets(framework: string) {
  return framework === 'SpecDD' ? ['.specdd','AGENTS.md','CLAUDE.md','AGENTS.override.md','.gitignore'] :
    ['.specify','.agents','.devin','.codex','.claude','AGENTS.md','CLAUDE.md','.gitignore']
}

function instructions(root: string,file: string) {
  try { return readDocument(root,file) }
  catch (e) { if (e instanceof RequestError && e.status === 404) return {content:'',revision:null}; throw e }
}
function bootstrapInstruction(root: string, agent: string) {
  const file = agent === 'Claude Code' ? 'CLAUDE.md' :
    agent === 'Codex' && instructions(root,'AGENTS.override.md').content.trim() ? 'AGENTS.override.md' : 'AGENTS.md'
  const text = instructions(root,file).content
  const mentionsBootstrap = (s: string) => /(?:^|[^\w./-])(?:\.\/)?\.specdd\/bootstrap\.md(?=$|[^\w./-]|\.(?:\s|$))/m.test(s)
  if (mentionsBootstrap(text) || (file === 'CLAUDE.md' && /\bAGENTS\.md\b/.test(text) && mentionsBootstrap(instructions(root,'AGENTS.md').content))) return undefined
  return file
}

export function configurationPlan(root: string, agent: string, name: string, detected: NativeFramework[], update = false) {
  const kit = detected.find(f => f.name !== 'SpecDD')
  const tool = name === 'SpecDD' ? 'specdd' : 'specify'
  const integration = agent === 'Claude Code' ? 'claude' : agent === 'Devin CLI' ? 'devin' : 'codex'
  const plan: FrameworkPlan = { framework: name, commands: [], note: '', ready: false }
  let initialized = !!kit
  let integrated = false
  if (name === 'SpecDD') {
    const existing = detected.some(f => f.name === name)
    initialized = existing && !!readDocument(root, '.specdd/bootstrap.md').content.trim()
    if (!initialized) plan.commands.push(existing ? [tool, 'update'] : [tool, 'init', '.'])
    plan.instructionFile = bootstrapInstruction(root,agent)
    integrated = initialized && !plan.instructionFile
  } else if (!kit) {
    plan.commands.push([tool, 'init', '--here', '--non-interactive', '--integration', integration,
      ...(fs.readdirSync(root).length ? ['--force'] : []), ...(name === 'Spec Kit Lean' ? ['--preset', 'lean'] : [])])
  } else {
    if (kit.name === 'Spec Kit Lean' && name !== kit.name) plan.commands.push([tool, 'preset', 'disable', 'lean'])
    const meta = readSpecKitMetadata(root, 'integration.json')
    const installed = meta?.installed_integrations
    const changeDefault = meta?.default_integration && meta.default_integration !== integration
    if (Array.isArray(installed) && !installed.includes(integration)) {
      plan.commands.push([tool, 'integration', changeDefault ? 'switch' : 'install', integration])
    } else {
      if (!kit.actions.some(a => a.id === 'specify')) plan.commands.push([tool, 'integration', 'upgrade', integration])
      if (changeDefault) plan.commands.push([tool, 'integration', 'use', integration])
    }
    if (name === 'Spec Kit Lean' && kit.name !== name) {
      const lean = readSpecKitMetadata(root, 'presets/.registry')?.presets?.lean
      plan.commands.push([tool, 'preset', lean ? 'enable' : 'add', 'lean'])
    }
    integrated = !plan.commands.some(cmd => cmd[1] === 'integration')
  }
  const repositoryReady = !plan.commands.length && !plan.instructionFile
  plan.ready = repositoryReady
  const checks = [
    { label: 'Repository initialization', status: initialized ? 'Initialized' : 'Setup required' },
    ...(name === 'Spec Kit Lean' ? [{ label: 'Lean preset', status: kit?.name === name ? 'Enabled' : 'Setup required' }] : []),
    { label: agent + ' integration', status: integrated ? 'Configured' : 'Setup required' },
  ]
  if (update && plan.ready) {
    plan.ready = false
    if (name === 'SpecDD') plan.commands.push([tool, 'update'])
    else if (name === 'Spec Kit Lean') {
      // Lean owns the active skill copies. Upgrading the base integration over them
      // triggers Specify's modified-file guard even on a fresh Lean project.
      const priority = readSpecKitMetadata(root,'presets/.registry')?.presets?.lean?.priority
      plan.commands.push([tool,'preset','update','lean',...(Number.isInteger(priority) ? ['--priority',String(priority)] : [])])
    } else plan.commands.push([tool, 'integration', 'upgrade', integration])
  }
  return { ...plan, repositoryReady, checks }
}

export async function setupPlan(store: WorkspaceStore, project: string, name: string, update = false) {
  if (!frameworks.some(f => f === name)) throw new RequestError(400, 'Select a supported framework.')
  const row = store.project(project)
  const root = String(row.root), agent = String(row.agent), paths = store.toolPaths()
  const workspace = await discoverWorkspace(root, agent, undefined, [], false)
  const plan = configurationPlan(root, agent, name, workspace.frameworks, update)
  const tool = name === 'SpecDD' ? 'specdd' : 'specify'
  const cli = await inspectTool(tool, paths, root)
  const names = nativeTargets(name)
  const files = setupFiles(root,plan.ready ? [] : names)
  plan.affected = plan.ready ? [] : [...new Set([...names,...Object.keys(files)])]
  if (!cli.version) {
    plan.ready = false
    if (plan.commands.length) delete plan.instructionFile
    plan.commands = []
    plan.note = (plan.repositoryReady ? 'Verified repository configuration. ' : '') + 'Install or repair ' + tool + ' and check its version.'
  }
  let changes = ''
  if ((plan.commands.length || plan.instructionFile) && containingGit(root)) {
    try {
      changes = (await localExecution.runTool(root, paths, 'git', ['--no-optional-locks', 'status', '--porcelain', '--untracked-files=all', '--', '.'])).trimEnd()
    } catch { plan.commands = []; delete plan.instructionFile; plan.note = 'Git status could not be verified. Check the Git executable in System health.' }
  }
  if (plan.ready) plan.note = 'Verified the existing ' + name + ' setup for ' + agent + '.'
  else if (plan.commands.length) plan.note = 'These commands may create or update framework and agent integration files in ' + root + '.'
  if (plan.commands.some(cmd => cmd[1] === 'integration' && cmd[2] === 'switch'))
    plan.note += '\nSpecify will replace the current default agent integration with the selected project agent’s integration.'
  if (plan.commands.some(cmd => cmd[1] === 'preset' && cmd[2] === 'update'))
    plan.note += '\nSpecify replaces the installed Lean preset during this update. Review local edits in the affected preset files before approving.'
  if (plan.instructionFile) plan.note += '\nAppend an instruction to read .specdd/bootstrap.md in ' + path.join(root, plan.instructionFile) + ' if needed.'
  if (changes) plan.note += '\nUncommitted paths in this project:\n' + changes
  const invocations = plan.commands.map(([, ...args]) => resolveToolCommand(tool, args, paths))
  const originals = plan.commands.length ? Object.keys(files).filter(file =>
    /^(?:\.specify\/|\.specdd\/|AGENTS(?:\.override)?\.md$|CLAUDE\.md$|\.gitignore$)/.test(file) ||
    /\/speckit[.-]/.test(file)) : []
  const metadata = store.db.location()
  const backupParent = metadata ? path.dirname(metadata) : path.join(root, '.spec-manager')
  if (originals.length) plan.note += '\nBefore running, save copies of existing framework configuration and instructions in ' + backupParent + '.'
  const token = createHash('sha256').update(JSON.stringify([project, row.framework, agent, root, cli, invocations, paths, plan, files, update, backupParent])).digest('hex')
  return { ...plan, token, root, invocations, originals, backupParent, cli }
}

export async function applySetup(store: WorkspaceStore, project: string, framework: string, token: unknown, update = false, output: (text:string) => void = () => {}) {
  store.transaction(() => {
    store.assertIdle(project)
    store.db.prepare('INSERT INTO framework_setup(project,owner) VALUES(?,?)').run(project, process.pid)
  })
  try {
    const plan = await setupPlan(store, project, framework, update)
    if (token !== plan.token || !(plan.commands.length || plan.instructionFile)) throw new RequestError(409, 'Setup changed. Refresh the preview.')
    const row = store.project(project), root = String(row.root), agent = String(row.agent), paths = store.toolPaths()
    if (plan.originals.length) {
      fs.mkdirSync(plan.backupParent, {recursive:true})
      verifyRoot(plan.backupParent)
      const backup = fs.mkdtempSync(path.join(plan.backupParent, 'setup-backup-' + project + '-'))
      for (const relative of plan.originals) {
        const source = path.join(root, relative), destination = path.join(backup, relative)
        verifyRoot(source)
        fs.mkdirSync(path.dirname(destination), {recursive:true})
        fs.copyFileSync(source, destination, fs.constants.COPYFILE_EXCL)
      }
      output('Saved existing configuration in ' + backup + '\n')
    }
    for (const [tool, ...args] of plan.commands) {
      output('\n'+[tool,...args].join(' ')+'\n')
      const names = nativeTargets(framework), before = setupFiles(root,names)
      try {
        await localExecution.runTool(root, paths, tool as 'specdd'|'specify', args, 120000,
          pid => { store.db.prepare('UPDATE framework_setup SET worker_pid=? WHERE project=?').run(pid,project) },output)
      } finally {
        const after = setupFiles(root,names)
        const changed = [...new Set([...Object.keys(before),...Object.keys(after)])].filter(file => before[file] !== after[file])
        if (changed.length) output('\nChanged paths\n'+changed.join('\n')+'\n')
      }
      const ws = await discoverWorkspace(root,agent,undefined,[],false)
      const remaining = configurationPlan(root,agent,framework,ws.frameworks)
      const installed = ws.frameworks.find(f => framework === 'SpecDD' ? f.name === framework : f.name !== 'SpecDD')
      const needsIntegration = tool === 'specify' && (args[0] === 'integration' || args[0] === 'init')
      if (!installed || (needsIntegration && !installed.actions.some(a => a.id === 'specify')) ||
        (args[0] === 'init' && installed.name !== framework) ||
        (tool === 'specdd' && !instructions(root,'.specdd/bootstrap.md').content.trim()) ||
        remaining.commands.some(cmd => JSON.stringify(cmd) === JSON.stringify([tool,...args])) ||
        (update && !remaining.ready)) throw new RequestError(422,'The command completed but its configuration could not be verified. Refresh the preview before retrying.')
      output('\nVerified '+[tool,...args].join(' ')+'.\n')
    }
    if (plan.instructionFile && bootstrapInstruction(root,agent) === plan.instructionFile) {
      const doc = instructions(root,plan.instructionFile)
      const separator = doc.content && !doc.content.endsWith('\n') ? '\n\n' : ''
      saveDocument(root,plan.instructionFile,doc.content+separator+'Before working on this project, read .specdd/bootstrap.md.\n',doc.revision)
      output('Added bootstrap instructions to '+plan.instructionFile+'.\n')
    }
    invalidateInventory()
    const result = await setupPlan(store, project, framework)
    if (!result.repositoryReady || (plan.commands.length && !result.ready)) throw new RequestError(422, 'The native command finished but setup verification is incomplete. Refresh the preview.')
    if (!update && result.ready) store.db.prepare('UPDATE projects SET framework=? WHERE id=?').run(framework, project)
    return result
  } finally { store.db.prepare('DELETE FROM framework_setup WHERE project=?').run(project) }
}
