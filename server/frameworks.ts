import fs from 'node:fs'
import path from 'node:path'
import { listDocuments, readDocument, readSpecKitMetadata, RequestError } from './repository.ts'
import type { Feature, NativeFramework, Workspace } from '../shared/workspace.ts'
import type { ToolPaths } from '../shared/environment.ts'
import { inventory } from './framework-cli.ts'
import { kitAction, presetAction, specddActions } from './stages.ts'
import { documentLines, sections } from '../shared/specification.ts'

function groupDocuments(files: string[], folderOf: (file: string) => string | undefined, framework: string) {
  const groups = new Map<string, Feature>()
  for (const file of files) {
    const folder = folderOf(file)
    if (folder === undefined) continue
    let feature = groups.get(folder)
    if (!feature) {
      feature = { key: framework + ':' + folder, name: folder || 'Project root', documents: [] }
      groups.set(folder, feature)
    }
    feature.documents.push(file)
  }
  return [...groups.values()]
}

function specKit(root: string, files: string[], agent: string, remembered: string[]): NativeFramework | null {
  const integration = readSpecKitMetadata(root, 'integration.json')
  const constitution = '.specify/memory/constitution.md'
  if (!integration && !files.includes(constitution)) return null
  const registry = readSpecKitMetadata(root, 'presets/.registry')
  const current = readSpecKitMetadata(root, 'feature.json')?.feature_directory
  const configured = typeof current === 'string'
    ? path.relative(root, path.resolve(root, current.replaceAll('\\', '/'))).split(path.sep).join('/')
    : ''
  const actions: NativeFramework['actions'] = []
  const adapter = agent === 'Codex' ? 'codex' : agent === 'Devin CLI' ? 'devin' : 'claude'
  const manifest = readSpecKitMetadata(root, `integrations/${adapter}.manifest.json`)
  const installed = integration?.installed_integrations
  for (const document of files) {
    if (Array.isArray(installed) && !installed.includes(adapter)) break
    if (Object.hasOwn(manifest?.files ?? {}, document)) {
      const skill = document.match(/(?:^|\/)(speckit-[\w-]+)\/SKILL\.md$/)
      if (skill) {
        actions.push(kitAction(skill[1].slice(8), (agent === 'Codex' ? '$' : '/') + skill[1], document))
        continue
      }
    }
    let match: RegExpMatchArray | null = null
    if (agent === 'Codex') {
      match = document.match(/^\.(?:agents|codex)\/skills\/(speckit-[\w-]+)\/SKILL\.md$/)
      if (match) actions.push(kitAction(match[1].slice(8), '$' + match[1], document))
      match = document.match(/^\.codex\/prompts\/(speckit\.[\w.-]+)\.md$/)
      if (match) actions.push(kitAction(match[1].slice(8), '/prompts:' + match[1], document))
    } else if (agent === 'Claude Code') {
      match = document.match(/^\.claude\/(?:skills\/(speckit-[\w-]+)\/SKILL|commands\/(speckit\.[\w.-]+))\.md$/)
      if (match) actions.push(kitAction((match[1] || match[2]).slice(8), '/' + (match[1] || match[2]), document))
    } else if (agent === 'Devin CLI') {
      match = document.match(/^\.devin\/skills\/(speckit-[\w-]+)\/SKILL\.md$/)
      if (match) actions.push(kitAction(match[1].slice(8), '/' + match[1], document))
    }
  }
  const folders = new Set(files.flatMap(file => {
    const match = file.match(/^(specs\/[^/]+)\/(?:spec|plan|tasks)\.md$/i)
    return match ? [match[1]] : []
  }))
  for (const folder of remembered) if (files.includes(folder + '/spec.md')) folders.add(folder)
  const features = groupDocuments(files, file => {
    if (configured && file.startsWith(configured + '/')) return configured
    const folder = file.split('/', 2).join('/')
    if (folders.has(folder)) return folder
    return remembered.find(p => folders.has(p) && file.startsWith(p + '/'))
  }, 'speckit')
  const lean = registry?.presets?.lean?.enabled === true
  const workflow = readSpecKitMetadata(root, 'workflows/workflow-registry.json')
  return {
    name: lean ? 'Spec Kit Lean' : 'GitHub Spec Kit',
    workflowVersion: String((lean ? registry.presets.lean.version : workflow?.workflows?.speckit?.version) ?? integration?.version ?? 'Unknown'),
    version: typeof manifest?.version === 'string' ? manifest.version : typeof integration?.version === 'string' ? integration.version : null,
    projectDocuments: files.filter(f => f === constitution || f.startsWith('.specify/templates/')),
    templates: files.filter(f => /^\.specify\/templates\/[^/]+\.md$/.test(f)).map(document => ({ name: path.posix.basename(document, '.md'), document })),
    checks: actions.some(a => a.id === 'specify') ? [] : ['Install the ' + agent + ' integration to create a Spec Kit feature.'],
    actions: actions.map(a => presetAction(a, lean)), features,
  }
}

