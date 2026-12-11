import { randomUUID } from 'node:crypto'
import type { DocumentReview, ReviewComment, ReviewStatus } from '../shared/review.ts'
import { readDocument, RequestError } from './repository.ts'
import type { WorkspaceStore } from './store.ts'

type Version = ReturnType<typeof readDocument>
type Key = [project: string, document: string]
const where = ' WHERE project=? AND document=?'

function comments(store: WorkspaceStore, key: Key) {
  return store.db.prepare('SELECT id,revision,kind,body,status,start,line,excerpt,before,after,position,turn FROM review_comments' + where + ' ORDER BY rowid')
    .all(...key) as unknown as ReviewComment[]
}

function setStatus(store: WorkspaceStore, key: Key, status: ReviewStatus) {
  store.db.prepare('UPDATE document_reviews SET status=?,version=version+1' + where).run(status, ...key)
  const count = store.db.prepare("SELECT count(*) AS n FROM review_comments" + where + " AND status!='Resolved'").get(...key)!
  const doc = store.db.prepare('SELECT revision FROM document_reviews' + where).get(...key)!
  store.setWorkflowReview(...key, { openComments: Number(count.n), approvalRequired: status !== 'Draft',
    approvedRevision: status === 'Approved' ? String(doc.revision) : null })
}

export function historicalContent(store: WorkspaceStore, key: Key, revision: string) {
  const row = store.db.prepare('SELECT content FROM document_snapshots' + where + ' AND revision=?').get(...key, revision)
  if (!row) throw new RequestError(404, 'Unknown document revision.')
  return String(row.content)
}

export function unavailableDocument(store: WorkspaceStore, key: Key) {
  const head = store.db.prepare('SELECT revision,status FROM document_reviews' + where).get(...key)
  if (!head?.revision || head.status === 'Draft') return
  store.db.prepare("UPDATE document_reviews SET revision=''" + where).run(...key)
  store.db.prepare("UPDATE review_comments SET position=NULL,status=CASE WHEN status='Resolved' THEN status ELSE 'Outdated' END" + where).run(...key)
  setStatus(store, key, 'Needs re-review')
}

// Offsets refer to the exact UTF-16 source, including its original line endings.
// Never break a tie by proximity: the old location can now belong to another passage.
function locate(comment: ReviewComment, disk: Version, original: string) {
  if (comment.revision === disk.revision) return comment.start
  const quote = comment.excerpt
  const unique = (content: string, text: string) => {
    const pos = content.indexOf(text)
    return pos >= 0 && content.indexOf(text, pos + 1) < 0 ? pos : -1
  }
  const full = comment.before + quote + comment.after
  const exact = unique(disk.content, full)
  if (exact >= 0 && unique(original, full) >= 0) return exact + comment.before.length
  const pos = unique(disk.content, quote)
  if (pos < 0 || unique(original, quote) < 0) return null
  const left = comment.before.trim() && comment.before.slice(-32)
  const right = comment.after.trim() && comment.after.slice(0, 32)
  if ((left.trim() && disk.content.slice(0, pos).endsWith(left)) ||
      (right.trim() && disk.content.startsWith(right, pos + quote.length))) return pos
  return null
}

// All observation and mutation functions run inside the caller's SQLite transaction.
export function observeDocument(store: WorkspaceStore, key: Key, disk: Version) {
  const head = store.db.prepare('SELECT revision,status FROM document_reviews' + where).get(...key)
  if (head?.revision !== disk.revision) {
    store.db.prepare('INSERT OR IGNORE INTO document_snapshots VALUES(?,?,?,?)').run(...key, disk.revision, disk.content)
    store.db.prepare('INSERT INTO document_history(project,document,revision,observed) VALUES(?,?,?,?)')
      .run(...key, disk.revision, new Date().toISOString())
    store.db.prepare('INSERT INTO document_reviews(project,document,revision) VALUES(?,?,?) ON CONFLICT(project,document) DO UPDATE SET revision=excluded.revision,version=version+1')
      .run(...key, disk.revision)
    if (head && head.status !== 'Draft') {
      const originals = new Map<string, string>()
      for (const c of comments(store, key)) {
        if (!originals.has(c.revision)) originals.set(c.revision, historicalContent(store, key, c.revision))
        const pos = locate(c, disk, originals.get(c.revision)!)
        const status = c.status === 'Resolved' ? 'Resolved' : pos === null ? 'Outdated' :
          c.status === 'Submitted to agent' ? 'Revision available' : c.status === 'Outdated' ? 'Reopened' : c.status
        store.db.prepare('UPDATE review_comments SET position=?,status=? WHERE id=?').run(pos, status, c.id)
      }
      setStatus(store, key, 'Needs re-review')
    }
  }
  // A failed/interrupted turn or an answer without a file edit leaves feedback actionable.
  if (head?.status === 'Revision pending' && head.revision === disk.revision) {
    const finished = store.db.prepare(`UPDATE review_comments SET status=CASE WHEN position IS NULL THEN 'Outdated' ELSE 'Open' END` + where +
      " AND status='Submitted to agent' AND turn IN (SELECT id FROM turns WHERE status!='running')").run(...key)
    if (finished.changes) setStatus(store, key, remainingStatus(store, key))
  }
  return disk
}

