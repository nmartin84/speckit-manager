export type ReviewStatus = 'Draft' | 'Awaiting review' | 'Under review' | 'Changes requested' | 'Revision pending' | 'Approved' | 'Needs re-review'
export type CommentStatus = 'Open' | 'Submitted to agent' | 'Revision available' | 'Resolved' | 'Reopened' | 'Outdated'
export type CommentKind = 'Question' | 'Inconsistency' | 'Change request'
export type ReviewComment = {
  id: string; revision: string; kind: CommentKind; body: string; status: CommentStatus
  start: number; excerpt: string; before: string; after: string; position: number | null
  line: number; turn: string | null
}
export type DocumentReview = {
  revision: string; version: number; status: ReviewStatus; baseline: string | null
  feedback: { turn: string; chat: string; scope: string; status: string; detail: string } | null
  comments: ReviewComment[]; history: { revision: string; observed: string; approved: string | null; sequence: number }[]
}
