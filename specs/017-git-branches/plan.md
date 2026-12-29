# Implementation Plan: Git branches, merges and remotes

**Branch** `017-git-branches` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Manage local branches and synchronize a selected remote with explicit confirmation and visible conflict recovery. Resolve host Git in the authorized repository and share the project write lock across Git actions.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Host Git owns refs, merge state, remotes and credentials. The server holds a project operation lock.
- **Dependencies** [Git status, diffs and commits](../016-git-changes/plan.md)
- **Boundary** A feature's branch association is descriptive. Only an explicit checkout changes the working tree, and an external checkout must not discard an open draft.

## Constitution Check

[Project principles III, IV](../../.specify/memory/constitution.md) apply. Confirm targets and keep conflicts and local edits visible after failure.

## Project Structure

[`server/git.ts`](../../server/git.ts) · [`src/GitWorkspace.tsx`](../../src/GitWorkspace.tsx)

## Implementation sequence

### 1. Work with local branches

Check branch names with Git, require existing local targets for switch and merge and re-read the repository after a failed merge. Preserve the unmerged index and let the document editor surface draft conflicts.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Synchronize a remote

Use host Git with literal arguments. Fetch the selected remote, pull the current branch with merge semantics and push its explicit same-name ref without mirror or implicit tag behavior. Revalidate state and refresh after each operation.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Use two disposable clones and a local bare remote to exercise push cancellation, synchronization and an unresolved merge.

[`tests/onboarding-operations.test.mjs`](../../tests/onboarding-operations.test.mjs) · [`tests/reliability.test.mjs`](../../tests/reliability.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/onboarding-operations.test.mjs tests/reliability.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Verify authenticated HTTPS and SSH fetch, pull and push against disposable remotes and record Linux results separately.

## Source notes

[Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 14](../../tasks/14-git-workspace.md)