function remainingStatus(store: WorkspaceStore, key: Key): ReviewStatus {
  const outstanding = comments(store, key).filter(c => c.status !== 'Resolved')
  if (outstanding.some(c => c.status === 'Submitted to agent')) return 'Revision pending'
  return outstanding.some(c => c.kind !== 'Question') ? 'Changes requested' : 'Under review'
}

export function reviewDetails(store: WorkspaceStore, key: Key): DocumentReview {
  const head = store.db.prepare('SELECT revision,version,status,baseline FROM document_reviews' + where).get(...key)!
  const history = store.db.prepare('SELECT sequence,revision,observed,approved FROM document_history' + where + ' ORDER BY sequence DESC').all(...key)
  const feedback = store.db.prepare(`SELECT t.id AS turn,t.chat,ch.scope,t.status,t.detail FROM turns t JOIN chats ch ON ch.id=t.chat
    JOIN review_comments c ON c.turn=t.id WHERE c.project=? AND c.document=? ORDER BY t.rowid DESC LIMIT 1`).get(...key) ?? null
  return { ...head, comments: comments(store, key), history, feedback } as unknown as DocumentReview
}

export function currentReview(store: WorkspaceStore, key: Key, data: Record<string, unknown>) {
  const disk = observeDocument(store, key, readDocument(String(store.project(key[0]).root), key[1]))
  const head = store.db.prepare('SELECT version FROM document_reviews' + where).get(...key)!
  if (data.revision !== disk.revision || data.version !== head.version)
    throw new RequestError(409, 'The document or its comments changed. Review the latest version.')
  return disk
}

export function changeReview(store: WorkspaceStore, key: Key, data: Record<string, unknown>) {
  const disk = currentReview(store, key, data)
  const review = reviewDetails(store, key)
  const op = data.operation
  if (op === 'begin' || (review.status === 'Draft' && (op === 'request' || op === 'comment')))
    store.db.prepare('UPDATE document_reviews SET baseline=?' + where).run(disk.revision, ...key)
  if (op === 'comment') {
    const { kind, body, start, end } = data
    if (!['Question','Inconsistency','Change request'].includes(String(kind)) || typeof body !== 'string' ||
        !body.trim() || body.length > 32000 || typeof start !== 'number' || typeof end !== 'number' ||
        !Number.isInteger(start) || !Number.isInteger(end) || start < 0 || start >= end || end > disk.content.length)
      throw new RequestError(400, 'Select a passage and enter a comment of up to 32,000 characters.')
    store.db.prepare(`INSERT INTO review_comments(id,project,document,revision,kind,body,status,start,line,excerpt,before,after,position)
      VALUES(?,?,?,?,?,?,'Open',?,?,?,?,?,?)`).run(randomUUID(), ...key, disk.revision, String(kind), body.trim(),
      start, disk.content.slice(0, start).split(/\r\n|\n|\r/).length, disk.content.slice(start, end),
      disk.content.slice(Math.max(0, start - 96), start), disk.content.slice(end, end + 96), start)
    setStatus(store, key, remainingStatus(store, key))
  } else if (op === 'resolve' || op === 'reopen') {
    const c = review.comments.find(c => c.id === data.id)
    if (!c || (c.status === 'Resolved') !== (op === 'reopen')) throw new RequestError(409, 'Refresh this comment.')
    store.db.prepare('UPDATE review_comments SET status=? WHERE id=?')
      .run(op === 'resolve' ? 'Resolved' : c.position === null ? 'Outdated' : 'Reopened', c.id)
    setStatus(store, key, remainingStatus(store, key))
  } else if (op === 'approve') {
    store.assertIdle(key[0])
    if (review.comments.some(c => c.status !== 'Resolved')) throw new RequestError(409, 'Resolve outstanding comments before approval.')
    store.db.prepare('UPDATE document_reviews SET baseline=?' + where).run(disk.revision, ...key)
    store.db.prepare('UPDATE document_history SET approved=? WHERE sequence=?').run(new Date().toISOString(), review.history[0].sequence)
    setStatus(store, key, 'Approved')
  } else if (op === 'request' && review.status === 'Draft') setStatus(store, key, 'Awaiting review')
  else if (op === 'begin' && ['Draft','Awaiting review','Needs re-review','Approved'].includes(review.status)) setStatus(store, key, 'Under review')
  else throw new RequestError(400, 'Choose an available review action.')
  return reviewDetails(store, key)
}

export function submitComments(store: WorkspaceStore, key: Key, ids: string[], turn: string, revision: string) {
  const update = store.db.prepare("UPDATE review_comments SET status='Submitted to agent',turn=?" + where + ' AND id=?')
  for (const id of ids) update.run(turn, ...key, id)
  store.db.prepare('UPDATE document_reviews SET baseline=?' + where).run(revision, ...key)
  setStatus(store, key, 'Revision pending')
}
