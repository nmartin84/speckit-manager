import { Check, ChevronDown, Clock3, FileCheck2, FileText, MessageSquare } from 'lucide-react'
import { useEffect, useId, useRef, useState } from 'react'
import type { Feature } from '../shared/workspace'

export type ReviewSummary = {
  reviews: Record<string, string>
  unresolved: Record<string, number>
}

export function reviewBadge(paths: string[], { reviews, unresolved }: ReviewSummary) {
  const reviewed = paths.filter(path => Object.hasOwn(reviews, path))
  if (!reviewed.length) return
  const count = reviewed.reduce((sum, path) => sum + (Object.hasOwn(unresolved, path) ? unresolved[path] : 0), 0)
  if (count) return { kind: 'open', text: count + ' unresolved', count, icon: MessageSquare }
  if (reviewed.length === paths.length && reviewed.every(path => reviews[path] === 'Approved'))
    return { kind: 'approved', text: 'Approved', icon: Check }
  return { kind: 'pending', text: 'Needs review', icon: Clock3 }
}

export function ReviewBadge({ badge }: { badge: ReturnType<typeof reviewBadge> }) {
  if (!badge) return null
  const Icon = badge.icon
  return <span className="review-badge" data-kind={badge.kind} aria-hidden="true" title={badge.text}>
    <Icon />{badge.count}<span>{badge.count ? 'unresolved' : badge.text}</span>
  </span>
}

export function ReviewMenu({ summary, feature, all, setAll, displayed, openFile }: {
  summary: ReviewSummary
  feature?: Feature
  all: boolean
  setAll(value: boolean): void
  displayed?: string
  openFile(path: string): void
}) {
  const id = useId()
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const [open, setOpen] = useState(false)
  useEffect(() => {
    if (!open) return
    function outside(e: Event) {
      if (!root.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('focusin', outside)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('focusin', outside)
    }
  }, [open])

  const entries = open ? Object.entries(summary.reviews).filter(([path]) =>
    !feature || all || feature.documents.includes(path) || feature.linked?.includes(path)) : []
  const filenames = entries.map(([path]) => path.split('/').pop())
  const showPaths = !feature || all || new Set(filenames).size !== entries.length
  function dismiss() {
    setOpen(false)
    trigger.current?.focus({ preventScroll: true })
  }
  return <div className="review-menu" ref={root} onKeyDown={e => {
    if (open && e.key === 'Escape') { e.preventDefault(); dismiss() }
  }}>
    <button ref={trigger} className="icon-btn" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
      <FileCheck2 />Reviews<ChevronDown />
    </button>
    <div id={id} className="review-popover" role="group" aria-label="Document reviews" hidden={!open}>
      {open && <>
        <div className="review-scope">
          <strong>Document reviews</strong>
          {feature && <select aria-label="Review scope" value={all ? 'project' : 'feature'}
            onChange={e => setAll(e.target.value === 'project')}>
            <option value="feature">This feature</option><option value="project">All project reviews</option>
          </select>}
        </div>
        <div className="review-list">
          {entries.length ? entries.map(([path, status], index) => {
            const badge = reviewBadge([path], summary)
            return <button key={path} aria-current={displayed === path || undefined} title={path + ' · ' + status}
              aria-label={[path, status, badge?.count && badge.text].filter(Boolean).join(' · ')}
              onClick={() => { dismiss(); openFile(path) }}>
              <FileText /><span>{showPaths ? path : filenames[index]}</span><ReviewBadge badge={badge} />
            </button>
          }) : <p className="hint">No document reviews yet.</p>}
        </div>
      </>}
    </div>
  </div>
}
