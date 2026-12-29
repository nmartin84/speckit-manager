# Implementation Plan: Feature creation, discovery and details

**Branch** `006-feature-management` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Turn a native specification into a selectable feature with its own context, progress and related documents. Group Kit artifacts by feature directory and SpecDD contracts by containing folder.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Repository artifacts supply content. SQLite stores creation baselines, reconciled feature keys and overrides.
- **Dependencies** [Framework discovery and project setup](../005-framework-integration/plan.md)
- **Boundary** When several new specifications match one request, report the ambiguity and leave the request unassociated. Never infer ownership from the first result.

## Constitution Check

[Project principles I, II](../../.specify/memory/constitution.md) apply. Derive identity from native artifacts and include only permitted feature context in the selected action.

## Project Structure

[`server/frameworks.ts`](../../server/frameworks.ts) · [`server/feature-workspace.ts`](../../server/feature-workspace.ts) · [`server/store.ts`](../../server/store.ts) · [`src/FrameworkControls.tsx`](../../src/FrameworkControls.tsx)

## Implementation sequence

### 1. Create a native feature

POST to the project features resource creates a project chat. Share prepareTurn with direct chat, record the starting files and reconcile a completed turn during workspace refresh. Give individually created SpecDD contracts file identities even in a shared folder.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Inspect and associate work

Respect configured and remembered Kit directories. Merge saved details over discovered summaries and inspect documents outside samples. Resolve SpecDD parents through the CLI or directory conventions and include Owns, Can modify, Must not and Forbids sections in context.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Check native discovery, scoped progress, linked boundaries and stable identity after creation and refresh.

[`tests/integrations.test.mjs`](../../tests/integrations.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/integrations.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)
