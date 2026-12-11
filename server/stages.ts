import path from 'node:path'
import type { NativeAction } from '../shared/workspace.ts'

export function kitAction(id: string, invocation: string, document: string): NativeAction {
  const dependencies: Record<string, string[]> = {
    clarify: ['spec.md'], plan: ['spec.md'], checklist: ['spec.md'], tasks: ['spec.md', 'plan.md'],
    analyze: ['spec.md', 'plan.md', 'tasks.md'], implement: ['spec.md', 'plan.md', 'tasks.md'], converge: ['spec.md', 'plan.md', 'tasks.md'],
  }
  const outputs: Record<string, string[]> = { constitution: ['.specify/memory/constitution.md'], specify: ['spec.md'], plan: ['plan.md'], tasks: ['tasks.md'], clarify: ['spec.md'], checklist: ['checklists/*.md'], converge: ['tasks.md'] }
  return { id, invocation, document, scope: id === 'constitution' ? 'project' : id === 'specify' ? 'create' : 'feature',
    requires: dependencies[id] ?? [], produces: outputs[id] ?? [], optional: !['specify', 'plan', 'tasks', 'implement'].includes(id),
    writes: id !== 'analyze' }
}

export function presetAction(action: NativeAction, lean: boolean): NativeAction {
  if (['plan', 'tasks', 'implement'].includes(action.id) && (lean || action.id === 'plan'))
    action = { ...action, requires: ['.specify/memory/constitution.md', ...action.requires] }
  if (action.id === 'plan' && !lean) return { ...action, produces: [...action.produces, 'research.md', 'data-model.md', 'quickstart.md'] }
  return action
}

export const specddInstructions = {
  create: 'Create the requested native .sdd specification at the selected path. Follow the bootstrap and project naming conventions. Preserve existing files.',
  refine: 'Refine the selected native specifications according to the request.',
  review: 'Review the selected specifications for ambiguity, conflicting ownership and missing acceptance checks. Report findings without editing files.',
  implement: 'Implement only the requested behavior authorized by the selected contracts. Verify the change.',
  verify: 'Verify the selected specifications against implementation and tests. Report evidence and unresolved requirements without editing files.',
  update: 'Update the selected specifications to reflect the requested contract changes.',
}
export function specddActions(): NativeAction[] {
  return Object.keys(specddInstructions).map(id => ({
    id, invocation: '/specdd.' + id, document: '.specdd/bootstrap.md', scope: id === 'create' ? 'create' : 'feature',
    requires: id === 'create' ? [] : ['*.sdd'], produces: id === 'create' ? ['*.sdd'] : [],
    optional: id !== 'create', writes: !['review', 'verify'].includes(id),
  }))
}

export function requiredDocument(name: string, docs: string[], directory?: string) {
  if (name === '*.sdd') return docs.find(p => p.toLowerCase().endsWith('.sdd'))
  if (name.startsWith('.specify/')) return docs.find(p => p === name)
  return docs.find(p => directory ? p === directory + '/' + name : p.split('/').at(-1) === name)
}

export function inheritedContracts(root: string, files: string[], selected: string[]) {
  return files.filter(file => {
    if (!file.endsWith('.sdd') || file.startsWith('.specdd/')) return false
    const parts = file.split('/')
    const folder = parts.slice(0, -1).join('/')
    const owner = folder ? parts.at(-2) : path.basename(root)
    return parts.at(-1) === owner + '.sdd' && selected.some(d => !folder || d.startsWith(folder + '/'))
  })
}
