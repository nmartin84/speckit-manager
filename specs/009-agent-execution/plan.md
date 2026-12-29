# Implementation Plan: Native agent execution and permissions

**Branch** `009-agent-execution` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Send an explicit request to the configured local agent, follow the live turn and answer native requests without losing control of edits. Define the shared driver contract for streamed text, decisions, cancellation, metadata and activity.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Store sanitized events and outcomes with the turn. Keep questions, approvals and current plan text in the active run.
- **Dependencies** [Project and feature conversations](../008-conversations/plan.md)
- **Boundary** Only one run may own a project at a time. After a restart, an interrupted worker must release the workspace before a conflicting operation starts.

## Constitution Check

[Project principles III, IV](../../.specify/memory/constitution.md) apply. Require explicit submission, correlate decisions and prevent overlapping project writers.

## Project Structure

[`server/agent-wire.ts`](../../server/agent-wire.ts) · [`server/agents.ts`](../../server/agents.ts) · [`server/codex-agent.ts`](../../server/codex-agent.ts) · [`server/claude-agent.ts`](../../server/claude-agent.ts) · [`server/devin-agent.ts`](../../server/devin-agent.ts) · [`server/chat.ts`](../../server/chat.ts) · [`src/AgentChat.tsx`](../../src/AgentChat.tsx) · [`server/agent-activity.ts`](../../server/agent-activity.ts) · [`src/TurnActivity.tsx`](../../src/TurnActivity.tsx)

## Implementation sequence

### 1. Submit and control a turn

Start turns through the chat turns endpoint after checking ownership, agent, project lock and stage. Dispatch Codex App Server, Claude Code stream JSON or Devin ACP through the local execution provider. Track pending requests in memory. Check both request and turn IDs for answers and the turn ID for cancellation.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Follow long-running work

Correlate native call IDs within the run. Keep the current step transient, store bounded descriptions and deduplicate path-operation pairs. Collapse to three recent actions while active and one afterward. Treat unconfirmed work as such when a turn ends.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Drive protocol fixtures through a pending question, denial, cancellation and repeated activity events. Check persisted data for raw payloads.

[`tests/integrations.test.mjs`](../../tests/integrations.test.mjs) · [`tests/reliability.test.mjs`](../../tests/reliability.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/integrations.test.mjs tests/reliability.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Verify live Claude Code questions and permission decisions in an authenticated session and record outcomes separately from protocol fixtures.

## Source notes

[Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 8](../../tasks/08-reliability-and-integration-testing.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md)
