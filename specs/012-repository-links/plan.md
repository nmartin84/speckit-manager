# Implementation Plan: Open repository links on the desktop

**Branch** `012-repository-links` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Open files referenced in chat or a document preview with the repository host's default desktop application. Classify repository references separately from web, email and fragment links.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Resolve the original href at activation time. No separate link database is needed.
- **Dependencies** [Native document reading and editing](../011-document-workspace/plan.md)
- **Boundary** In LAN mode the file opens on the machine running Spec Manager. A missing desktop association must yield a visible error.

## Constitution Check

[Project principles III, IV](../../.specify/memory/constitution.md) apply. Require user activation and resolve a safe local file before any desktop handoff.

## Project Structure

[`shared/repository-link.ts`](../../shared/repository-link.ts) · [`src/main.tsx`](../../src/main.tsx) · [`src/repository-links.ts`](../../src/repository-links.ts) · [`server/repository.ts`](../../server/repository.ts) · [`server/open-file.ts`](../../server/open-file.ts) · [`server/main.ts`](../../server/main.ts)

## Implementation sequence

### 1. Resolve the intended file

Preserve the original local href through Markdown rendering and send it with the optional source to POST open-file for the selected project. Decode and strip location suffixes on the host before resolving the base directory.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Use a safe desktop association

Run resolveFileLink before openDesktopFile. Pass the filename as data to a fixed Windows association check or as a single argument to open or xdg-open. Surface request failures in the originating view.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Exercise nested links and host association dispatch with spaces, blocked targets and a missing file.

[`tests/repository-links.test.mjs`](../../tests/repository-links.test.mjs)

Build with `npm run build` and run `node --test tests/repository-links.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 17](../../tasks/17-open-repository-file-links.md)
