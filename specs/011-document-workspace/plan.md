# Implementation Plan: Native document reading and editing

**Branch** `011-document-workspace` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Navigate feature artifacts, inspect structured specifications and edit repository files without losing drafts or overwriting newer content. Restrict reads and writes to contained regular .md, .markdown and .sdd documents within the 2 MiB limit.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Repository files hold saved text. Keep unsaved drafts in browser memory and compare against content revisions.
- **Dependencies** [Feature creation, discovery and details](../006-feature-management/plan.md)
- **Boundary** Reject redirected roots, symlink escapes, ignored paths and direct edits to protected skill packages. A missing file must not silently discard its draft.

## Constitution Check

[Project principles I, IV](../../.specify/memory/constitution.md) apply. Treat disk as authoritative and keep drafts available when the base changes.

## Project Structure

[`server/repository.ts`](../../server/repository.ts) · [`shared/specification.ts`](../../shared/specification.ts) · [`src/main.tsx`](../../src/main.tsx) · [`src/document-reader.ts`](../../src/document-reader.ts) · [`src/DocumentPane.tsx`](../../src/DocumentPane.tsx) · [`src/style.css`](../../src/style.css)

## Implementation sequence

### 1. Read native artifacts

Use artifactTabs to group paths and include links once. Derive available stages for missing outputs. Render Markdown with raw HTML off and parse SpecDD headings natively. Keep the selected path visible when switching among multiple files.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Save or reconcile edits

Keep in-memory drafts per project document through pane changes. Compare the polled disk revision with the draft base and block stale saves. Use a null base for creation and check project idleness and package ownership before writes.

**Traceability** US2 · FR-003, FR-004 · SC-002

### 3. See each file's review status (planned)

Choose a badge layout from the existing document tab mockups before styling the segments. Resolve statuses from Workspace.reviews on refresh, including directly opened documents. Preserve drafts, missing-file actions and path selection.

**Traceability** US3 · FR-005, FR-006 · SC-003

## Verification

Race two document saves and toggle a real task beside a fenced example while preserving line endings.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/reliability.test.mjs`](../../tests/reliability.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/reliability.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 12](../../tasks/12-document-workspace-and-review.md)
