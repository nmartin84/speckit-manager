# Implementation Plan: Native skills in chat and workflow stages

**Branch** `020-skill-invocation` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Select an invocable native skill in chat or attach a portable skill requirement to a workflow stage. Distinguish portable workflow references from resolved local bindings and agent-specific mentions.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Store portable references with workflow versions. Derive concrete bindings from the current project inventory.
- **Dependencies** [Native agent execution and permissions](../009-agent-execution/plan.md) · [Custom workflow builder and versions](../015-workflow-builder/plan.md) · [Skill assignment, inventory and installation](../019-skill-installations/plan.md)
- **Boundary** A disk copy alone cannot establish native support. If the active agent or selected copy changes between preparation and submission, refresh discovery before running.

## Constitution Check

[Project principles II, III](../../.specify/memory/constitution.md) apply. Resolve skills using native evidence and recheck the chosen copy at explicit submission.

## Project Structure

[`shared/skills.ts`](../../shared/skills.ts) · [`src/AgentChat.tsx`](../../src/AgentChat.tsx) · [`server/chat.ts`](../../server/chat.ts) · [`server/skill-adapters.ts`](../../server/skill-adapters.ts) · [`src/WorkflowEditor.tsx`](../../src/WorkflowEditor.tsx) · [`server/workflows.ts`](../../server/workflows.ts) · [`src/WorkflowControls.tsx`](../../src/WorkflowControls.tsx)

## Implementation sequence

### 1. Invoke a chosen skill

Bind Codex dollar mentions to paths in the actual working directory and recheck on new and resumed sessions. Use one leading slash command for Claude Code or Devin. Check Claude writable availability and Devin user triggers and active ACP commands. Never replace native invocation with pasted skill text.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Gate a workflow stage

Validate stage references when editing or importing. Resolve against refreshed project inventory during evaluation and again on submission. Attach supported invocations to the prepared prompt and direct missing required packages to the Skills view.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Drop edited-out mentions, reject stale copies and check required and recommended stage gates separately.

[`tests/workflows.test.mjs`](../../tests/workflows.test.mjs) · [`tests/integrations.test.mjs`](../../tests/integrations.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/workflows.test.mjs tests/integrations.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Complete milestone 18.20 across the three agents on Windows and Linux with isolated homes, new and resumed sessions and recorded unsupported cases.
- Finish the AC01–AC15 browser matrix in `tasks/18-skills-management.md` including keyboard use, both themes, two projects, agent switching and restart.

## Source notes

[Milestone 18](../../tasks/18-skills-management.md)
