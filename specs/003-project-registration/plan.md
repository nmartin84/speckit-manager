# Implementation Plan: Project registration and setup recovery

**Branch** `003-project-registration` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Open a local directory, create a project or clone a repository and resume any remaining setup later. Validate source, destination and agent selection before filesystem mutations.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Canonical roots and defaults in SQLite, source trees and Git metadata in project directories.
- **Dependencies** [Local server and workspace storage](../001-local-runtime/plan.md) · [Workspace navigation and preferences](../002-workspace-layout/plan.md)
- **Boundary** A failed clone may leave files in the destination. Preserve anything written there and explain how to inspect it before retrying.

## Constitution Check

[Project principles I, IV](../../.specify/memory/constitution.md) apply. Only register an authorized root and keep host credentials out of the registration record.

## Project Structure

[`server/onboarding.ts`](../../server/onboarding.ts) · [`src/Register.tsx`](../../src/Register.tsx) · [`src/FrameworkControls.tsx`](../../src/FrameworkControls.tsx)

## Implementation sequence

### 1. Register a working directory

POST /api/projects resolves the existing root or exclusively creates a child under a verified parent. Run host Git with separate arguments, skip recursive submodules and insert the project after setup succeeds.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Resume configuration

Combine `/api/onboarding/detect`, `/api/onboarding/models` and `/api/onboarding/git` with live environment checks. Persist registration independently of the framework operation and derive readiness again when the workspace reopens.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Register an existing root, a new Git folder and a clone, then reopen an incomplete setup after restart.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/onboarding-operations.test.mjs`](../../tests/onboarding-operations.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/onboarding-operations.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Verify authenticated SSH cloning with host credentials in a disposable destination and record the result in `tasks/02-environment-and-onboarding.md`.

## Source notes

[Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)
