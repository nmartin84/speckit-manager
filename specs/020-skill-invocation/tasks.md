# Tasks: Native skills in chat and workflow stages

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 18](../../tasks/18-skills-management.md).

## Phase 1: Foundation

- [x] T001 Distinguish portable workflow references from resolved local bindings and agent-specific mentions — `shared/skills.ts`

## Phase 2: User Story 1 - Invoke a chosen skill (Priority: P1)

**Goal** As a developer, I want to select a skill, edit the prompt and decide when it runs.

**Checkpoint** Discarding a draft runs zero commands. One supported selection reaches the matching agent copy and a changed destination starts zero stale invocations. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Prepare searchable skill drafts and remove bindings whose mentions were edited out — `src/AgentChat.tsx`
- [x] T003 [US1] Recheck destination fingerprints and supported combinations before dispatch — `server/chat.ts`
- [x] T004 [US1] Query native catalogs and validate agent-specific selection evidence — `server/skill-adapters.ts`

## Phase 3: User Story 2 - Gate a workflow stage (Priority: P2)

**Goal** As a workflow author, I want to distinguish essential skills from helpful suggestions.

**Checkpoint** Removing one required skill blocks its stage, restoring it clears the skill gate, and removing a recommendation blocks zero stages. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Edit portable skill references, levels and invocation instructions — `src/WorkflowEditor.tsx`
- [x] T006 [US2] Resolve availability, block missing required skills and preserve optional recommendations — `server/workflows.ts`
- [x] T007 [US2] Show skill issues and a route to remediation — `src/WorkflowControls.tsx`

## Phase 4: Regression coverage

- [x] T008 Drop edited-out mentions, reject stale copies and check required and recommended stage gates separately — `tests/workflows.test.mjs`, `tests/integrations.test.mjs`, `tests/foundation.test.mjs`
- [ ] T009 Complete milestone 18.20 across the three agents on Windows and Linux with isolated homes, new and resumed sessions and recorded unsupported cases — `tests/release-matrix.test.mjs`
- [ ] T010 Finish the AC01–AC15 browser matrix in `tasks/18-skills-management.md` including keyboard use, both themes, two projects, agent switching and restart — `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
