# Implementation Plan: Skills Library and package editor

**Branch** `018-skills-library` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Build a searchable collection of reusable skills from complete packages and edit revisions independently of installation. Define source, package, revision and file metadata including digests and executable flags.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Store revision trees under the profile skill-library directory and index packages and manifests in SQLite.
- **Dependencies** [Local server and workspace storage](../001-local-runtime/plan.md) · [Workspace navigation and preferences](../002-workspace-layout/plan.md)
- **Boundary** Treat imported content as inert data. Reject unsafe paths, links, conflicting entries and invalid package metadata before publishing any revision.

## Constitution Check

[Project principles I, IV](../../.specify/memory/constitution.md) apply. Preserve original package bytes and isolate library publication from native execution.

## Project Structure

[`shared/skills.ts`](../../shared/skills.ts) · [`server/skill-sources.ts`](../../server/skill-sources.ts) · [`server/skill-packages.ts`](../../server/skill-packages.ts) · [`src/SkillsLibrary.tsx`](../../src/SkillsLibrary.tsx) · [`src/SkillEditor.tsx`](../../src/SkillEditor.tsx) · [`server/skill-api.ts`](../../server/skill-api.ts) · [`server/skill-library.ts`](../../server/skill-library.ts)

## Implementation sequence

### 1. Import and browse packages

Use the skills API to inspect sources, read committed Git blobs without checkout and validate ZIP entries with yauzl. Bound packages to 512 entries, 4 MiB per file, 12 MiB expanded and 16 MiB per archive. Store immutable trees beneath the metadata directory and index them in SQLite.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Author a revision

Read file bytes by package ID and revision. Apply explicit additions, replacements and removals to a new PackageTree. Validate the complete result, then publish using the expected latest revision. Keep imported source history for later update comparisons.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Compare source formats, reject malformed archives and preserve binary assets and provenance across concurrent edits.

[`tests/skills.test.mjs`](../../tests/skills.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/skills.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 18](../../tasks/18-skills-management.md)
