import fs from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { gitNeedsConfirmation, type GitChange, type GitState } from '../shared/git.ts'
import { findTool } from './environment.ts'
import { localExecution } from './execution.ts'
import { RequestError } from './repository.ts'
import type { WorkspaceStore } from './store.ts'

const lines = (value: string) => value.trimEnd().split('\n').filter(Boolean)
function repository(store: WorkspaceStore, id: string) {
  const root = String(store.project(id).root), paths = store.toolPaths()
  const run = (args: string[], started?: (pid: number) => void, acceptedExitCodes?: number[]) =>
    localExecution.runTool(root, paths, 'git', args, 120000, started, undefined, {
      GIT_OPTIONAL_LOCKS: '0',
      GIT_CEILING_DIRECTORIES: path.dirname(root),
      GIT_ALLOW_PROTOCOL: (process.env.GIT_ALLOW_PROTOCOL ?? 'file:ssh:https').split(':').filter(p => ['file','ssh','https'].includes(p)).join(':'),
    }, acceptedExitCodes)
  return { root, paths, run }
}

export async function gitState(store: WorkspaceStore, id: string): Promise<GitState> {
  const { root, paths, run } = repository(store,id)
  const state: GitState = { reason: '', branch: '', merging: false, detached: false, branches: [], remotes: [], changes: [], history: [], token: '' }
  if (!findTool('git', paths)) return { ...state, reason: 'Git is unavailable. Configure its executable in System health. Local documents remain editable.' }
  if (!fs.existsSync(path.join(root,'.git'))) return { ...state, reason: 'Open the root of a Git working tree to manage it.' }
  const topLevel = (await run(['rev-parse','--show-toplevel'])).replace(/\r?\n$/, '')
  if (path.relative(root, fs.realpathSync.native(topLevel)) !== '')
    return { ...state, reason: 'Register the Git working-tree root to manage this repository.' }
  const [status, refs, remotes, remoteUrls, current, index, mergeHead] = await Promise.all([
    run(['status','--porcelain=v1','--no-renames','-z','--untracked-files=all']),
    run(['for-each-ref','--format=%(objectname) %(refname)','refs/heads','refs/remotes']),
    run(['remote']), run(['remote','-v']),
    run(['symbolic-ref','--quiet','HEAD'], undefined, [1]),
    run(['diff','--cached','--raw','--no-abbrev','-z','--no-ext-diff']),
    run(['rev-parse','--verify','--quiet','MERGE_HEAD'], undefined, [1]),
  ])
  state.detached = !current.trim()
  state.branch = state.detached ? 'HEAD' : current.trim().replace(/^refs\/heads\//, '')
  state.merging = !!mergeHead.trim()
  state.remotes = lines(remotes)
  state.branches = lines(refs).flatMap(line => line.includes(' refs/heads/') ? [line.split(' refs/heads/')[1]] : [])
  state.changes = status.split('\0').filter(Boolean).map(row => ({
    index: row[0], worktree: row[1], path: row.slice(3), conflicted: ['DD','AU','UD','UA','DU','AA','UU'].includes(row.slice(0,2)),
  }))
  if (state.detached || state.branches.includes(state.branch)) {
    const commits = (await run(['log','-30','--format=%H%x00%s','HEAD'])).trimEnd()
    state.history = lines(commits).map(line => { const [hash,title] = line.split('\0'); return { hash,title } })
  }
  const stamps = state.changes.map(change => {
    const stat = fs.lstatSync(path.join(root,change.path),{ throwIfNoEntry:false,bigint:true })
    return stat ? [String(stat.ctimeNs),String(stat.mtimeNs),String(stat.size)] : null
  })
  state.token = createHash('sha256').update(JSON.stringify([root,findTool('git',paths),status,refs,remoteUrls,current,index,mergeHead,stamps,state.history[0]])).digest('hex')
  return state
}

function selected(state: GitState, file: unknown): GitChange {
  if (typeof file !== 'string' || !file || path.isAbsolute(file) || file.split('/').some(part => part === '..' || part === '.') || file.includes('\0'))
    throw new RequestError(400, 'Choose a project-relative path.')
  const change = state.changes.find(c => c.path === file)
  if (!change) throw new RequestError(409,'The selected path changed. Refresh Git status.')
  return change
}
export async function gitDiff(store: WorkspaceStore,id: string,file: string,staged: boolean,token?: string | null) {
  const state = await gitState(store,id)
  if (state.reason || (token && state.token !== token)) throw new RequestError(409,state.reason || 'Repository changed. Refresh Git status.')
  const change = selected(state,file)
  const {run,root} = repository(store,id)
  const diffArgs = ['diff','--no-color','--no-ext-diff','--no-textconv','--no-renames']
  if (change.index === '?' && !staged) {
    const target = path.join(root,file)
    const stat = fs.lstatSync(target)
    if (!stat.isFile() || stat.size > 1024*1024 || path.relative(target,fs.realpathSync.native(target)) !== '')
      return 'Preview unavailable for a linked, non-regular or large file.'
    // With --no-index Git returns 1 for a successful comparison with differences.
    return run([...diffArgs,'--no-index','--','/dev/null',file], undefined, [1])
  }
  return run([...diffArgs,...(staged ? ['--cached'] : []),'--',file])
}

export async function gitAction(store: WorkspaceStore,id: string,data: Record<string,unknown>) {
  const {run} = repository(store,id)
  store.transaction(() => {
    store.assertIdle(id)
    store.db.prepare('INSERT INTO framework_setup(project,owner) VALUES(?,?)').run(id,process.pid)
  })
  try {
    const state = await gitState(store,id)
    if (state.reason || data.token !== state.token) throw new RequestError(409,state.reason || 'Repository changed. Review the refreshed status and try again.')
    const action = String(data.action), target = String(data.target ?? '')
    if (gitNeedsConfirmation(action,state.changes.find(c => c.path === data.path)) && data.confirmed !== true)
      throw new RequestError(409,'Confirm the Git operation first.')
    let args: string[]
    if (action === 'stage' || action === 'unstage') {
      const {path:file} = selected(state,data.path)
      args = action === 'stage' ? ['add','--',file] : state.history.length ? ['restore','--staged','--',file] : ['rm','--cached','-f','--',file]
    } else if (action === 'commit') {
      if (!target.trim() || target.length > 4000) throw new RequestError(400,'Enter a commit message of up to 4000 characters.')
      args = ['commit','-m',target]
    } else {
      if (!target || target.startsWith('-') || /[\x00-\x20\x7f]/.test(target)) throw new RequestError(400,'Choose a valid branch or remote.')
      if (action === 'create') {
        await run(['check-ref-format','refs/heads/'+target])
        args = ['branch',target,'HEAD']
      } else if (action === 'switch' || action === 'merge') {
        if (!state.branches.includes(target)) throw new RequestError(409,'Choose an existing local branch.')
        args = action === 'switch' ? ['switch','--',target] : ['merge','--no-edit','--','refs/heads/'+target]
      } else {
        if (!['fetch','pull','push'].includes(action) || !state.remotes.includes(target)) throw new RequestError(400,'Select a configured Git remote.')
        if (action !== 'fetch' && (state.detached || !state.history.length)) throw new RequestError(409,'Check out a local branch with a commit first.')
        const ref = 'refs/heads/' + state.branch
        if (action === 'push' && (await run(['remote','get-url','--push','--all',target])).trim().split('\n').length !== 1)
          throw new RequestError(409,'Use host Git for a remote with multiple push destinations.')
        args = action === 'fetch' ? ['fetch','--',target] : action === 'pull' ? ['pull','--no-rebase','--no-edit','--',target,ref] :
          ['-c','remote.'+target+'.mirror=false','push','--no-follow-tags','--recurse-submodules=no','--',target,ref+':'+ref]
      }
    }
    try {
      await run(args, pid => { store.db.prepare('UPDATE framework_setup SET worker_pid=? WHERE project=?').run(pid,id) })
    } catch (e) {
      if (action === 'merge' || action === 'pull') {
        const result = await gitState(store,id)
        if (result.changes.some(c => c.conflicted)) throw new RequestError(409,'Merge conflicts need attention. Resolve the listed files, stage them and commit.')
      }
      if (['switch','merge'].includes(action) && state.changes.length)
        throw new RequestError(409,'Git '+action+' failed with local changes present. Resolve conflicts or commit your work, then retry.')
      if (['push','fetch','pull'].includes(action)) {
        const dirty = action === 'pull' && state.changes.length ? ' Commit local changes that would be overwritten.' : ''
        throw new RequestError(422,'Git '+action+' failed. Verify access to '+target+' with your host credential helper or SSH key and check the remote branch history before retrying.' + dirty)
      }
      throw e
    }
    return await gitState(store,id)
  } finally { store.db.prepare('DELETE FROM framework_setup WHERE project=?').run(id) }
}
