# Tasks: Feature creation, discovery and details

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md).

## Phase 1: Foundation

- [x] T001 Group Kit artifacts by feature directory and SpecDD contracts by containing folder — `server/frameworks.ts`

## Phase 2: User Story 1 - Create a native feature (Priority: P1)

**Goal** As a developer, I want to start a feature from a form or project chat.

**Checkpoint** A single matching output produces one association and one default chat for that feature and agent across two refreshes and a restart. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Validate creation context and record native targets and baselines from both entry points — `server/feature-workspace.ts`
- [x] T003 [US1] Reconcile feature_creations with new artifacts and create scoped defaults exactly once — `server/store.ts`

## Phase 3: User Story 2 - Inspect and associate work (Priority: P2)

**Goal** As a reviewer, I want progress and contract boundaries visible before requesting changes.

**Checkpoint** Adding the same linked contract twice counts its tasks once. Changing a branch association leaves the checked-out branch untouched. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Present feature creation and details with branch and linked contract controls — `src/FrameworkControls.tsx`
- [x] T005 [US2] Validate edits and build context from the selected directory or resolved contracts — `server/feature-workspace.ts`

## Phase 4: Regression coverage

- [x] T006 Check native discovery, scoped progress, linked boundaries and stable identity after creation and refresh — `tests/integrations.test.mjs`, `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
