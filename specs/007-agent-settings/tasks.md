# Tasks: Project identity and agent settings

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md).

## Phase 1: Foundation

- [x] T001 Query native model options and distinguish supported effort levels from model variants — `server/catalog.ts`

## Phase 2: User Story 1 - Set project defaults (Priority: P1)

**Goal** As a project owner, I want to control which local agent can change this workspace.

**Checkpoint** Canceling a switch changes zero settings. A confirmed change leaves all prior conversations readable and resets every feature override in that project. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Expose supported models, write access and the effect of an agent switch — `src/AgentSettings.tsx`
- [x] T003 [US1] Apply confirmed idle switches atomically and preserve previous agents' histories — `server/store.ts`

## Phase 3: User Story 2 - Override one feature (Priority: P2)

**Goal** As a developer, I want a different model for difficult work without changing neighboring features.

**Checkpoint** After a restart exactly one of two features retains its override. Clearing it restores matching effective settings. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Validate the feature scope, inherited model and agent before saving selections — `server/main.ts`
- [x] T005 [US2] Wire the scoped settings dialog to model, feature and workflow entry points — `src/main.tsx`

## Phase 4: Regression coverage

- [x] T006 Exercise feature inheritance, canceled and blocked switches and an idle confirmed agent change — `tests/foundation.test.mjs`, `tests/integrations.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
