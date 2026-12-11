import { memo, useEffect, useMemo, useRef, useState } from 'react'
import type { CommentKind, DocumentReview as Review, ReviewComment } from '../shared/review'
import { revisionDiff } from '../shared/revision-diff'
import { lineOffsets } from '../shared/specification'
import { api, message, projectApi, type DocumentVersion } from './api'
import { renderDocument, renderedPassage, type Passage } from './document-reader'

type Props = { project: string; file: string; disk: DocumentVersion; scope: string; changed(): void
  reviewing: boolean; showOutline: boolean; editTasks: boolean; toggleTask(line: number): void
  opened(chat: string, scope: string, turn: string): void }

function Comparison({ url, disk, review }: { url: string; disk: DocumentVersion; review: Review }) {
  const [choice, choose] = useState('')
  const [prior, setPrior] = useState<DocumentVersion>()
  const [error, setError] = useState('')
  const older = review.history.filter(h => h.revision !== disk.revision)
  const revision = older.find(h => h.revision === choice)?.revision ??
    older.find(h => h.revision === review.baseline)?.revision ?? older[0]?.revision
  useEffect(() => {
    let alive = true
    setError('')
    if (revision) api<DocumentVersion>(url + '&revision=' + revision).then(v => { if (alive) setPrior(v) })
      .catch(e => { if (alive) setError(message(e)) })
    return () => { alive = false }
  }, [url, revision])
  const changes = useMemo(() => prior?.revision === revision && prior ? revisionDiff(prior.content, disk.content) : [], [prior, revision, disk.content])
  return <details className="review-history">
    <summary>Revision history and changes ({review.history.length})</summary>
    <ol>{review.history.map((h,i) => <li key={h.sequence}><code>{h.revision.slice(0,10)}</code> · {new Date(h.observed).toLocaleString()}
      {!i && ' · Current'}{h.approved && <span> · Approved {new Date(h.approved).toLocaleString()}</span>}</li>)}</ol>
    {revision && <><label>Baseline revision<select value={revision} onChange={e => choose(e.target.value)}>
      {older.map(h => <option key={h.sequence} value={h.revision}>{h.revision.slice(0,10)} · {new Date(h.observed).toLocaleString()}</option>)}
    </select></label><p>Current revision · <code>{disk.revision.slice(0,10)}</code></p>
      {error ? <p role="alert">{error}</p> : prior?.revision !== revision ? <p>Loading comparison…</p> :
        <pre aria-label="Revision diff">{changes.map((row,i) =>
          <span key={i} className={'diff-' + row.kind}>{row.text}</span>)}</pre>}
    </>}
  </details>
}

function Thread({ comment: c, ready, change }: { comment: ReviewComment; ready: boolean; change(): void }) {
  return <details className="review-comment">
    <summary>{c.kind} · {c.status} · line {c.line} <code>{c.revision.slice(0,10)}</code></summary>
    <p>{c.body}</p><blockquote>{c.excerpt}</blockquote>
    <details><summary>Original context</summary><pre>{c.before}<mark>{c.excerpt}</mark>{c.after}</pre></details>
    {c.position === null && <small>Anchor is outdated in this revision.</small>}
    <button disabled={!ready} onClick={change}>{c.status === 'Resolved' ? 'Reopen' : 'Resolve'}</button>
  </details>
}

const PassageText = memo(function PassageText({ html }: { html: string }) {
  return <article className="markdown" dangerouslySetInnerHTML={{ __html: html }} />
})

