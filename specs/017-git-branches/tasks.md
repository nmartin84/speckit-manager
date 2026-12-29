# Tasks: Git branches, merges and remotes

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 14](../../tasks/14-git-workspace.md).

## Phase 1: Foundation

- [x] T001 Resolve host Git in the authorized repository and share the project write lock across Git actions — `server/git.ts`

## Phase 2: User Story 1 - Work with local branches (Priority: P1)

**Goal** As a developer, I want to create, switch and merge branches while keeping local work safe.

**Checkpoint** A conflicting merge lists each unmerged file and leaves the losing browser draft available for comparison. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Show local branch actions, confirmations, current branch and merge state — `src/GitWorkspace.tsx`
- [x] T003 [US1] Implement branch validation, creation, switch and merge with conflict reporting — `server/git.ts`

## Phase 3: User Story 2 - Synchronize a remote (Priority: P2)

**Goal** As a developer, I want to fetch, pull and push using my host credentials.

**Checkpoint** With two clones and a bare remote, a declined push changes zero refs and a confirmed push followed by pull yields matching commit IDs. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Bind remote and branch selection to reviewed actions and recovery messages — `src/GitWorkspace.tsx`
- [x] T005 [US2] Validate remote topology and execute confirmed fetch, pull and push operations — `server/git.ts`

## Phase 4: Regression coverage

- [x] T006 Use two disposable clones and a local bare remote to exercise push cancellation, synchronization and an unresolved merge — `tests/onboarding-operations.test.mjs`, `tests/reliability.test.mjs`, `tests/foundation.test.mjs`
- [ ] T007 Verify authenticated HTTPS and SSH fetch, pull and push against disposable remotes and record Linux results separately — `tests/onboarding-operations.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