export function frameworkSkillFile(root: string, file: string) {
  const parts = file.split('/')
  if (parts.some(part => !part || part === '..' || part === '.' || /[\\:]/.test(part))) return false
  if (!file.endsWith('/SKILL.md') && !parts.slice(0,-1).some((_,i) => fs.existsSync(path.join(root,...parts.slice(0,i+1),'SKILL.md')))) return false
  return (['codex','claude','devin'] as const).some(tool => {
    const manifest = readSpecKitMetadata(root,`integrations/${tool}.manifest.json`)
    return Object.keys(manifest?.files ?? {}).some(key => key.endsWith('/SKILL.md') && file.startsWith(key.slice(0,-8)))
  })
}
export function frameworkOwnsSkill(root: string, relative: string, agent: string) {
  const document = relative + '/SKILL.md'
  const tool = agent === 'Codex' ? 'codex' : agent === 'Claude Code' ? 'claude' : 'devin'
  const manifest = readSpecKitMetadata(root,`integrations/${tool}.manifest.json`)
  if (manifest) return Object.keys(manifest.files ?? {}).some(file => file === document || file.startsWith(relative + '/'))
  if (!fs.existsSync(path.join(root,document))) return false
  return !!specKit(root, [document, ...(['.specify/memory/constitution.md'].filter(file => {
    try { return !!readDocument(root, file) } catch { return false }
  }))], agent, [])?.actions.some(action => action.document === document)
}

function specDD(root: string, files: string[]): NativeFramework | null {
  if (!files.includes('.specdd/bootstrap.md')) return null
  const version = /^Version:\s*([\d.]+)\s*$/im.exec(readDocument(root, '.specdd/bootstrap.md').content)?.[1] ?? null
  return {
    name: 'SpecDD', version, actions: specddActions(), workflowVersion: version ?? 'bootstrap', templates: [], checks: [],
    projectDocuments: files.filter(f => /^\.specdd\/bootstrap(?:\.project|\.local)?\.md$/.test(f)),
    features: groupDocuments(files, file => {
      if (!file.toLowerCase().endsWith('.sdd') || file.startsWith('.specdd/')) return
      return file.split('/').slice(0, -1).join('/')
    }, 'specdd'),
  }
}

export function inspectFeature(root: string, feature: Feature, sdd: boolean) {
  const outstanding: string[] = []
  let done = 0, total = 0
  for (const file of [...new Set([...feature.documents, ...(feature.linked || [])])].filter(f => sdd || /\/(spec|tasks)\.md$/i.test(f))) {
    try {
      const content = readDocument(root, file).content
      const groups = sections(content, sdd)
      const summary = groups.find(g => /^(Purpose|Overview|Summary)$/i.test(g.title))
      feature.description ||= summary?.lines[0]
      const checks = sdd ? groups : [{ title: '', lines: documentLines(content, false).map(l => l.trim()) }]
      for (const g of checks) for (const line of g.lines) {
        if (/\[NEEDS CLARIFICATION\b/i.test(line) || (sdd && /^\[[?!]\]/.test(line))) outstanding.push(line)
        if ((sdd ? /^Tasks$/i.test(g.title) : file.endsWith('/tasks.md')) && /^(?:[-*+]\s+)?\[[ xX?!-]\]\s+/.test(line)) {
          total++
          if (/\[[xX]\]/.test(line.slice(0, 5))) done++
        }
      }
    } catch (e) {
      if (!(e instanceof RequestError)) throw e
      outstanding.push('Unable to inspect ' + file)
    }
  }
  feature.outstanding = outstanding
  feature.tasks = { done, total }
}

export async function discoverWorkspace(root: string, agent: string, paths?: ToolPaths, remembered: string[] = [], inspect = true): Promise<Workspace> {
  const files = await listDocuments(root)
  const frameworks = [specKit(root, files, agent, remembered), specDD(root, files)].filter(f => f !== null)
  for (const framework of frameworks) {
    if (inspect) for (const feature of framework.features) inspectFeature(root, feature, framework.name === 'SpecDD')
    if (paths && framework.name !== 'SpecDD') {
      const artifacts = await inventory(root, paths)
      // The CLI composes project overrides, enabled presets and bundled artifacts in priority order.
      if (artifacts) {
        for (const item of artifacts.filter(a => a.kind === 'template')) {
          const source = item.stack?.find(s => s.active)?.sourcePath?.replaceAll('\\', '/')
          if (!source || !files.includes(source)) continue
          framework.templates = framework.templates.filter(t => t.name !== item.name)
          framework.templates.push({ name: item.name, document: source })
        }
      }
    }
    if (framework.name === 'Spec Kit Lean') {
        // Lean's five replacement commands generate their artifacts directly.
        framework.templates = framework.templates.filter(t => !['spec-template', 'plan-template', 'tasks-template', 'constitution-template'].includes(t.name) || !t.document.startsWith('.specify/templates/'))
    }
  }
  return { files, frameworks }
}
