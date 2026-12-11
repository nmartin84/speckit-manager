import { useEffect, useState, type ReactNode } from 'react'
import type { GitChange, GitState } from '../shared/git'
import type { Feature } from '../shared/workspace'
import { api, message, projectApi } from './api'

export function useGitState(project: string, paused = false) {
  const base = projectApi(project) + '/git'
  const [state, setState] = useState<GitState>()
  const [error, setError] = useState('')
  const [version, setVersion] = useState(0)
  useEffect(() => {
    if (paused) return
    let active = true, timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const result = await api<GitState>(base)
        if (active) { setState(result); setError('') }
      } catch (e) {
        if (active) { setState(undefined); setError(message(e)) }
      } finally {
        if (active) timer = setTimeout(poll, 3000)
      }
    }
    void poll()
    return () => { active = false; clearTimeout(timer) }
  }, [base, paused, version])
  return { base, state, setState, error, refresh: () => setVersion(v => v + 1) }
}

function changeLabel(c: GitChange) {
  if (c.conflicted) return 'Conflict'
  if (c.index === '?') return 'Untracked'
  return [c.index !== ' ' && 'Staged', c.worktree !== ' ' && 'Unstaged'].filter(Boolean).join(' and ')
}

export function ChangedPaths({ changes, file, pick }: {
  changes: GitChange[]; file: string; pick(path: string): void
}) {
  return <div className="git-paths">{changes.map(c => <button key={c.path}
    aria-pressed={file === c.path} onClick={() => pick(c.path)}>
    <code>{c.index + c.worktree}</code> <span>{c.path} · {changeLabel(c)}</span>
  </button>)}</div>
}

export function GitComparison({ base, state, change, children }: {
  base: string; state: GitState; change: GitChange; children?: ReactNode
}) {
  const [side, setSide] = useState<'index' | 'worktree'>(change.worktree === ' ' ? 'index' : 'worktree')
  const hasStaged = ![' ', '?'].includes(change.index)
  const staged = hasStaged && (side === 'index' || change.worktree === ' ')
  const query = new URLSearchParams({ path: change.path, staged: String(Number(staged)), token: state.token })
  const url = base + '/diff?' + query
  const [result, setResult] = useState<{ url: string; text?: string; error?: string }>()
  useEffect(() => {
    let active = true
    api<string>(url).then(text => { if (active) setResult({ url, text }) })
      .catch(e => { if (active) setResult({ url, error: message(e) }) })
    return () => { active = false }
  }, [url])
  const current = result?.url === url ? result : undefined
  const baseline = state.history[0] ? 'HEAD ' + state.history[0].hash.slice(0, 8) : 'Empty tree'
  return <section aria-label="File comparison" className="git-comparison">
    <h3>{change.path}</h3>
    <button aria-pressed={!staged} disabled={change.worktree === ' '} onClick={() => setSide('worktree')}>Working tree diff</button>
    <button aria-pressed={staged} disabled={!hasStaged} onClick={() => setSide('index')}>Staged diff</button>
    <p className="muted">{staged ? baseline + ' → Index' : change.conflicted ? 'Unmerged index → Working tree' :
      change.index === '?' ? 'New file → Working tree' : 'Index → Working tree'}</p>
    {current?.error ? <p role="alert">{current.error}</p> :
      <pre className="operation-output">{current ? current.text || 'No changes in this comparison.' : 'Loading diff…'}</pre>}
    {children && <fieldset className="git-file-actions" disabled={!current || !!current.error}>{children}</fieldset>}
  </section>
}

export function FeatureChanges({ project, feature, initialFile }: { project: string; feature: Feature; initialFile: string }) {
  const { state, base, error } = useGitState(project)
  const [selected, pick] = useState(initialFile)
  const owned = new Set([...feature.documents, ...(feature.linked || [])])
  const changes = state?.changes.filter(c => owned.has(c.path)) ?? []
  const change = changes.find(c => c.path === selected) ?? changes[0]
  return <section className="doc-body feature-changes" aria-label="Feature changes">
    {error ? <p role="alert">{error}</p> : !state ? <p>Checking repository…</p> : state.reason ? <p>{state.reason}</p> :
      change ? <><ChangedPaths changes={changes} file={change.path} pick={pick} />
        <GitComparison key={change.path} base={base} state={state} change={change} /></> :
      <p>No staged or working-tree changes to this feature’s artifacts.</p>}
  </section>
}
