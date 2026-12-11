import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, Check, Code2, FileText, Pencil, Save } from 'lucide-react'
import { api, ApiError, message, projectApi, type DocumentVersion } from './api'

import { structuredSections } from '../shared/specification'
import { DocumentReview } from './DocumentReview'

import { renderDocument, taskLine } from './document-reader'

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

export function DocumentPane({ id, file, scope, reviewTarget, changed, opened }: { id: string; file: string; scope: string; reviewTarget?: { file: string }
  changed(): void; opened(chat: string, scope: string, turn: string): void }) {
  const url = projectApi(id) + '/document?path=' + encodeURIComponent(file)
  const remembered = drafts.get(url)
  const [disk, setDisk] = useState<DocumentVersion | null>(
    remembered?.base ?? null,
  )
  const [draft, setDraft] = useState<Draft | undefined>(remembered)
  const [editing, setEditing] = useState(!!remembered)
  const [outline, setOutline] = useState(false)
  const [reviewing, setReviewing] = useState(false)
  const [missing, setMissing] = useState(false)
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [compare, setCompare] = useState(false)
  const generation = useRef(0)
  const conflict =
    !!draft && (missing || disk?.revision !== draft.base.revision)

  useEffect(() => {
    if (reviewTarget && !draft) { setReviewing(true); setEditing(false); setOutline(false) }
  }, [reviewTarget])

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
  const groups = useMemo(() => structuredSections(text, /\.sdd$/i.test(file)), [text, file])
  const liveReader = !!disk && !draft && !editing
  return (
    <>
      <div className="path">
        <FileText size={14} />
        <span>{file}</span>
      </div>
      <div className="doc-actions">
        <button
          className={!editing && !outline && !reviewing ? 'selected-view' : ''}
          onClick={() => { setOutline(false); setEditing(false); setReviewing(false) }}
        >
          <BookOpen />
          Preview
        </button>
        <button
          className={editing ? 'selected-view' : ''}
          onClick={() => { setEditing(true); setReviewing(false) }}
        >
          <Code2 />
          Edit source
        </button>
        {!!groups.length && !draft && <button className={outline && !editing && !reviewing ? 'selected-view' : ''} onClick={() => { setOutline(true); setEditing(false); setReviewing(false) }}>Structured view</button>}
        <button className={reviewing ? 'selected-view' : ''} disabled={!disk || !!draft || saving}
          title={draft ? 'Save or discard your draft to review the disk revision' : undefined}
          onClick={() => { setReviewing(true); setEditing(false); setOutline(false) }}>Review</button>
      </div>
      {error && (
        <p role="alert" className="warning">
          {error}
        </p>
      )}
      {missing && (
        <p className="warning">The file was moved or deleted on disk.</p>
      )}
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
                      setEditing(true)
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
      {liveReader && disk ? <DocumentReview project={id} file={file} disk={disk} scope={scope} changed={changed} opened={opened}
        reviewing={reviewing} showOutline={outline} editTasks={!saving && !missing} toggleTask={toggleTask} /> : editing ? (
        <div className="editor">
          <label htmlFor="source">
            <Pencil size={13} />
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
          <button
            className="primary"
            disabled={!draft || saving || (conflict && !missing)}
            onClick={save}
          >
            <Save />
            {missing ? 'Recreate file from draft' : 'Save changes'}
          </button>
        </div>
      ) : disk || draft ? (
        <div className="doc-body">
          {renderDocument(text, /\.sdd$/i.test(file), false).blocks.map(b =>
            <article className="markdown" key={b.start} dangerouslySetInnerHTML={{ __html: b.html }} />)}
        </div>
      ) : (
        !missing && <p className="muted inset">Loading document…</p>
      )}
      {!liveReader && <footer className="doc-footer">
        <Check size={13} />
        {draft
          ? 'Unsaved draft'
          : missing
            ? 'File missing'
            : disk
              ? 'On disk'
              : 'Loading'}
      </footer>}
    </>
  )
}