export function DocumentReview({ project, file, disk, scope, changed, opened, reviewing, showOutline, editTasks, toggleTask }: Props) {
  const url = projectApi(project) + '/review?path=' + encodeURIComponent(file)
  const [review, setReview] = useState<Review>()
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [selected, select] = useState<(Passage & { revision: string })>()
  const [fallback, setFallback] = useState(false)
  const [line, setLine] = useState('1')
  const [body, setBody] = useState('')
  const [kind, setKind] = useState<CommentKind>('Change request')
  const [preview, setPreview] = useState<Review>()
  const dialog = useRef<HTMLDialogElement>(null)
  const reader = useRef<HTMLDivElement>(null)
  const commentField = useRef<HTMLTextAreaElement>(null)
  const [refresh, reload] = useState(0)
  const offsets = useMemo(() => lineOffsets(disk.content), [disk.content])
  const { blocks, done, tasks } = useMemo(() => renderDocument(disk.content, /\.sdd$/i.test(file), editTasks), [disk.content, file, editTasks])
  const selection = selected?.revision === disk.revision ? selected : undefined
  const current = review?.revision === disk.revision ? review : undefined
  const ready = !!current && !readError && !busy
  const outstanding = current?.comments.filter(c => c.status !== 'Resolved') ?? []
  useEffect(() => {
    let alive = true
    let timer: ReturnType<typeof setTimeout>
    async function poll() {
      try {
        const next = await api<Review>(url)
        if (alive) {
          setReview(prev => {
            if (prev && prev.version > next.version) return prev
            if (prev?.version === next.version && prev.feedback?.status === next.feedback?.status &&
              prev.feedback?.detail === next.feedback?.detail) return prev
            return next
          })
          setReadError('')
        }
      } catch (e) { if (alive) setReadError(message(e)) }
      finally { if (alive) timer = setTimeout(poll, 1800) }
    }
    void poll()
    return () => { alive = false; clearTimeout(timer) }
  }, [url,disk.revision,refresh])
  useEffect(() => { if (preview) dialog.current?.showModal() }, [preview])

  function pick(span?: Passage) {
    setFallback(!span)
    select(span && { ...span, revision: disk.revision })
  }
  function selectPassage() {
    const selection = window.getSelection()
    if (!reader.current || !selection?.rangeCount || selection.isCollapsed) return
    const range = selection.getRangeAt(0)
    // Comments and controls between passages are outside the repository file.
    if (!reader.current.contains(range.commonAncestorContainer)) return
    if ([...reader.current.querySelectorAll('.inline-threads')].some(el => range.intersectsNode(el))) return pick()
    pick(renderedPassage(reader.current, range))
  }
  async function act(operation: string, extra: Record<string,unknown> = {}) {
    if (!ready || !current) return
    const head = operation === 'submit' ? preview : current
    if (!head || head.version !== current.version) return
    setBusy(true); setError('')
    try {
      const data = { operation, version: head.version, revision: head.revision, ...extra }
      if (operation === 'submit') {
        const chat = localStorage.getItem('chat:' + project + ':' + scope)
        const result = await api<{ chat: string; scope: string; turn: string }>(url, 'POST', { ...data, scope, chat })
        opened(result.chat, result.scope, result.turn)
      } else {
        setReview(await api<Review>(url, 'POST', data))
        if (operation === 'comment') { setBody(''); select(undefined); setFallback(false) }
      }
      changed()
    } catch (e) { setError(message(e)) }
    finally { setPreview(undefined); setBusy(false); reload(v => v+1) }
  }
  const thread = (c: ReviewComment) => <Thread key={c.id} comment={c} ready={ready} change={() =>
    void act(c.status === 'Resolved' ? 'reopen' : 'resolve', { id: c.id })} />
  const commentsByBlock = useMemo(() => {
    const groups = new Map<number, ReviewComment[]>()
    for (const c of current?.comments ?? []) {
      if (c.position === null) continue
      const block = blocks.find(b => b.start <= c.position! && c.position! + c.excerpt.length <= b.end)
      if (block) groups.set(block.start, [...(groups.get(block.start) ?? []), c])
    }
    return groups
  }, [blocks, current?.comments])
  useEffect(() => {
    if (!reader.current || !globalThis.CSS?.highlights || !current?.comments.length) return
    const highlights = new Highlight()
    for (const el of reader.current.querySelectorAll<HTMLElement>('[data-source-start]')) {
      const node = el.firstChild
      if (!node || node.nodeType !== Node.TEXT_NODE) continue
      const start = Number(el.dataset.sourceStart), length = node.textContent!.length
      for (const c of current.comments) {
        if (c.position === null || c.status === 'Resolved') continue
        const from = Math.max(0, c.position - start), to = Math.min(length, c.position + c.excerpt.length - start)
        if (to <= from) continue
        const range = new Range()
        range.setStart(node, from); range.setEnd(node, to)
        highlights.add(range)
      }
    }
    CSS.highlights.set('review-passages', highlights)
    return () => { CSS.highlights.delete('review-passages') }
  }, [blocks, current?.comments])
  const feedback = current?.feedback
  const failed = feedback && ['failed','cancelled','interrupted'].includes(feedback.status)
  return <><div className="doc-body document-review">
    {(error || readError) && <p role="alert" className="warning">{error || readError}</p>}
    {current && (reviewing || current.status !== 'Draft') && <header className="review-banner" data-status={current.status}>
      <strong>{current.status}</strong><span>{outstanding.length} unresolved · {disk.revision.slice(0,10)}</span>
    </header>}
    {feedback && <p className="feedback-state" role="status">{failed ? 'Feedback ' + feedback.status + '. ' + feedback.detail :
      current?.status === 'Revision pending' ? 'Waiting for the agent revision.' :
      current?.baseline !== current?.revision ? 'Revised file available.' : feedback.status === 'complete' ? 'Feedback turn completed.' : 'Feedback in progress.'}
      {' '}<button onClick={() => opened(feedback.chat, feedback.scope, feedback.turn)}>Open feedback turn</button></p>}
    {tasks > 0 && <p className="task-count">{done} of {tasks} tasks complete</p>}
    {showOutline && <label>Document outline<select value="" onChange={e => {
      reader.current?.querySelector('[data-passage="' + Number(e.target.value) + '"]')?.scrollIntoView({ block: 'nearest' })
    }}><option value="" disabled>Jump to section</option>{blocks.filter(b => b.title).map(b =>
      <option key={b.start} value={b.start}>{b.title}</option>)}</select></label>}
    <div aria-label="Rendered document" ref={reader} onMouseUp={selectPassage} onKeyUp={selectPassage} onTouchEnd={selectPassage}
      onClick={e => {
        if (e.target instanceof HTMLInputElement && e.target.dataset.taskLine !== undefined) {
          e.preventDefault(); toggleTask(Number(e.target.dataset.taskLine))
        }
      }}>
      {blocks.map(block => {
        const comments = commentsByBlock.get(block.start) ?? []
        return <section key={block.start} data-passage={block.start} className={['passage', /(?:user story\s+\d|\bUS-?\d)/i.test(block.title) && 'story',
          comments.some(c => c.status !== 'Resolved') && 'has-feedback'].filter(Boolean).join(' ')}>
          <PassageText html={block.html} />
          {!!comments.length && <div className="inline-threads"><small>{comments.length} {comments.length === 1 ? 'comment' : 'comments'}</small>{comments.map(thread)}</div>}
        </section>
      })}
    </div>
    {current && <>
      {(reviewing || selected || fallback) && <>
        <div className="review-actions">
          {current.status === 'Draft' && <button disabled={!ready} onClick={() => void act('request')}>Request review</button>}
          {['Draft','Approved','Awaiting review','Needs re-review'].includes(current.status) &&
            <button disabled={!ready} onClick={() => void act('begin')}>Begin review</button>}
        </div>
        <form onSubmit={e => { e.preventDefault(); if (selection) void act('comment', { start: selection.start, end: selection.end, body, kind }) }}>
          <h3>Add a comment</h3><p>{fallback ? 'This selection has no exact source range. Choose a line or section.' : 'Select a passage in the document or choose a source line or section.'}</p>
          <details><summary>View source line</summary><pre className="review-source">{offsets[Number(line)-1] !== undefined &&
            disk.content.slice(offsets[Number(line)-1], offsets[Number(line)])}</pre></details>
          <div className="review-actions"><label>Line<input type="number" min={1} max={offsets.length} value={line} onChange={e => setLine(e.target.value)} /></label>
            <button type="button" disabled={offsets[Number(line)-1] === undefined} onClick={() => {
              const i = Number(line)-1
              pick({ start: offsets[i], end: offsets[i+1] ?? disk.content.length })
            }}>Select line</button>
            <label>Section<select value="" onChange={e => {
              const i = Number(e.target.value), block = blocks[i]
              pick({ start: block.start, end: blocks.slice(i+1).find(b => b.level <= block.level)?.start ?? disk.content.length })
            }}><option value="" disabled>Select section</option>{blocks.map((b,i) => b.title && <option key={i} value={i}>{b.title}</option>)}</select></label></div>
          {selection && <blockquote>{disk.content.slice(selection.start,selection.end)}</blockquote>}
          {selected && !selection && <p className="warning">The revision changed. Select the passage again.</p>}
          <label>Comment type<select value={kind} onChange={e => setKind(e.target.value as CommentKind)}>
            {['Change request','Question','Inconsistency'].map(k => <option key={k}>{k}</option>)}</select></label>
          <label>Review comment<textarea ref={commentField} value={body} maxLength={32000} onChange={e => setBody(e.target.value)} /></label>
          <button disabled={!ready || !selection || selection.end <= selection.start || !body.trim()}>Add comment</button>
        </form>
      </>}
    </>}
    {!!review?.comments.length && <details className="all-comments"><summary>All comments ({review.comments.length})</summary>
      {review.comments.map(thread)}</details>}
    {current && <Comparison url={url} disk={disk} review={current} />}
  </div>
  <footer className="doc-footer review-footer"><span>{current ? outstanding.length + ' unresolved · ' + current.status : 'Loading review…'}</span>
    {(selection || fallback) && <button onClick={() => commentField.current?.focus()}>Comment on selection</button>}
    <button disabled={!ready || !!outstanding.length || current?.status === 'Approved' || feedback?.status === 'running'}
      onClick={() => void act('approve')}>Approve</button>
    <button className="primary" disabled={!ready || !outstanding.length || feedback?.status === 'running' || current?.status === 'Revision pending'}
      onClick={() => setPreview(current)}>Submit feedback to agent</button></footer>
  {preview && <dialog ref={dialog} aria-label="Feedback preview" onCancel={() => setPreview(undefined)}>
    <h2>Submit feedback to agent</h2><code>{file}</code><p>Revision · {preview.revision}</p>
    {preview.comments.filter(c => c.status !== 'Resolved').map(c => <article key={c.id} className="review-comment"><strong>{c.kind} · line {c.line}</strong>
      <blockquote>{c.excerpt}</blockquote><p>{c.body}</p><small>Original revision · {c.revision.slice(0,10)}</small></article>)}
    {current?.version !== preview.version && <p role="alert">The review changed. Open the preview again.</p>}
    <div className="editor-tools"><button disabled={busy} onClick={() => setPreview(undefined)}>Cancel</button>
      <button className="primary" disabled={!ready || current?.version !== preview.version} onClick={() => void act('submit')}>Send feedback</button></div>
  </dialog>}</>
}
