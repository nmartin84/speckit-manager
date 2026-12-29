# Implementation Plan: Custom workflow builder and versions

**Branch** `015-workflow-builder` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Design reusable workflows, publish immutable versions and control which features move to them. Model editable stage definitions, version transitions and deletion previews.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Store definitions, versions, pins and stage history in SQLite. JSON export carries the portable definition.
- **Dependencies** [Guided stages and implementation recovery](../014-guided-workflows/plan.md)
- **Boundary** Names are insufficient identifiers. Two custom workflows with the same name must remain independently selectable and deletable.

## Constitution Check

[Project principles II, IV](../../.specify/memory/constitution.md) apply. Validate definitions against native actions and keep published versions stable for assigned features.

## Project Structure

[`shared/workspace.ts`](../../shared/workspace.ts) · [`src/WorkflowEditor.tsx`](../../src/WorkflowEditor.tsx) · [`server/workflow-templates.ts`](../../server/workflow-templates.ts) · [`server/workflows.ts`](../../server/workflows.ts)

## Implementation sequence

### 1. Design and publish

Use the Workflows page to edit an ordered definition with command, prompt, manual review and artifact stages. Import into the editor without publishing. Validate one to 100 stages and reject stale parent versions before appending a numbered version.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Manage assignments and removal

Compare current and proposed workflow selections on the server. Revalidate the preview when applying a transition. For removal, enumerate every version by template identity, recheck references in the transaction and retain labels on historical turns.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Round-trip a custom workflow, reject a cycle, upgrade one pin and verify deletion guards across versions.

[`tests/workflows.test.mjs`](../../tests/workflows.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/workflows.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 6](../../tasks/06-custom-workflows.md) · [Milestone 11](../../tasks/11-workflow-rail-and-builder.md)
