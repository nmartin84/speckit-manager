# Tasks: Git status, diffs and commits

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 14](../../tasks/14-git-workspace.md).

## Phase 1: Foundation

- [x] T001 Define Git state, per-path status and confirmation rules for potentially destructive index changes — `shared/git.ts`

## Phase 2: User Story 1 - Compare changes (Priority: P1)

**Goal** As a reviewer, I want to see both staged and unstaged edits before deciding what to include.

**Checkpoint** For a file edited twice the two displayed diffs match the respective Git comparisons, and one unrelated path appears only in the project view. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Collect status, history and token-bound diffs with literal path arguments — `server/git.ts`
- [x] T003 [US1] Share the comparison viewer and filter changes by feature-owned paths — `src/GitChanges.tsx`

## Phase 3: User Story 2 - Commit a selected set (Priority: P2)

**Goal** As a developer, I want to stage and unstage individual files and commit only the staged content.

**Checkpoint** A two-path stage followed by one unstage produces a one-path commit and leaves the other edit in the working tree. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Provide path selection, stage, unstage, commit message and confirmation controls — `src/GitWorkspace.tsx`
- [x] T005 [US2] Revalidate state, operate on the index and return refreshed repository data — `server/git.ts`

## Phase 4: Regression coverage

- [x] T006 Compare separate staged and unstaged edits, then unstage one of two files and inspect the resulting commit — `tests/foundation.test.mjs`, `tests/onboarding-operations.test.mjs`, `tests/reliability.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
