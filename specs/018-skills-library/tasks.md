# Tasks: Skills Library and package editor

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 18](../../tasks/18-skills-management.md).

## Phase 1: Foundation

- [x] T001 Define source, package, revision and file metadata including digests and executable flags — `shared/skills.ts`

## Phase 2: User Story 1 - Import and browse packages (Priority: P1)

**Goal** As a skill author, I want to inspect and organize packages before assigning them to projects.

**Checkpoint** Importing identical content from directory, ZIP and Git yields matching file bytes with zero writes to native agent roots. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Acquire the selected tree from a directory, archive or Git source — `server/skill-sources.ts`
- [x] T003 [US1] Validate paths, sizes, frontmatter and complete manifests without executing imported files — `server/skill-packages.ts`
- [x] T004 [US1] Expose search, filters, category, source comparison and reviewed library removal — `src/SkillsLibrary.tsx`

## Phase 3: User Story 2 - Author a revision (Priority: P2)

**Goal** As a skill author, I want to edit instructions and supporting assets together.

**Checkpoint** A single instructions edit changes exactly one file digest and a concurrent stale edit publishes zero extra revisions. (FR-003, FR-004, SC-002)

- [x] T005 [US2] Provide package tree editing, file preview and draft preservation on conflicts — `src/SkillEditor.tsx`
- [x] T006 [US2] Apply bounded edits to the chosen revision and preserve unchanged entries — `server/skill-api.ts`
- [x] T007 [US2] Publish immutable revisions with provenance and concurrency checks — `server/skill-library.ts`

## Phase 4: Regression coverage

- [x] T008 Compare source formats, reject malformed archives and preserve binary assets and provenance across concurrent edits — `tests/skills.test.mjs`, `tests/foundation.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
