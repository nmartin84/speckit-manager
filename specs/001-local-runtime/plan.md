# Implementation Plan: Local server and workspace storage

**Branch** `001-local-runtime` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Run Spec Manager on the repository host and reopen the same projects and history across launches. Load launch settings and serve the built Vite application and JSON API from one listener.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** SQLite in the selected profile directory. Keep launch configuration in the host environment or JSON file.
- **Dependencies** Entry point for the local application.
- **Boundary** LAN access shares the host's workspace and permissions with every reachable client. Origin checks do not authenticate individual users.

## Constitution Check

[Project principles I, IV](../../.specify/memory/constitution.md) apply. Keep the workspace on its host, limit default exposure and preserve durable state during recovery.

## Project Structure

[`server/main.ts`](../../server/main.ts) · [`server/listen-host.ts`](../../server/listen-host.ts) · [`server/store.ts`](../../server/store.ts)

## Implementation sequence

### 1. Start a local session

Resolve the host flag independently of port configuration. Compute allowed authorities from the bound interface and local addresses, then check them at the HTTP boundary before dispatch. Serve only the application entry point and allowed assets.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Recover the same profile

Resolve spec-manager.local.json before opening SQLite. Create the chosen directory, initialize or migrate tables and track native workers so a new process can recover interrupted work without launching competing writers.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Use temporary home and launch directories, then probe default and opt-in listeners with matching and unrelated origins.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/reliability.test.mjs`](../../tests/reliability.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/reliability.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

### Remaining verification

- Complete the Windows and Linux launch and end-to-end matrix from `tasks/08-reliability-and-integration-testing.md`, including paths with spaces and all 21 product checks. Record unverified pairs separately.
- Finish the cross-platform listener, linked install path, literal process argument and native permission checks from milestone 8.

## Source notes

[Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 8](../../tasks/08-reliability-and-integration-testing.md)
