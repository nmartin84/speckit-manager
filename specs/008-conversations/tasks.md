# Tasks: Project and feature conversations

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md).

## Phase 1: Foundation

- [x] T001 Persist conversation ownership and one initial General chat per project or feature scope and agent — `server/store.ts`

## Phase 2: User Story 1 - Organize discussions (Priority: P1)

**Goal** As a developer, I want separate conversations for project decisions and individual features.

**Checkpoint** With two projects and two features, switching during a delayed load sends zero prompts to the previous selection. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Validate ownership and route scoped chat listing, creation and edits — `server/main.ts`
- [x] T003 [US1] Bind chat selection, creation, metadata editing and archive controls to the active scope — `src/AgentChat.tsx`

## Phase 3: User Story 2 - Continue a native session (Priority: P2)

**Goal** As a returning developer, I want the next prompt to continue the right discussion.

**Checkpoint** Two conversations retain distinct histories and session identities through restart, and a follow-up recalls only its own earlier prompt. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Restore ordered turn history, native handles and legacy session records — `server/store.ts`
- [x] T005 [US2] Start or resume the session belonging to the selected conversation — `server/chat.ts`

## Phase 4: Regression coverage

- [x] T006 Switch chats during a delayed load, archive and restore a discussion and reopen distinct session histories — `tests/foundation.test.mjs`, `tests/integrations.test.mjs`
- [ ] T007 Verify an authenticated Claude Code turn and native resumption after reopening SQLite as tracked in milestone 3 — `tests/integrations.test.mjs`

## Phase 5: User Story 3 - Send and adjust a request while the agent works (Priority: P1)

**Goal** Send with plain Enter and deliver corrections to the active agent without stopping its work.

**Checkpoint** Two follow-ups reach one live process before completion, remain in transcript order after restart and never reach another turn. Only unmodified Enter submits a valid draft. (FR-005, FR-006, FR-007, SC-003, SC-004)

- [x] T008 [US3] Add native follow-up delivery and capability checks for Codex, Claude Code and Devin CLI — `server/agent-wire.ts`, `server/codex-agent.ts`, `server/claude-agent.ts`, `server/devin-agent.ts`
- [x] T009 [US3] Validate the active target, preserve the single-run guard and store ordered follow-ups — `server/main.ts`, `server/chat.ts`, `server/store.ts`, `shared/workspace.ts`
- [x] T010 [US3] Send on Enter, keep Shift+Enter for newlines, show Send and Cancel together and interleave follow-ups with agent output — `src/AgentChat.tsx`
- [x] T011 [US3] Cover keyboard guards, live delivery, pending decisions, rejected and stale sends, cancellation and restart — `tests/foundation.test.mjs`, `tests/integrations.test.mjs`

## Phase 6: User Story 4 - Spot a running feature chat in the sidebar (Priority: P2)

**Goal** Identify a feature with an active chat from any conversation in the project.

**Checkpoint** Each visible row for the running feature replaces its review dot with a spinner. Unrelated features retain their dots and the original dot returns when the turn ends. (FR-008, FR-009, SC-005)

- [x] T012 [US4] Expose the running turn's feature scope in the project workspace response — `server/feature-workspace.ts`, `shared/workspace.ts`
- [x] T013 [US4] Render a labeled spinner in the dot position, respect reduced motion and refresh on turn completion — `src/main.tsx`, `src/AgentChat.tsx`, `src/style.css`
- [x] T014 [US4] Verify ownership, navigation, grouped rows, reduced motion and restoration of review dots — `tests/foundation.test.mjs`, `tests/integrations.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
For US3, connect the native adapters and scoped API before enabling live submission in the composer. Run the browser and protocol tests together.
US4 uses the conversation ownership established in US1 and the turn lifecycle from US2. Verify the workspace scope before checking sidebar rendering.
