# Tasks: Project registration and setup recovery

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md).

## Phase 1: Foundation

- [x] T001 Validate source, destination and agent selection before filesystem mutations — `server/onboarding.ts`

## Phase 2: User Story 1 - Register a working directory (Priority: P1)

**Goal** As a developer, I want to bring an existing or new project into the workspace.

**Checkpoint** Each of the three source choices yields a usable project and reopening the same root adds zero registrations. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Collect source-specific fields and disable Git-only choices when Git is unavailable — `src/Register.tsx`
- [x] T003 [US1] Reuse canonical registrations and perform exclusive creation, init or clone before registration — `server/onboarding.ts`

## Phase 3: User Story 2 - Resume configuration (Priority: P2)

**Goal** As a project owner, I want to detect existing setup and return to unfinished configuration.

**Checkpoint** Closing a setup preview changes zero framework files, and the same project can resume after one restart. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Present detected setup, model choices and readiness beside the registration form — `src/Register.tsx`
- [x] T005 [US2] Reopen framework preview for the registered project without repeating source creation — `src/FrameworkControls.tsx`

## Phase 4: Regression coverage

- [x] T006 Register an existing root, a new Git folder and a clone, then reopen an incomplete setup after restart — `tests/foundation.test.mjs`, `tests/onboarding-operations.test.mjs`
- [ ] T007 Verify authenticated SSH cloning with host credentials in a disposable destination and record the result in `tasks/02-environment-and-onboarding.md` — `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
