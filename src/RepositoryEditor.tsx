import { memo, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { Save } from 'lucide-react'
import { api, ApiError, message, type DocumentVersion } from './api'

export type RepositoryVersion = DocumentVersion & { readOnly?: string }
type Draft = { base: DocumentVersion; text: string }

// Like document drafts, edits live only in this tab. The URL includes both
// the registered project ID and the complete relative path.
const drafts = new Map<string, Draft>()
export const repositoryDraft = (url: string) => drafts.get(url)
// A save may finish after the user has switched away and reopened the file.
const listeners = new Set<() => void>()
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
window.addEventListener('beforeunload', event => {
  if (drafts.size) {
    event.preventDefault()
    event.returnValue = ''
  }
})

// React text nodes only. Nothing in a source file becomes markup or a link.
function tokens(line: string) {
  const pattern = /(\/\/.*)|('[^']*'|"[^"]*")|(\b(?:import|from|export|return|await|if|else|for|of|try|catch|throw|class|interface|type)\b)|(\b(?:const|let|new|true|false|null|function|async|\d+)\b)|(\b\w+(?=\())/g
  const parts = []
  let start = 0
  for (const match of line.matchAll(pattern)) {
    const kind = ['comment','string','keyword','value','call'][match.slice(1).findIndex(Boolean)]
    parts.push(line.slice(start, match.index), <span key={match.index} className={'repo-' + kind}>{match[0]}</span>)
    start = match.index + match[0].length
  }
  parts.push(line.slice(start))
  return parts
}

const Line = memo(function Line({ line, number, color }: { line: string; number: number; color: boolean }) {
  return <span className="repo-line" data-number={number}>
    {color && line.length < 2000 ? tokens(line) : line}
  </span>
})

function Source({ path, text, wrap, readOnly, compare, change, save }: {
  path: string
  text: string
  wrap: boolean
  readOnly: boolean
  compare: boolean
  change(value: string): void
  save(): void
}) {
  const input = useRef<HTMLTextAreaElement>(null)
  const mirror = useRef<HTMLPreElement>(null)
  const [first, setFirst] = useState(0)
  const count = useMemo(() => {
    let n = 1
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') n++
    return n
  }, [text])
  const large = count > 10000
  const wrapped = wrap && !large
  const lines = useMemo(() => {
    if (large) return null
    const color = text.length < 100000 && /\.(?:[cm]?[jt]sx?|json)$/i.test(path)
    return text.split('\n').map((line, index) =>
      <Line key={index} line={line} number={index+1} color={color} />)
  }, [large, text, path])

  // The native field owns the caret, selection, clipboard and scrolling.
  // Match its inner width, excluding the OS scrollbar, for wrapped lines.
  function align() {
    const field = input.current!
    const layer = mirror.current!
    layer.style.width = wrapped ? field.clientWidth + 'px' : 'max-content'
    layer.style.transform = 'translate(' + -field.scrollLeft + 'px,' + -field.scrollTop + 'px)'
    if (large) setFirst(Math.floor(field.scrollTop / 22))
  }
  useLayoutEffect(() => {
    align()
    const observer = new ResizeObserver(align)
    observer.observe(input.current!)
    return () => observer.disconnect()
  }, [wrapped, large])

  return <div className={'repo-surface' + (wrapped ? ' repo-wrap' : '') + (large ? ' repo-large' : '')}>
    <pre ref={mirror} aria-hidden="true">
      {large ? <span className="repo-gutter" style={{ top: 10 + first * 22 }}
        data-number={Array.from({ length: Math.min(180, count-first) }, (_,i) => first + i + 1).join('\n')} /> : lines}
    </pre>
    <textarea ref={input} className="repo-source" aria-label={compare ? 'Disk version' : 'File contents'}
      spellCheck={false} autoCapitalize="off" autoCorrect="off" wrap={wrapped ? 'soft' : 'off'}
      readOnly={readOnly} value={text} onScroll={align} onChange={event => change(event.target.value)}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
          event.preventDefault()
          save()
        }
      }} />
  </div>
}

export function RepositoryEditor({ url, path, disk, readError, wrap, onSaved, refresh }: {
  url: string
  path: string
  disk?: RepositoryVersion & { count: number }
  readError: string
  wrap: boolean
  onSaved(version: RepositoryVersion): void
  refresh(): void
}) {
  const draft = useSyncExternalStore(subscribe, () => repositoryDraft(url))
  const [reviewing, setReviewing] = useState('')
  const [saving, setSaving] = useState(false)
  const [savedRevision, setSavedRevision] = useState('')
  const [error, setError] = useState('')
  const conflict = draft && disk && disk.revision !== draft.base.revision
  const compare = !!conflict && reviewing === disk?.revision
  const canSave = !!draft && !!disk && !disk.readOnly && !saving && !conflict

  function change(next?: Draft) {
    if (next && next.text === next.base.content) next = undefined
    if (next) drafts.set(url, next)
    else drafts.delete(url)
    for (const listener of listeners) listener()
    setReviewing('')
    setSavedRevision('')
    setError('')
  }

  async function save() {
    if (!canSave || !draft) return
    setSaving(true)
    setError('')
    try {
      const saved = await api<RepositoryVersion>(url, 'PUT', { content: draft.text, revision: draft.base.revision })
      if (drafts.get(url) === draft) change()
      setSavedRevision(saved.revision)
      onSaved(saved)
    } catch (e) {
      setError(message(e))
      if (e instanceof ApiError && e.status === 409) refresh()
    } finally { setSaving(false) }
  }

  const status = compare ? 'Disk version · Read-only' : draft ? 'Unsaved changes' :
    savedRevision === disk?.revision ? 'Saved' : disk ?
      `${disk.count.toLocaleString()} ${disk.count === 1 ? 'line' : 'lines'} · UTF-8` : ''

  return <>
    {conflict && disk && draft ? <div className="repo-conflict">
      <p role="alert">The file changed on disk. Review the saved version before saving your draft.</p>
      <button onClick={() => setReviewing(compare ? '' : disk.revision)}>{compare ? 'Show my draft' : 'View disk version'}</button>
      {compare && !disk.readOnly && <button onClick={() => change({ base: disk, text: draft.text })}>
        Keep draft against this version</button>}
    </div> : (error || readError || disk?.readOnly) && <p className="repo-note" role="alert">
      {readError || error || disk?.readOnly}{draft && ' Your draft is still available.'}
    </p>}
    <Source path={path} text={compare ? disk!.content : draft?.text ?? disk?.content ?? ''} wrap={wrap}
      readOnly={!disk || !!disk.readOnly || saving || compare} compare={compare} save={save}
      change={text => change({ base: draft?.base ?? disk!, text })} />
    <div className="repo-footer">
      <small role="status">{status}</small>
      {draft && <button disabled={saving} onClick={() => { change(); if (!disk) refresh() }}>Discard changes</button>}
      {disk && !disk.readOnly && <button className="primary" disabled={!canSave}
        title="Save changes (Ctrl+S or ⌘S)" onClick={save}><Save />{saving ? 'Saving…' : 'Save changes'}</button>}
    </div>
  </>
}
