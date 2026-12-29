# Tasks: Custom workflow builder and versions

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 6](../../tasks/06-custom-workflows.md) · [Milestone 11](../../tasks/11-workflow-rail-and-builder.md).

## Phase 1: Foundation

- [x] T001 Model editable stage definitions, version transitions and deletion previews — `shared/workspace.ts`

## Phase 2: User Story 1 - Design and publish (Priority: P1)

**Goal** As a maintainer, I want to build a process from native commands, prompts and human checks.

**Checkpoint** A valid export and import preserves the stage graph. Cyclic and incompatible imports create zero published versions. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Build stage and prerequisite controls, JSON exchange and publishing actions — `src/WorkflowEditor.tsx`
- [x] T003 [US1] Validate definitions and dependency order and persist immutable workflow versions — `server/workflow-templates.ts`

## Phase 3: User Story 2 - Manage assignments and removal (Priority: P2)

**Goal** As a project owner, I want to upgrade one feature without disturbing another.

**Checkpoint** After restart one feature uses each version. Confirmed deletion of an unassigned namesake removes zero chats, repository files or unrelated templates. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Handle default changes, previewed transitions and guarded retirement of custom versions — `server/workflows.ts`
- [x] T005 [US2] Present assignment impact, version identity, deletion blockers and explicit confirmation — `src/WorkflowEditor.tsx`

## Phase 4: Regression coverage

- [x] T006 Round-trip a custom workflow, reject a cycle, upgrade one pin and verify deletion guards across versions — `tests/workflows.test.mjs`, `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
