# Tasks: Native document reading and editing

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 12](../../tasks/12-document-workspace-and-review.md).

## Phase 1: Foundation

- [x] T001 Restrict reads and writes to contained regular .md, .markdown and .sdd documents within the 2 MiB limit — `server/repository.ts`

## Phase 2: User Story 1 - Read native artifacts (Priority: P1)

**Goal** As a reviewer, I want to switch between the specification, plan, tasks and supporting files.

**Checkpoint** A feature containing spec, plan, tasks and two supporting files exposes all five paths once, with the selected path matching the rendered source. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Group artifacts and parse meaningful sections outside fenced samples — `shared/specification.ts`
- [x] T003 [US1] Connect tabs, file picker, missing states and template-based document creation — `src/main.tsx`
- [x] T004 [US1] Render headings, requirement rows, native sections and source-aware checkboxes — `src/document-reader.ts`

## Phase 3: User Story 2 - Save or reconcile edits (Priority: P2)

**Goal** As an editor, I want to save a draft or check a task even when another tool edits files.

**Checkpoint** Two saves using the same original revision produce one winner and one recoverable conflict. A checkbox toggle changes exactly one marker. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Manage draft comparison, task toggling, explicit reconciliation and recreation — `src/DocumentPane.tsx`
- [x] T006 [US2] Check current revisions and safe paths before replacing or creating a document — `server/repository.ts`

## Phase 4: User Story 3 - See each file's review status (Priority: P3)

**Goal** As a reviewer, I want to see which artifact still needs attention before switching tabs.

**Checkpoint** All seven states are accessible to keyboard, touch and screen reader users. Switching projects leaks zero badges between identical relative paths. (FR-005, FR-006, SC-003)

- [ ] T007 [US3] Compare the three layouts in `docs/mockups/document-tabs.html` in both themes and record the choice (12.6) — `tasks/12-document-workspace-and-review.md`
- [ ] T008 [US3] Style segmented navigation and keyboard focus in concert with `src/main.tsx` after the layout choice (12.7) — `src/style.css`
- [ ] T009 [US3] Render path-scoped statuses and group counts and refresh after review, save or external change (12.8) — `src/main.tsx`
- [ ] T010 [US3] Exercise all seven states, missing files, grouped paths, identical paths in two projects, narrow panes and both themes — `tests/foundation.test.mjs`

## Phase 5: Regression coverage

- [x] T011 Race two document saves and toggle a real task beside a fenced example while preserving line endings — `tests/foundation.test.mjs`, `tests/reliability.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. US3 builds on US1 and must preserve the draft handling in US2. Choose the badge layout before implementing the segments or status badges. [Plan and upstream dependencies](plan.md#technical-context).
