import { useEffect, useRef, useState, type ReactNode } from 'react'
import { FileText, Pencil, Save } from 'lucide-react'
import { api, ApiError, message, projectApi, type DocumentVersion } from './api'

import { Dialog } from './Dialog'
import { DocumentReview } from './DocumentReview'

import { taskLine } from './document-reader'
import type { TaskThreads } from './task-threads'

type Draft = { base: DocumentVersion; text: string }
const drafts = new Map<string, Draft>()
export function hasDocumentDraft(project: string, file: string) {
  return drafts.has(projectApi(project) + '/document?path=' + encodeURIComponent(file))
}
window.addEventListener('beforeunload', (event) => {
  if (drafts.size) {
    event.preventDefault()
    event.returnValue = ''
  }
})

export function DocumentPane({ id, file, scope, reviewMenu, reviewTarget, changed, opened, threads }: { id: string; file: string; scope: string; reviewTarget?: { file: string }; threads?: TaskThreads
  reviewMenu: ReactNode; changed(): void; opened(chat: string, scope: string, turn: string): void }) {
  const url = projectApi(id) + '/document?path=' + encodeURIComponent(file)
  const remembered = drafts.get(url)
  const [disk, setDisk] = useState<DocumentVersion | null>(
    remembered?.base ?? null,
  )
  const [draft, setDraft] = useState<Draft | undefined>(remembered)
  const [editing, setEditing] = useState(false)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [compare, setCompare] = useState(false)
  const generation = useRef(0)
  const conflict =
    !!draft && (missing || disk?.revision !== draft.base.revision)

  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function refresh() {
      const seq = generation.current
      try {
        const current = await api<DocumentVersion>(url)
        if (alive && seq === generation.current) {
          setDisk(prev => prev?.revision === current.revision ? prev : current)
          setMissing(false)
          setError('')
        }
      } catch (e) {
        if (alive && seq === generation.current) {
          if (e instanceof ApiError && e.status === 404) {
            setMissing(true)
            setDisk(null)
          } else setError(message(e))
        }
      } finally {
        if (alive) timer = setTimeout(refresh, 1800)
      }
    }
    void refresh()
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [url])

  function change(next: Draft | undefined) {
    if (next) drafts.set(url, next)
    else drafts.delete(url)
    setDraft(next)
  }
  async function save() {
    if (!draft || saving) return
    setSaving(true)
    generation.current++
    try {
      const saved = await api<DocumentVersion>(url, 'PUT', {
        content: draft.text,
        revision: missing ? null : draft.base.revision,
      })
      generation.current++
      setDisk(saved)
      setMissing(false)
      change(undefined)
      setEditing(false)
      setCompare(false)
      setError('')
      changed()
    } catch (e) {
      setError(message(e))
    } finally {
      setSaving(false)
    }
  }
  async function toggleTask(line: number) {
    if (!disk || draft || saving || missing) return
    const lines = disk.content.split(/(\r\n|\n|\r)/)
    const index = line * 2
    const marker = /\.sdd$/i.test(file) ? /^(\s*(?:[-+*]\s+)?\[)([ xX])(\]\s+)/ : taskLine
    if (!marker.test(lines[index] ?? '')) return
    lines[index] = lines[index].replace(marker, (_, prefix, mark, suffix) =>
      prefix + (mark === ' ' ? 'x' : ' ') + suffix)
    setSaving(true)
    generation.current++
    try {
      const saved = await api<DocumentVersion>(url, 'PUT', { content: lines.join(''), revision: disk.revision })
      generation.current++
      setDisk(saved)
      setError('')
      changed()
    } catch (e) { setError(message(e)) }
    finally { setSaving(false) }
  }
  const text = draft?.text ?? disk?.content ?? ''
  const editFile = <button className="icon-btn edit-file" title="Edit file" aria-label="Edit file"
    disabled={saving} onClick={() => setEditing(true)}><Pencil size={14} /></button>
  return <>
    <div className="document-bar">
      <div className="path"><FileText size={14} /><span title={file}>{file}</span></div>
      {reviewMenu}
      {disk && editFile}
    </div>
    {error && !editing && <p role="alert" className="warning">{error}</p>}
    {missing && <p className="warning">The file was moved or deleted on disk.</p>}
    {draft && !editing && <div className="draft-notice" role="status">
      {conflict ? 'Your draft has been kept.' : 'Unsaved draft'}
      <button onClick={() => setEditing(true)}>Resume draft</button>
    </div>}
    {disk ? <DocumentReview project={id} file={file} disk={disk} scope={scope} changed={changed} opened={opened}
      reviewTarget={reviewTarget} hasDraft={!!draft} threads={threads}
      editTasks={!saving && !missing && !draft} toggleTask={toggleTask} /> :
      !missing && <p className="muted inset">Loading document…</p>}
    {editing && <Dialog title="Edit file" close={() => setEditing(false)}>
      <code>{file}</code>
      {error && <p role="alert" className="warning">{error}</p>}
      {conflict && (
        <div className="notice" role="status">
          <strong>Your draft has been kept.</strong>
          {disk && (
            <>
              <p>The file changed on disk while you were editing.</p>
              <button onClick={() => setCompare(!compare)}>
                {compare ? 'Hide disk version' : 'View disk version'}
              </button>
              {compare && (
                <>
                  <pre>{disk.content}</pre>
                  <button
                    onClick={() => {
                      change({ base: disk, text })
                      setCompare(false)
                    }}
                  >
                    Keep draft against this version
                  </button>
                </>
              )}
            </>
          )}
          <button
            onClick={() => {
              change(undefined)
              setCompare(false)
              setEditing(false)
            }}
          >
            Discard draft
          </button>
        </div>
      )}
      <div className="editor">
        <label htmlFor="source">
          Document source
        </label>
        <textarea
          id="source"
          spellCheck={false}
          value={text}
          disabled={saving || (!disk && !draft)}
          onChange={(event) => {
            const base = draft?.base ?? disk
            if (!base) return
            const value = base.content.includes('\r\n')
              ? event.target.value.replace(/\r?\n/g, '\r\n')
              : event.target.value
            change(value === base.content ? undefined : { text: value, base })
          }}
        />
        <div className="editor-tools">
          {draft && !conflict && <button disabled={saving} onClick={() => { change(undefined); setEditing(false) }}>Discard draft</button>}
          <button className="primary" disabled={!draft || saving || (conflict && !missing)} onClick={save}>
            <Save />
            {missing ? 'Recreate file from draft' : 'Save changes'}
          </button>
        </div>
      </div>
    </Dialog>}
  </>
}
