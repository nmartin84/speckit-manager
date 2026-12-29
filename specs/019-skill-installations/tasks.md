# Tasks: Skill assignment, inventory and installation

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 18](../../tasks/18-skills-management.md).

## Phase 1: Foundation

- [x] T001 Resolve project, user and enabled import roots according to the selected agent and platform — `server/skill-adapters.ts`

## Phase 2: User Story 1 - Inspect and assign skills (Priority: P1)

**Goal** As a maintainer, I want to see which skill copy each project uses and pin different versions.

**Checkpoint** Two projects retain two independent pins after restart and hiding one picker entry changes zero native configuration files. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Compute ownership, health, visibility and effective availability for each copy — `server/skill-inventory.ts`
- [x] T003 [US1] Preview and apply path-specific Codex changes against fresh configuration — `server/skill-configuration.ts`
- [x] T004 [US1] Expose per-project revision assignment, pins, visibility and unassignment — `src/ProjectSkills.tsx`

## Phase 3: User Story 2 - Approve native changes (Priority: P2)

**Goal** As a maintainer, I want to know exactly what an install, repair, update or removal will change.

**Checkpoint** Approving one of two destinations writes exactly one copy. Removing it preserves neighboring files and any inherited user installation. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Implement destination checks, approved replacement, receipt recovery and selective removal — `server/skill-installation.ts`
- [x] T006 [US2] Display each destination's changes and accept or refresh approvals independently — `src/ProjectSkills.tsx`
- [x] T007 [US2] Expose customized revision capture and recovery links for observed copies — `src/SkillsLibrary.tsx`

## Phase 4: Regression coverage

- [x] T008 Change a previewed destination, test independent pins, interrupt replacement and verify shared-copy preservation — `tests/skills.test.mjs`, `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
