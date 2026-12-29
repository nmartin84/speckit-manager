# Tasks: Anchored feedback and revision approval

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 7](../../tasks/07-formal-document-review.md) · [Milestone 12](../../tasks/12-document-workspace-and-review.md) · [Milestone 15](../../tasks/15-visual-and-journey-verification.md).

## Phase 1: Foundation

- [x] T001 Define Draft, Awaiting review, Under review, Changes requested, Revision pending, Approved and Needs re-review — `shared/review.ts`

## Phase 2: User Story 1 - Anchor and manage comments (Priority: P1)

**Goal** As a reviewer, I want questions and requested changes attached to the correct passage.

**Checkpoint** After reopening two threads and resolving one, exactly one remains unresolved. No ambiguous rewrite silently moves a comment to a different occurrence. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Map visible selections to exact source ranges including formatted spans — `src/document-reader.ts`
- [x] T003 [US1] Snapshot revisions and reconcile anchors across disk observations — `server/document-review.ts`
- [x] T004 [US1] Expose review requests, comment entry, inline threads and issue controls — `src/DocumentReview.tsx`

## Phase 3: User Story 2 - Send feedback and decide (Priority: P2)

**Goal** As a reviewer, I want to inspect a proposed revision before approving it.

**Checkpoint** Canceling the preview creates zero turns. Sending two issues creates one turn, and approval succeeds only after both are resolved on the current file. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Bundle excerpts, requested changes and project, feature and stage context into a feedback turn — `server/chat.ts`
- [x] T006 [US2] Show feedback preview, linked turn, revision comparison and approval controls — `src/DocumentReview.tsx`
- [x] T007 [US2] Reject stale decisions and propagate revision-specific approval to workflow checks — `server/document-review.ts`

## Phase 4: User Story 3 - Resolve issues from marked text (Priority: P3)

**Goal** As a reviewer, I want to activate a marked passage and resolve one of its issues directly.

**Checkpoint** Two resolutions reduce the count from two to one to zero, with the mark clearing only on the second resolution. (FR-005, FR-006, SC-003)

- [ ] T008 [US3] Add passage activation, overlapping issue selection and the unresolved-count shortcut for constitutions and feature documents (12.4) — `src/DocumentReview.tsx`
- [ ] T009 [US3] Resolve two shared-anchor issues by pointer and keyboard and recover a removed passage from the list — `tests/foundation.test.mjs`

## Phase 5: User Story 4 - Reject and review another revision (Priority: P3)

**Goal** As a reviewer, I want to reject a proposal, annotate it and compare the next edit against it.

**Checkpoint** A three-revision review produces exactly one follow-up turn after rejection, compares B with C and records approval only for the resolved current revision. (FR-007, FR-008, SC-004)

- [ ] T010 [US4] Implement revision-checked rejection and retain the rejected baseline for the next comparison (12.5) — `server/document-review.ts`
- [ ] T011 [US4] Expose comparison decisions, further annotation and a combined feedback preview — `src/DocumentReview.tsx`
- [ ] T012 [US4] Verify A to B rejection, one resubmission, B to C comparison and stale decision refusal — `tests/review.test.mjs`
- [ ] T013 [US4] Exercise rejection and approval from the comparison in the browser — `tests/foundation.test.mjs`

## Phase 6: Regression coverage

- [x] T014 Submit two comments, compare the changed revision, resolve separately and invalidate approval after an external edit — `tests/review.test.mjs`, `tests/foundation.test.mjs`, `tests/reliability.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. US3 extends the anchors in US1. US4 extends the feedback cycle in US2. The two extensions can be tested independently. [Plan and upstream dependencies](plan.md#technical-context).
