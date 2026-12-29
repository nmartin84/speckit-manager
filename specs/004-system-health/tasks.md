# Tasks: System health and CLI installation

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md).

## Phase 1: Foundation

- [x] T001 Define the supported tool inventory and platform-specific readiness rules — `shared/environment.ts`

## Phase 2: User Story 1 - Diagnose readiness (Priority: P1)

**Goal** As a developer, I want to know which tools block my chosen agent and framework.

**Checkpoint** Switching from Spec Kit to SpecDD updates the required CLI and runtime, and a missing override survives restart until explicitly cleared. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Resolve executable overrides and collect bounded version and authentication reports — `server/environment.ts`
- [x] T003 [US1] Present readiness, installation links and override save, clear and recheck controls — `src/SystemHealth.tsx`

## Phase 3: User Story 2 - Approve a managed installation (Priority: P2)

**Goal** As a developer, I want to inspect changes to shared tools before applying them.

**Checkpoint** Decline and manual mode cause zero installation writes, and a successful isolated install reports the verified path after restart. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Recompute approval, check destination ancestry and verify the installed executable — `server/installation.ts`
- [x] T005 [US2] Show manual guidance or the approval preview, output and retry state — `src/ToolInstallation.tsx`

## Phase 4: Regression coverage

- [x] T006 Vary platform and tool overrides, cancel an install preview and verify that manual mode disables execution — `tests/environment.test.mjs`, `tests/onboarding-operations.test.mjs`, `tests/foundation.test.mjs`
- [ ] T007 Supplement rule coverage with live Linux discovery including SpecDD and record version and path evidence in `tasks/02-environment-and-onboarding.md` — `tests/environment.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
