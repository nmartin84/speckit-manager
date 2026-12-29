# Implementation Plan: Framework discovery and project setup

**Branch** `005-framework-integration` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Recognize GitHub Spec Kit, Spec Kit Lean and SpecDD repositories and prepare the chosen project's native integration. Separate framework actions, scopes and artifacts from coding agent execution.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Framework manifests, templates and bootstrap files in the repository. Store the chosen framework and setup worker state in SQLite.
- **Dependencies** [Project registration and setup recovery](../003-project-registration/plan.md) · [System health and CLI installation](../004-system-health/plan.md)
- **Boundary** A detected framework can expose readable artifacts while the selected agent integration is missing. Offer repair without claiming the project is ready.

## Constitution Check

[Project principles II, III](../../.specify/memory/constitution.md) apply. Use installed native commands and bind project writes to a current setup preview.

## Project Structure

[`shared/workspace.ts`](../../shared/workspace.ts) · [`server/frameworks.ts`](../../server/frameworks.ts) · [`server/framework-cli.ts`](../../server/framework-cli.ts) · [`server/stages.ts`](../../server/stages.ts) · [`server/framework-setup.ts`](../../server/framework-setup.ts) · [`src/FrameworkControls.tsx`](../../src/FrameworkControls.tsx)

## Implementation sequence

### 1. Inspect an existing setup

Scan repository documents and permitted .specify metadata. Resolve manifest skills and legacy prompts for the selected adapter. Overlay the Specify inventory when available, hiding replaced base templates in Lean. Use bootstrap version and native contract actions for SpecDD.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Initialize, repair or update

Use GET, PUT and POST on the project framework-setup endpoint for preview, reuse and execution. Bind the token to tool paths, file contents and project selection. Recompute on apply, serialize writes and check each operation before continuing. Preserve Lean priority during preset updates.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Compare native action inventories and invalidate an approved preview with an external preset or bootstrap edit.

[`tests/integrations.test.mjs`](../../tests/integrations.test.mjs) · [`tests/onboarding-operations.test.mjs`](../../tests/onboarding-operations.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/integrations.test.mjs tests/onboarding-operations.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)
