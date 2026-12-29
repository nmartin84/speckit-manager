# Tasks: Guided stages and implementation recovery

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 5](../../tasks/05-guided-workflows.md) · [Milestone 11](../../tasks/11-workflow-rail-and-builder.md).

## Phase 1: Foundation

- [x] T001 Register built-in and specification-review variants for standard Kit, Lean and SpecDD — `server/workflows.ts`

## Phase 2: User Story 1 - Choose a valid next action (Priority: P1)

**Goal** As a developer, I want the workflow to explain what is ready and why another stage is blocked.

**Checkpoint** A blocked stage yields zero executable drafts. Selecting a ready stage starts zero runs and submitting it starts one. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Derive active, blocked, optional, completed, skipped and outstanding stages and their reasons — `server/workflows.ts`
- [x] T003 [US1] Render the version selector, stepper, evidence and preparation controls — `src/WorkflowControls.tsx`
- [x] T004 [US1] Prepare suggested stages in the right chat and allow edits before submission — `src/AgentChat.tsx`

## Phase 3: User Story 2 - Continue partial implementation (Priority: P2)

**Goal** As a developer, I want to keep valid progress after an interruption or a changed plan.

**Checkpoint** A retry after a quickstart edit preserves every previously checked item, and no planning stage is automatically rerun. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Validate skip, retry, stale input and task-retention transitions on refreshed evidence — `server/workflows.ts`
- [x] T006 [US2] Recheck current workflow and inputs and add task-aware instructions to Kit implementation — `server/feature-workspace.ts`

## Phase 4: Regression coverage

- [x] T007 Interrupt implementation after a checkbox change, alter a planning input and resume with retained progress — `tests/workflows.test.mjs`, `tests/foundation.test.mjs`, `tests/integrations.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
