# Tasks: Framework discovery and project setup

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md).

## Phase 1: Foundation

- [x] T001 Separate framework actions, scopes and artifacts from coding agent execution — `shared/workspace.ts`

## Phase 2: User Story 1 - Inspect an existing setup (Priority: P1)

**Goal** As a maintainer, I want to see the commands and templates that actually apply to my checkout.

**Checkpoint** Three representative repositories show the correct variant, and disabling Lean removes the Lean label on refresh. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Detect variants, templates, project documents and installed commands using `server/framework-cli.ts` — `server/frameworks.ts`
- [x] T003 [US1] Map scopes, optional stages and variant-specific prerequisites and outputs — `server/stages.ts`

## Phase 3: User Story 2 - Initialize, repair or update (Priority: P2)

**Goal** As a project owner, I want a reviewable setup plan before native tools touch my project.

**Checkpoint** A stale or declined preview writes zero project files. Successful setup can be reopened without repeating initialization. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Build and verify Specify or SpecDD operations and required agent instruction changes — `server/framework-setup.ts`
- [x] T005 [US2] Present reuse, update, approval, progress and fresh-preview recovery — `src/FrameworkControls.tsx`

## Phase 4: Regression coverage

- [x] T006 Compare native action inventories and invalidate an approved preview with an external preset or bootstrap edit — `tests/integrations.test.mjs`, `tests/onboarding-operations.test.mjs`, `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
