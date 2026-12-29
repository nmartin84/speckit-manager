# Tasks: Native agent execution and permissions

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 8](../../tasks/08-reliability-and-integration-testing.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md).

## Phase 1: Foundation

- [x] T001 Define the shared driver contract for streamed text, decisions, cancellation, metadata and activity — `server/agent-wire.ts`

## Phase 2: User Story 1 - Submit and control a turn (Priority: P1)

**Goal** As a developer, I want to edit an agent request before sending and decide what the agent can do.

**Checkpoint** Two simultaneous submissions to one project yield at most one active turn, and a stale decision answers zero pending requests. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Select the native drivers in `server/codex-agent.ts`, `server/claude-agent.ts` and `server/devin-agent.ts` — `server/agents.ts`
- [x] T003 [US1] Reserve the project, stream replies, route questions and permissions and finalize cancellation — `server/chat.ts`
- [x] T004 [US1] Wire editable commands, keyboard submission and pending decision controls to their owning turn — `src/AgentChat.tsx`

## Phase 3: User Story 2 - Follow long-running work (Priority: P2)

**Goal** As a developer, I want to see recent actions and open documents the agent actually changed.

**Checkpoint** One start and result produce one row. Waiting past 15 minutes neither cancels the turn nor loses its outstanding question. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Normalize safe activity labels and targets for the driver callbacks — `server/agent-activity.ts`
- [x] T006 [US2] Update matching events, filter reported paths and store turn metadata — `server/chat.ts`
- [x] T007 [US2] Display expandable action states and prioritize waiting for input over current plan text — `src/TurnActivity.tsx`

## Phase 4: Regression coverage

- [x] T008 Drive protocol fixtures through a pending question, denial, cancellation and repeated activity events. Check persisted data for raw payloads — `tests/integrations.test.mjs`, `tests/reliability.test.mjs`, `tests/foundation.test.mjs`
- [ ] T009 Verify live Claude Code questions and permission decisions in an authenticated session and record outcomes separately from protocol fixtures — `tests/release-matrix.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
