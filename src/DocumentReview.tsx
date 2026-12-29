import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, CircleCheck, CircleDashed, Info, MessageSquare, X } from 'lucide-react'
import type { CommentKind, DocumentReview as Review, ReviewComment } from '../shared/review'
import { revisionDiff } from '../shared/revision-diff'
import { lineOffsets } from '../shared/specification'
import { api, message, projectApi, type DocumentVersion } from './api'
import { markReviewPassages, renderDocument, renderedPassage, type Passage } from './document-reader'
import type { TaskThreads } from './task-threads'

type Props = { project: string; file: string; disk: DocumentVersion; scope: string; changed(): void
  threads?: TaskThreads
  reviewTarget?: { file: string }; hasDraft: boolean; editTasks: boolean; toggleTask(line: number): void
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

function Thread({ comment: c, ready, inline, change }: { comment: ReviewComment; ready: boolean; inline: boolean; change(): void }) {
  const resolved = c.status === 'Resolved'
  const action = <button disabled={!ready} onClick={change}>{resolved ? 'Reopen' : 'Resolve'}</button>
  const location = <>line {c.line} <code>{c.revision.slice(0,10)}</code></>
  if (inline) return <div className="review-comment" data-open={!resolved || undefined}>
    <div className="thread-heading"><MessageSquare /><strong>{c.status === 'Open' ? 'Unresolved' : c.status}</strong> · {c.kind}{action}</div>
    <p>{c.body}</p>
    <details><summary>Original context · {location}</summary><pre>{c.before}<mark>{c.excerpt}</mark>{c.after}</pre></details>
  </div>
  return <details className="review-comment">
    <summary>{c.kind} · {c.status} · {location}</summary>
    <p>{c.body}</p><blockquote>{c.excerpt}</blockquote>
    <details><summary>Original context</summary><pre>{c.before}<mark>{c.excerpt}</mark>{c.after}</pre></details>
    {c.position === null && <small>Anchor is outdated in this revision.</small>}
    {action}
  </details>
}

const PassageText = memo(function PassageText({ html }: { html: string }) {
  return <article className="markdown" dangerouslySetInnerHTML={{ __html: html }} />
})

export function DocumentReview({ project, file, disk, scope, changed, opened, reviewTarget, hasDraft, editTasks, toggleTask, threads }: Props) {
  const url = projectApi(project) + '/review?path=' + encodeURIComponent(file)
  const [review, setReview] = useState<Review>()
  const [error, setError] = useState('')
  const [readError, setReadError] = useState('')
  const [busy, setBusy] = useState(false)
  const [selected, select] = useState<(Passage & { revision: string })>()
  const [offer, setOffer] = useState<{ anchor: number; top: number; left: number; above: boolean
    span?: Passage; revision: string; range: Range }>()
  const [line, setLine] = useState('1')
  const [body, setBody] = useState('')
  const [kind, setKind] = useState<CommentKind>('Change request')
  const [preview, setPreview] = useState<Review>()
  const dialog = useRef<HTMLDialogElement>(null)
  const reader = useRef<HTMLDivElement>(null)
  const [composer, setComposer] = useState<{ anchor: number; scroll: number; range: Range }>()
  const form = useRef<HTMLFormElement>(null)
  const panel = useRef<HTMLDivElement>(null)
  const [discussion, setDiscussion] = useState<{ anchor: number; ids: string[]; trigger: HTMLElement
    revision: string; line: number; rect: DOMRect }>()
  const bodyRef = useRef<HTMLDivElement>(null)
  const [refresh, reload] = useState(0)
  const offsets = useMemo(() => lineOffsets(disk.content), [disk.content])
  const publish = threads?.publish
  const { blocks, done, tasks, links } = useMemo(() =>
    renderDocument(disk.content, file, editTasks, !!publish), [disk.content, file, editTasks, publish])
  useEffect(() => { publish?.(file, links) }, [publish, file, links])
  useEffect(() => {
    for (const row of reader.current?.querySelectorAll<HTMLElement>('[data-thread]') ?? []) {
      row.classList.toggle('pinned-task', row.dataset.thread === threads?.selected)
    }
  }, [blocks, threads?.selected])
  useEffect(() => {
    if (threads?.selected) reader.current?.querySelector('.pinned-task')?.scrollIntoView({ block: 'nearest' })
  }, [threads?.selected])
  const selection = selected?.revision === disk.revision ? selected : undefined
  const current = review?.revision === disk.revision ? review : undefined
  const ready = !!current && !hasDraft && !readError && !busy
  const outstanding = current?.comments.filter(c => c.status !== 'Resolved') ?? []
  const shown = discussion?.revision === disk.revision ? current?.comments.filter(c => discussion.ids.includes(c.id)) : undefined
  useLayoutEffect(() => {
    if (reader.current && current) return markReviewPassages(reader.current, current.comments)
  }, [blocks, current?.comments])
  function toggleDiscussion(trigger: HTMLElement, y?: number) {
    if (composer) return
    if (discussion?.trigger === trigger) return setDiscussion(undefined)
    const rects = [...trigger.getClientRects()]
    const line = y === undefined ? 0 : Math.max(0, rects.findIndex(r => y >= r.top && y <= r.bottom))
    const section = trigger.closest<HTMLElement>('[data-passage]')
    if (!section || !rects[line]) return
    setOffer(undefined)
    setDiscussion({ anchor: Number(section.dataset.passage), ids: trigger.dataset.reviewIds!.split(' '),
      revision: disk.revision, trigger, line, rect: rects[line] })
  }
  function dismissDiscussion() {
    if (!discussion) return
    const target = discussion.trigger.isConnected ? discussion.trigger :
      reader.current?.querySelector<HTMLElement>('[data-passage="' + discussion.anchor + '"]')
    setDiscussion(undefined)
    target?.focus({ preventScroll: true })
  }
  useEffect(() => {
    if (!discussion) return
    if (discussion.revision !== disk.revision) return setDiscussion(undefined)
    const { trigger } = discussion
    trigger.setAttribute('aria-expanded', 'true')
    panel.current?.focus({ preventScroll: true })
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') { e.stopPropagation(); dismissDiscussion() }
    }
    function dismissOutside(e: Event) {
      if (e.target instanceof Node && !panel.current?.contains(e.target) && !trigger.contains(e.target)) {
        setDiscussion(undefined)
      }
    }
    document.addEventListener('pointerdown', dismissOutside)
    document.addEventListener('focusin', dismissOutside)
    document.addEventListener('keydown', escape, true)
    return () => {
      trigger.setAttribute('aria-expanded', 'false')
      document.removeEventListener('pointerdown', dismissOutside)
      document.removeEventListener('focusin', dismissOutside)
      document.removeEventListener('keydown', escape, true)
    }
  }, [discussion, disk.revision])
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
  useEffect(() => {
    if (reviewTarget && bodyRef.current) bodyRef.current.scrollTop = 0
  }, [reviewTarget])
  useEffect(() => {
    const target = threads?.jump
    if (!target || target.file !== file) return
    const row = reader.current?.querySelector<HTMLElement>('[data-thread="' + CSS.escape(target.id) + '"]')
    row?.scrollIntoView({ block: 'nearest' })
    threads?.setJump(undefined)
  }, [threads?.jump, file, blocks])

  function pick(span?: Passage) {
    select(span && { ...span, revision: disk.revision })
    if (span) setLine(String(offsets.findLastIndex(start => start <= span.start) + 1))
  }
  useEffect(() => {
    if (composer) return
    function selectPassage() {
      const selection = window.getSelection()
      if (document.activeElement?.closest('.selection-popover')) return
      if (!reader.current || !selection?.rangeCount || selection.isCollapsed || !selection.toString().trim()) return setOffer(undefined)
      const range = selection.getRangeAt(0)
      const start = range.startContainer instanceof Element ? range.startContainer : range.startContainer.parentElement
      const section = start?.closest<HTMLElement>('[data-passage]')
      if (!section || !start?.closest('.markdown') || !reader.current.contains(range.commonAncestorContainer)) return setOffer(undefined)
      setDiscussion(undefined)
      const rect = range.getBoundingClientRect()
      if (!rect.height) return setOffer(undefined)
      const bounds = section.getBoundingClientRect()
      const viewport = bodyRef.current!.getBoundingClientRect()
      const above = rect.top - viewport.top >= 52
      setOffer({ anchor: Number(section.dataset.passage), revision: disk.revision, above,
        top: (above ? rect.top - 5 : Math.min(rect.bottom + 5, viewport.bottom - 50)) - bounds.top,
        left: Math.max(62, Math.min(bounds.width - 62, rect.left + rect.width / 2 - bounds.left)),
        range: range.cloneRange(),
        span: renderedPassage(reader.current, range) })
    }
    function handleKey(event: KeyboardEvent) {
      const button = reader.current?.querySelector<HTMLButtonElement>('.selection-popover button')
      if (!button || button.disabled) return
      if (event.key === 'Escape') {
        setOffer(undefined)
        window.getSelection()?.removeAllRanges()
      } else if (event.key === 'Tab' && !event.shiftKey && document.activeElement !== button) {
        event.preventDefault()
        button.focus()
      }
    }
    document.addEventListener('selectionchange', selectPassage)
    document.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('selectionchange', selectPassage)
      document.removeEventListener('keydown', handleKey)
    }
  }, [composer, disk.revision])
  function startComment() {
    if (!offer || offer.revision !== disk.revision) return
    const { anchor, span, range } = offer
    setComposer({ anchor, scroll: bodyRef.current!.scrollTop, range })
    setOffer(undefined)
    setError('')
    pick(span)
    window.getSelection()?.removeAllRanges()
  }
  useLayoutEffect(() => {
    const card = form.current ?? panel.current, scroller = bodyRef.current
    if (!card || !scroller) return
    // Keep the card inside the reader even when the selection wraps or the split moves.
    const position = () => {
      const viewport = scroller.getBoundingClientRect()
      const parent = card.offsetParent?.getBoundingClientRect()
      if (!parent) return
      const quote = composer?.range.getBoundingClientRect() ??
        discussion?.trigger.getClientRects()[discussion.line] ?? discussion?.rect
      if (!quote) return
      card.style.maxHeight = Math.max(120, viewport.height - 12) + 'px'
      const { width, height } = card.getBoundingClientRect()
      const below = quote.bottom + 8
      const top = below + height <= viewport.bottom - 6 ? below : quote.top - height - 8
      card.style.top = Math.max(viewport.top + 6, Math.min(top, viewport.bottom - height - 6)) - parent.top + 'px'
      card.style.left = Math.max(viewport.left + 12, Math.min(quote.left, viewport.right - width - 12)) - parent.left + 'px'
    }
    position()
    const observer = new ResizeObserver(position)
    observer.observe(scroller)
    observer.observe(card)
    return () => observer.disconnect()
  }, [composer, discussion, disk.revision])
  useLayoutEffect(() => {
    if (!composer) return
    form.current?.querySelector('textarea')?.focus({ preventScroll: true })
    return () => {
      reader.current?.querySelector<HTMLElement>('[data-passage="' + composer.anchor + '"]')?.focus({ preventScroll: true })
      if (bodyRef.current) bodyRef.current.scrollTop = composer.scroll
    }
  }, [composer])
  function closeComment() {
    setComposer(undefined)
    setBody('')
    select(undefined)
    setError('')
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
        if (operation === 'comment') closeComment()
      }
      changed()
    } catch (e) { setError(message(e)) }
    finally { setPreview(undefined); setBusy(false); reload(v => v+1) }
  }
  const thread = (c: ReviewComment, inline: boolean) => <Thread key={c.id} comment={c} ready={ready} inline={inline} change={() =>
    void act(c.status === 'Resolved' ? 'reopen' : 'resolve', { id: c.id })} />
  const feedback = current?.feedback
  const failed = feedback && ['failed','cancelled','interrupted'].includes(feedback.status)
  const progress = tasks > 0 && <span className="task-count" data-complete={done === tasks} role="status">
    {done === tasks ? <CircleCheck /> : <CircleDashed />}{done} of {tasks} tasks complete
    {threads && <span className="task-meter" aria-hidden="true"><span style={{ width: (done / tasks * 100) + '%' }} /></span>}
  </span>
  // An external edit can remove the block while a comment is in progress.
  const anchor = composer && (blocks.find(b => b.start === composer.anchor)?.start ?? blocks[0]?.start)
  const inlineForm = composer && <form className="inline-comment" ref={form} aria-label="Add a comment"
    onKeyDown={e => {
      if (e.key === 'Escape' && !busy) { e.stopPropagation(); closeComment() }
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); e.currentTarget.requestSubmit() }
    }}
    onSubmit={e => {
      e.preventDefault()
      if (selection && selection.end > selection.start && body.trim()) void act('comment', { start: selection.start, end: selection.end, body, kind })
    }}>
    {(error || readError) && <p role="alert" className="warning">{error || readError}</p>}
    <details className="comment-options" open={!selection || undefined}>
      <summary aria-label="Comment options"><span>Comment<ChevronDown /></span>⌘/Ctrl + Enter to save</summary>
      <label>Comment type<select value={kind} onChange={e => setKind(e.target.value as CommentKind)}>
        {['Change request','Question','Inconsistency'].map(k => <option key={k}>{k}</option>)}</select></label>
      <div className="review-actions">
        <label>Line<input type="number" min={1} max={offsets.length} value={line} onChange={e => setLine(e.target.value)} /></label>
        <button type="button" disabled={offsets[Number(line)-1] === undefined} onClick={() => {
          const i = Number(line)-1
          pick({ start: offsets[i], end: offsets[i+1] ?? disk.content.length })
        }}>Select line</button>
        <label>Section<select value="" onChange={e => {
          const i = Number(e.target.value), block = blocks[i]
          pick({ start: block.start, end: blocks.slice(i+1).find(b => b.level <= block.level)?.start ?? disk.content.length })
        }}><option value="" disabled>Select section</option>{blocks.map((b,i) => b.title && <option key={i} value={i}>{b.title}</option>)}</select></label>
      </div>
      <details><summary>View source line</summary><pre className="review-source">{offsets[Number(line)-1] !== undefined &&
        disk.content.slice(offsets[Number(line)-1], offsets[Number(line)])}</pre></details>
    </details>
    {selection ? <blockquote>{disk.content.slice(selection.start,selection.end)}</blockquote> :
      <p role="alert" className="warning">{selected ? 'The revision changed. Select the passage again.' :
        'This selection has no exact source range. Choose a line or section.'}</p>}
    <label>What to change, ask or point out<textarea rows={3} readOnly={busy} value={body} maxLength={32000} onChange={e => setBody(e.target.value)} /></label>
    <div className="comment-tools">
      <button type="button" disabled={busy} onClick={closeComment}>Cancel</button>
      <button className="primary" aria-keyshortcuts="Control+Enter Meta+Enter"
        disabled={!ready || !selection || selection.end <= selection.start || !body.trim()}>Save</button>
    </div>
  </form>
  return <><div ref={bodyRef} className="doc-body document-review">
    <div className="reader-column">
      {!composer && (error || readError) && <p role="alert" className="warning">{error || readError}</p>}
      {current && <header className="review-banner" data-status={current.status}>
        <strong>{current.status}</strong>
        {(reviewTarget || current.status !== 'Draft') && <span>{outstanding.length} unresolved · {disk.revision.slice(0,10)}</span>}
        {['Draft','Approved','Awaiting review','Needs re-review'].includes(current.status) &&
          <div className="review-start">
            {current.status === 'Draft' && <button disabled={!ready} onClick={() => void act('request')}>Request review</button>}
            <button disabled={!ready} onClick={() => void act('begin')}>Begin review</button>
          </div>}
      </header>}
      {feedback && <p className="feedback-state" role="status">{failed ? 'Feedback ' + feedback.status + '. ' + feedback.detail :
        current?.status === 'Revision pending' ? 'Waiting for the agent revision.' :
        current?.baseline !== current?.revision ? 'Revised file available.' : feedback.status === 'complete' ? 'Feedback turn completed.' : 'Feedback in progress.'}
        {' '}<button onClick={() => opened(feedback.chat, feedback.scope, feedback.turn)}>Open feedback turn</button></p>}
      {!blocks[0]?.titleHtml && progress}
      <div aria-label="Rendered document" ref={reader}
        onPointerDown={e => {
          const mark = e.target
          if (!(mark instanceof HTMLElement) || !mark.dataset.reviewIds) return
          // Chromium can cancel a drag when the first character takes keyboard focus.
          mark.removeAttribute('tabindex')
          requestAnimationFrame(() => { mark.tabIndex = 0 })
        }}
        onKeyDown={e => {
          if (e.target instanceof HTMLElement && e.target.dataset.reviewIds && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault()
            toggleDiscussion(e.target)
          }
        }}
        onClick={e => {
          if (e.target instanceof HTMLElement && e.target.dataset.reviewIds && !e.ctrlKey && !e.metaKey) {
            e.preventDefault()
            if (window.getSelection()?.isCollapsed) toggleDiscussion(e.target, e.clientY)
          }
          if (e.target instanceof HTMLInputElement && e.target.dataset.taskLine !== undefined) {
            e.preventDefault(); toggleTask(Number(e.target.dataset.taskLine))
          }
        }}>
        {blocks.map(block => {
          return <section key={block.start} data-passage={block.start} tabIndex={-1}
            className={/(?:user story\s+\d|\bUS-?\d)/i.test(block.title) ? 'passage story' : 'passage'}>
            {block.titleHtml && <>
              <PassageText html={block.titleHtml} />
              {(progress || block.notes || block.summary) && <div className="reader-meta">
                {block.summary && <span className="reader-summary">{block.summary}</span>}
                {progress}
                {block.notes && <details className="source-notes">
                  <summary><Info /> Source notes</summary>
                  <PassageText html={block.notes} />
                </details>}
              </div>}
            </>}
            {block.html && <PassageText html={block.html} />}
            {offer?.revision === disk.revision && offer.anchor === block.start &&
              <div className="selection-popover" role="group" aria-label="Selection actions"
                data-above={offer.above || undefined} style={{ top: offer.top, left: offer.left }}>
                <button disabled={!ready} onPointerDown={e => e.preventDefault()} onClick={startComment}
                  onBlur={() => setOffer(undefined)}><MessageSquare />Comment</button>
              </div>}
            {anchor === block.start && inlineForm}
            {discussion?.anchor === block.start && !!shown?.length &&
              <div ref={panel} className="inline-threads" role="dialog" aria-label="Passage comments" tabIndex={-1}>
                <button className="close-threads" aria-label="Close comments" onClick={dismissDiscussion}><X /></button>
                {shown.map(c => thread(c, true))}
              </div>}
          </section>
        })}
      </div>
      {!blocks.length && inlineForm}
      {!!review?.comments.length && <details className="all-comments"><summary>All comments ({review.comments.length})</summary>
        {review.comments.map(c => thread(c, false))}</details>}
      {current && <Comparison url={url} disk={disk} review={current} />}
    </div>
  </div>
  <footer className="doc-footer review-footer">
    <span>{current ? outstanding.length + ' unresolved · ' + current.status : 'Loading review…'}</span>
    <button className={outstanding.length ? '' : 'primary'} disabled={!ready || !!outstanding.length || current?.status === 'Approved' || feedback?.status === 'running'}
      onClick={() => void act('approve')}><Check />Approve</button>
    {!!outstanding.length && <button className="primary" disabled={!ready || feedback?.status === 'running' || current?.status === 'Revision pending'}
      onClick={() => setPreview(current)}>Submit feedback to agent</button>}
  </footer>
  {preview && <dialog ref={dialog} aria-label="Feedback preview" onCancel={() => setPreview(undefined)}>
    <h2>Submit feedback to agent</h2><code>{file}</code><p>Revision · {preview.revision}</p>
    {preview.comments.filter(c => c.status !== 'Resolved').map(c => <article key={c.id} className="review-comment"><strong>{c.kind} · line {c.line}</strong>
      <blockquote>{c.excerpt}</blockquote><p>{c.body}</p><small>Original revision · {c.revision.slice(0,10)}</small></article>)}
    {current?.version !== preview.version && <p role="alert">The review changed. Open the preview again.</p>}
    <div className="editor-tools"><button disabled={busy} onClick={() => setPreview(undefined)}>Cancel</button>
      <button className="primary" disabled={!ready || current?.version !== preview.version} onClick={() => void act('submit')}>Send feedback</button></div>
  </dialog>}</>
}
