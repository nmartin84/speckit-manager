# Implementation Plan: Project identity and agent settings

**Branch** `007-agent-settings` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Choose a project agent and edit permission, then tailor model and reasoning choices to individual features. Query native model options and distinguish supported effort levels from model variants.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** SQLite project defaults and scoped feature_settings entries. Fetch model capabilities from local agents.
- **Dependencies** [Project registration and setup recovery](../003-project-registration/plan.md) · [System health and CLI installation](../004-system-health/plan.md)
- **Boundary** An unavailable catalog must leave native defaults usable. Do not guess an effort level or silently accept an incompatible inherited override.

## Constitution Check

[Project principles II, III](../../.specify/memory/constitution.md) apply. Validate supported settings against the current agent and require explicit elevation of write access.

## Project Structure

[`server/catalog.ts`](../../server/catalog.ts) · [`src/AgentSettings.tsx`](../../src/AgentSettings.tsx) · [`server/store.ts`](../../server/store.ts) · [`server/main.ts`](../../server/main.ts) · [`src/main.tsx`](../../src/main.tsx)

## Implementation sequence

### 1. Set project defaults

Keep project identity edits separate from `agent-settings`. Codex uses read-only or workspace-write sandboxing, Claude uses restricted tools or manual permissions, and Devin uses Ask or Code mode. Check expectedAgent and current catalog at save. Within one transaction reset overrides only on a confirmed change, ensure the new agent has a chat and re-evaluate framework and skill readiness on refresh.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Override one feature

Resolve feature_settings against project values at read and turn start. Use the same dialog from the feature header, workflow selector or model picker. Restore launcher focus on close and keep unsaved selections local.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Exercise feature inheritance, canceled and blocked switches and an idle confirmed agent change.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/integrations.test.mjs`](../../tests/integrations.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/integrations.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)
