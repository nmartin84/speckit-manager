# Implementation Plan: Project and feature conversations

**Branch** `008-conversations` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Organize independent discussions for a project and its features and resume the correct conversation after switching context. Persist conversation ownership and one initial General chat per project or feature scope and agent.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** SQLite chats and turns, with native history retained by each agent under its own session identifier.
- **Dependencies** [Feature creation, discovery and details](../006-feature-management/plan.md) · [Project identity and agent settings](../007-agent-settings/plan.md)
- **Boundary** A late response for the previous selection must never bind its transcript or composer to the newly selected feature.

## Constitution Check

[Project principles I–V](../../.specify/memory/constitution.md) apply. Keep history and native handles isolated by project, agent and conversation. Check native capabilities, preserve explicit approvals and verify keyboard interaction.

## Project Structure

[`server/store.ts`](../../server/store.ts) · [`server/main.ts`](../../server/main.ts) · [`src/AgentChat.tsx`](../../src/AgentChat.tsx) · [`server/chat.ts`](../../server/chat.ts)

## Implementation sequence

### 1. Organize discussions

Load the scoped chats collection, then fetch history by chat ID. Verify the project on each request. Keep title and stage edits separate from recorded execution evidence. Pause interaction during creation to avoid sending into the prior chat.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Continue a native session

Store the session handle on the owning chat. Reconstruct transcript rows with their turn metadata, images and creation associations, and supply the selected handle to the adapter on subsequent runs.

**Traceability** US2 · FR-003, FR-004 · SC-002

### 3. Send and adjust a request while the agent works

Share one submission path for the Send button and plain Enter in the message field. Leave Shift+Enter to the textarea. Keep cancellation independent. Send an active conversation's follow-up with its expected turn ID and validate project, chat, agent, archive state and live turn before writing to the existing process.

Use [Codex `turn/steer`](https://developers.openai.com/codex/app-server/#steer-an-active-turn) with the native thread and expected turn, Claude Code streaming user input and Devin `session/prompt` only when the CLI advertises [`cognition.ai/midTurnPrompts`](https://github.com/botiverse/oar/blob/main/docs/runtimes/devin.md). Expose readiness in history. Keep approval responses and workflow preparation separate. Report failed delivery without silently retrying. Save each follow-up with the reply offset and attachment positions so the transcript can interleave messages after restart.

**Traceability** US3 · FR-005, FR-006, FR-007 · SC-003, SC-004

### 4. Spot a running feature chat in the sidebar

Use the existing workspace refresh to read the running turn's conversation scope for this project. Match the full feature key in every component group. Keep this transient state separate from saved feature details and review status. Refresh when the open chat finishes and use the periodic workspace refresh for background conversations.

Replace the dot in the same position with an accessible ring, reuse the activity animation and honor reduced motion. Keep the review status in the tooltip and restore its dot when no turn is running for that feature.

**Traceability** US4 · FR-008, FR-009 · SC-005

## Verification

Switch chats during a delayed load, archive and restore a discussion and reopen distinct session histories.
Exercise keyboard submission, multiline editing, repeated keys, composition, simultaneous Send and Cancel controls, native delivery before completion, rejection, cancellation and transcript recovery with disposable projects and protocol fixtures.
Check sidebar ownership across feature and project switches, repeated component rows, reduced motion and restoration after terminal outcomes.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/integrations.test.mjs`](../../tests/integrations.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/integrations.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Verify an authenticated Claude Code turn and native resumption after reopening SQLite as tracked in milestone 3.

## Source notes

[Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md)
