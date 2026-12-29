# Implementation Plan: System health and CLI installation

**Branch** `004-system-health` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Identify missing or incompatible tools and install, repair or update supported framework CLIs with explicit approval. Define the supported tool inventory and platform-specific readiness rules.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Saved paths and installation locks in SQLite. Isolated CLI files live under the profile's tools directory.
- **Dependencies** [Local server and workspace storage](../001-local-runtime/plan.md)
- **Boundary** An invalid executable override must stay visible as a failure until corrected or cleared. Never silently substitute another executable.

## Constitution Check

[Project principles II, III](../../.specify/memory/constitution.md) apply. Report observed capabilities and verify each approved tool change before exposing it to projects.

## Project Structure

[`shared/environment.ts`](../../shared/environment.ts) · [`server/environment.ts`](../../server/environment.ts) · [`src/SystemHealth.tsx`](../../src/SystemHealth.tsx) · [`server/installation.ts`](../../server/installation.ts) · [`src/ToolInstallation.tsx`](../../src/ToolInstallation.tsx)

## Implementation sequence

### 1. Diagnose readiness

Combine host probes with assessTools. Apply the SpecDD Node 22 floor separately from the app runtime, Python 3.11 where Specify needs it, and PowerShell 5.1 for Windows Kit scripts. Require the package manager for a missing CLI in isolated mode.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Approve a managed installation

Use `/api/environment/install` to bind the preview to current paths, version and operation. Reserve the tool during execution beneath the profile tools directory. Pin repairs to a known current version and re-probe the exact output before updating paths.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Vary platform and tool overrides, cancel an install preview and verify that manual mode disables execution.

[`tests/environment.test.mjs`](../../tests/environment.test.mjs) · [`tests/onboarding-operations.test.mjs`](../../tests/onboarding-operations.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/environment.test.mjs tests/onboarding-operations.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Supplement rule coverage with live Linux discovery including SpecDD and record version and path evidence in `tasks/02-environment-and-onboarding.md`.

## Source notes

[Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)
