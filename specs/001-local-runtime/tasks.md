# Tasks: Local server and workspace storage

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 8](../../tasks/08-reliability-and-integration-testing.md).

## Phase 1: Foundation

- [x] T001 Load launch settings and serve the built Vite application and JSON API from one listener — `server/main.ts`

## Phase 2: User Story 1 - Start a local session (Priority: P1)

**Goal** As a developer, I want a working browser address when I start the app.

**Checkpoint** In three launch modes the printed address reaches the intended interface, and both unrelated-host and unrelated-origin probes fail. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Parse bare and address-valued --host flags and enumerate browser URLs — `server/listen-host.ts`
- [x] T003 [US1] Enforce host and origin checks ahead of API handling and return the public assets — `server/main.ts`

## Phase 3: User Story 2 - Recover the same profile (Priority: P2)

**Goal** As a returning user, I want my project list to survive a change of launch directory.

**Checkpoint** Changing the launch directory creates zero duplicate projects, and selecting a separate data directory isolates its project list. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Initialize profile tables and migrate stored session and project records — `server/store.ts`
- [x] T005 [US2] Expose the active data directory and preferences through /api/state — `server/main.ts`

## Phase 4: Regression coverage

- [x] T006 Use temporary home and launch directories, then probe default and opt-in listeners with matching and unrelated origins — `tests/foundation.test.mjs`, `tests/reliability.test.mjs`
- [ ] T007 Complete the Windows and Linux launch and end-to-end matrix from `tasks/08-reliability-and-integration-testing.md`, including paths with spaces and all 21 product checks. Record unverified pairs separately — `tests/release-matrix.test.mjs`
- [ ] T008 Finish the cross-platform listener, linked install path, literal process argument and native permission checks from milestone 8 — `tests/reliability.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
