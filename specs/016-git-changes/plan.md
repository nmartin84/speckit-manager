# Implementation Plan: Git status, diffs and commits

**Branch** `016-git-changes` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Inspect the working tree or a feature's files, choose what belongs in the index and commit the reviewed staged content. Define Git state, per-path status and confirmation rules for potentially destructive index changes.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Read status, history and diffs from host Git. Use the real index for staging and the repository for commits.
- **Dependencies** [Project registration and setup recovery](../003-project-registration/plan.md) · [Native document reading and editing](../011-document-workspace/plan.md)
- **Boundary** A stale status token or active project writer blocks mutation. Missing Git or a non-repository must leave document work available.

## Constitution Check

[Project principles I, III](../../.specify/memory/constitution.md) apply. Show the exact index and recheck the reviewed repository state before committing.

## Project Structure

[`shared/git.ts`](../../shared/git.ts) · [`server/git.ts`](../../server/git.ts) · [`src/GitChanges.tsx`](../../src/GitChanges.tsx) · [`src/GitWorkspace.tsx`](../../src/GitWorkspace.tsx)

## Implementation sequence

### 1. Compare changes

Query project git and git/diff using the configured executable. Compare HEAD to index or index to worktree with external diff and text conversion disabled. Limit untracked previews to verified regular files up to 1 MiB and distinguish an empty tree from HEAD.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Commit a selected set

Serialize writes through the project lock. Re-read state before acting. Use git add, restore --staged or initial rm --cached as appropriate. Commit the current index with a nonblank message of at most 4,000 characters.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Compare separate staged and unstaged edits, then unstage one of two files and inspect the resulting commit.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/onboarding-operations.test.mjs`](../../tests/onboarding-operations.test.mjs) · [`tests/reliability.test.mjs`](../../tests/reliability.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/onboarding-operations.test.mjs tests/reliability.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 14](../../tasks/14-git-workspace.md)
