# Implementation Plan: Anchored feedback and revision approval

**Branch** `013-document-review` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Review a saved document, send unresolved feedback in one conversation turn and approve the exact revision that addresses it. Define Draft, Awaiting review, Under review, Changes requested, Revision pending, Approved and Needs re-review.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Keep live documents in the repository and store snapshots, anchors, review versions and turn links in SQLite.
- **Dependencies** [Native agent execution and permissions](../009-agent-execution/plan.md) · [Native document reading and editing](../011-document-workspace/plan.md)
- **Boundary** An ambiguous or removed passage becomes outdated while retaining its original context. Restoring old approved bytes after an intervening change still requires fresh review.

## Constitution Check

[Project principles III, IV](../../.specify/memory/constitution.md) apply. Approve only a current resolved revision and preserve the evidence behind previous decisions.

## Project Structure

[`shared/review.ts`](../../shared/review.ts) · [`src/document-reader.ts`](../../src/document-reader.ts) · [`server/document-review.ts`](../../server/document-review.ts) · [`src/DocumentReview.tsx`](../../src/DocumentReview.tsx) · [`server/chat.ts`](../../server/chat.ts)

## Implementation sequence

### 1. Anchor and manage comments

Map rendered text to source offsets and fall back to an explicit line when mapping is uncertain. Store the revision, offsets and neighboring text. Observe disk before each review mutation and re-anchor only when context uniquely identifies the passage.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Send feedback and decide

Check the review version and content revision at submission. Bind feedback to a chat and mark comments submitted in the turn transaction. Compare the sent snapshot with disk using the revision diff. Publish open counts and approved revision to workflow evaluation.

**Traceability** US2 · FR-003, FR-004 · SC-002

### 3. Resolve issues from marked text (planned)

Extend the existing source mapping to render interactive marks associated with thread IDs. Group overlapping ranges and provide an accessible issue selector, including an entry point for outdated anchors.

**Traceability** US3 · FR-005, FR-006 · SC-003

### 4. Reject and review another revision (planned)

Extend review mutations to reject the current revision under the existing version check. Use the rejected snapshot as the next baseline, preserve unresolved threads and reuse the explicit feedback preview. Re-read disk before every decision.

**Traceability** US4 · FR-007, FR-008 · SC-004

## Verification

Submit two comments, compare the changed revision, resolve separately and invalidate approval after an external edit.

[`tests/review.test.mjs`](../../tests/review.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/reliability.test.mjs`](../../tests/reliability.test.mjs)

Build with `npm run build` and run `node --test tests/review.test.mjs tests/foundation.test.mjs tests/reliability.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 7](../../tasks/07-formal-document-review.md) · [Milestone 12](../../tasks/12-document-workspace-and-review.md) · [Milestone 15](../../tasks/15-visual-and-journey-verification.md)
