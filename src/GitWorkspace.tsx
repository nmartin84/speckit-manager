import { useState } from 'react'
import { gitNeedsConfirmation, type GitState } from '../shared/git'
import type { Feature } from '../shared/workspace'
import { api, message } from './api'
import { ChangedPaths, GitComparison, useGitState } from './GitChanges'

type Action = { action: string; target: string; path: string; token: string }

export function GitWorkspace({ project, name, feature, editFeature }: {
  project: string; name: string; feature?: Feature; editFeature(): void
}) {
  const [busy, setBusy] = useState(false)
  const { base, state, setState, refresh, error: readError } = useGitState(project, busy)
  const [file, setFile] = useState('')
  const [branch, setBranch] = useState('')
  const [newBranch, setNewBranch] = useState('')
  const [remote, setRemote] = useState('')
  const [summary, setSummary] = useState('')
  const [pending, setPending] = useState<Action>()
  const [error, setError] = useState('')
  const change = state?.changes.find(c => c.path === file)
  const selectedBranch = state?.branches.includes(branch) ? branch : state?.branches.find(b => b !== state.branch) ?? state?.branches[0] ?? ''
  const selectedRemote = state?.remotes.includes(remote) ? remote : state?.remotes[0] ?? ''
  const staged = state?.changes.filter(c => !['?', ' '].includes(c.index) && !c.conflicted) ?? []
  const conflicts = state?.changes.some(c => c.conflicted)
  const canSync = !!state?.history.length && !state.detached
  async function apply(request: Action, confirmed: boolean) {
    setBusy(true); setPending(undefined); setError('')
    try {
      setState(await api<GitState>(base, 'POST', { ...request, confirmed }))
      if (request.action === 'commit') setSummary('')
      if (request.action === 'create') { setNewBranch(''); setBranch(request.target) }
    } catch (e) { setError(message(e)) }
    finally { setBusy(false); refresh() }
  }
  function request(action: string, target = '') {
    if (!state) return
    setError('')
    const data = { action, target, path: file, token: state.token }
    if (gitNeedsConfirmation(action, change)) setPending(data)
    else void apply(data, false)
  }
  return <section aria-label="Git workspace">
    <div className="git-heading"><h2>{name}</h2>
      <button disabled={busy} onClick={refresh}>Refresh Git status</button></div>
    {(error || readError) && <p role="alert">{error || readError}</p>}
    {state?.reason && <p role="status">{state.reason}</p>}
    {!state && !readError && <p>Checking repository…</p>}
    {pending && <section className="notice" aria-label="Confirm Git operation"><h3>Confirm {pending.action}</h3>
        {pending.token !== state?.token ? <p role="alert">Repository changed. Cancel and review the refreshed status.</p> : <>
          <p>Current checkout <strong>{state.branch}</strong> · {pending.target || pending.path}</p>
          {['stage','unstage'].includes(pending.action) && <p>This replaces the current index entry for {pending.path}.</p>}
          {pending.action === 'commit' && <p>Staged files · {staged.map(c => c.path).join(', ') || 'Merge resolution'}</p>}
          {pending.action === 'push' && <p>Update {pending.target}/{state.branch} from the current checkout.</p>}
          {pending.action === 'pull' && <p>Fetch and merge {pending.target}/{state.branch} into {state.branch}.</p>}
          {pending.action === 'merge' && <p>Merge {pending.target} into {state.branch}.</p>}
          {pending.action === 'switch' && <p>Check out {pending.target} in this working tree.</p>}
          {['switch','merge','pull'].includes(pending.action) && !!state.changes.length &&
            <p>{state.changes.length} paths have local changes. Git may require you to resolve or commit them first.</p>}
          <button onClick={() => void apply(pending, true)}>Confirm {pending.action}</button>
        </>}
        <button onClick={() => setPending(undefined)}>Cancel</button></section>}
    <fieldset className="git-workspace" disabled={!state || !!state.reason || busy || !!pending}>
      <legend>{state?.detached ? 'Detached HEAD' : state?.branch || 'Repository'}</legend>
      <div className="git-columns">
        <div>
          <section><h3>Repository</h3>
            <p>Current checkout · <code>{state?.branch || 'Unavailable'}</code></p>
            {feature && <p>{feature.name} · Associated branch · <code>{feature.branch || 'Unassigned'}</code>{' '}
              <button onClick={editFeature}>Edit association</button></p>}
            {state?.detached && <p>HEAD is detached. Create a branch here and switch to it to keep commits and sync with a remote.</p>}
          </section>
          <section><h3>Working tree</h3>
            {state && !state.reason && !state.changes.length && <p>Working tree clean</p>}
            {conflicts && <p role="status">Resolve the conflicted files on disk, stage each resolution and commit.</p>}
            {state?.merging && !conflicts && <p role="status">Conflicts resolved. Commit to finish the merge.</p>}
            {state && <ChangedPaths changes={state.changes} file={file} pick={setFile} />}
            <label>Commit message<textarea rows={2} value={summary} onChange={e => setSummary(e.target.value)} /></label>
            <button disabled={!summary.trim() || (!staged.length && !state?.merging) || conflicts}
              onClick={() => request('commit', summary)}>Commit staged files</button>
          </section>
          <section><h3>Branches</h3>
            <label>New branch name<input value={newBranch} onChange={e => setNewBranch(e.target.value)} /></label>
            <button disabled={!newBranch.trim() || !state?.history.length} onClick={() => request('create', newBranch)}>Create branch</button>
            <label>Local branch<select value={selectedBranch} onChange={e => setBranch(e.target.value)}>
              {state?.branches.map(b => <option key={b}>{b}</option>)}</select></label>
            <button disabled={!selectedBranch || selectedBranch === state?.branch} onClick={() => request('switch', selectedBranch)}>Switch branch</button>
            <button disabled={!selectedBranch || selectedBranch === state?.branch || conflicts} onClick={() => request('merge', selectedBranch)}>Merge into current branch</button>
          </section>
          <section><h3>Remotes</h3>
            <label>Remote<select value={selectedRemote} onChange={e => setRemote(e.target.value)}>
              {state?.remotes.map(r => <option key={r}>{r}</option>)}</select></label>
            {state && !state.reason && !selectedRemote && <p>No configured remotes. Add a remote with host Git to enable synchronization.</p>}
            {['fetch','pull','push'].map(a => <button key={a} disabled={!selectedRemote || (a !== 'fetch' && !canSync)}
              onClick={() => request(a, selectedRemote)}>{a[0].toUpperCase() + a.slice(1)}</button>)}
          </section>
        </div>
        <div>
          {state && change ? <GitComparison key={change.path} base={base} state={state} change={change}>
            <button disabled={change.worktree === ' '} onClick={() => request('stage')}>Stage file</button>
            <button disabled={['?',' '].includes(change.index)} onClick={() => request('unstage')}>Unstage file</button>
          </GitComparison> : <section><h3>File diff</h3><p>Select a changed path to inspect its diff.</p></section>}
          <section><h3>Recent commits</h3>
            {state && !state.reason && !state.history.length && <p>No commits yet.</p>}
            <ul>{state?.history.map(c => <li key={c.hash}><code>{c.hash.slice(0,8)}</code> {c.title}</li>)}</ul>
          </section>
        </div>
      </div>
    </fieldset>
  </section>
}
