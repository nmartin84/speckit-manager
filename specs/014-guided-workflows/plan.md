# Implementation Plan: Guided stages and implementation recovery

**Branch** `014-guided-workflows` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Identify the next eligible stage from live project evidence and resume partial work without losing checked tasks. Register built-in and specification-review variants for standard Kit, Lean and SpecDD.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Use SQLite selections, progress and execution records alongside fresh reads of native artifacts.
- **Dependencies** [Feature creation, discovery and details](../006-feature-management/plan.md) · [Native agent execution and permissions](../009-agent-execution/plan.md) · [Anchored feedback and revision approval](../013-document-review/plan.md)
- **Boundary** An output file alone cannot satisfy a missing approval, unresolved requirement or failed mandatory checkpoint. Stale prompts must be prepared again.

## Constitution Check

[Project principles II, III](../../.specify/memory/constitution.md) apply. Validate repository evidence independently of execution history and require a deliberate submission.

## Project Structure

[`server/workflows.ts`](../../server/workflows.ts) · [`src/WorkflowControls.tsx`](../../src/WorkflowControls.tsx) · [`src/AgentChat.tsx`](../../src/AgentChat.tsx) · [`server/feature-workspace.ts`](../../server/feature-workspace.ts)

## Implementation sequence

### 1. Choose a valid next action

Construct Kit stages from constitution through implementation, including installed clarify, checklist, analyze and converge. Use initialize, create, refine, review, implement, verify and update for SpecDD. Evaluate in dependency order and render in configured order. Preserve the originating feature pin for project actions.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Continue partial implementation

Persist input fingerprints and submitted outcomes by scope. Bind Keep tasks to the planning baseline and current task revision. Permit reuse of valid artifacts while retaining hard gates. Direct the agent to verify completion when everything is checked and ask before proceeding past incomplete requirements checklists.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Interrupt implementation after a checkbox change, alter a planning input and resume with retained progress.

[`tests/workflows.test.mjs`](../../tests/workflows.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/integrations.test.mjs`](../../tests/integrations.test.mjs)

Build with `npm run build` and run `node --test tests/workflows.test.mjs tests/foundation.test.mjs tests/integrations.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 5](../../tasks/05-guided-workflows.md) · [Milestone 11](../../tasks/11-workflow-rail-and-builder.md)
