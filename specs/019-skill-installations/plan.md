# Implementation Plan: Skill assignment, inventory and installation

**Branch** `019-skill-installations` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Choose which version of a skill belongs to each project and review the actual native files before changing them. Resolve project, user and enabled import roots according to the selected agent and platform.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Keep assignments and receipts in SQLite. Native copies and user-level configuration live in adapter-specific locations.
- **Dependencies** [Project identity and agent settings](../007-agent-settings/plan.md) · [Skills Library and package editor](../018-skills-library/plan.md)
- **Boundary** An assigned skill can still be unavailable to the agent. Protect framework-owned copies and preserve unrelated or unmanaged files through updates and removal.

## Constitution Check

[Project principles III, IV](../../.specify/memory/constitution.md) apply. Require approval per destination and retain recovery data until installation is verified.

## Project Structure

[`server/skill-adapters.ts`](../../server/skill-adapters.ts) · [`server/skill-inventory.ts`](../../server/skill-inventory.ts) · [`server/skill-configuration.ts`](../../server/skill-configuration.ts) · [`src/ProjectSkills.tsx`](../../src/ProjectSkills.tsx) · [`server/skill-installation.ts`](../../server/skill-installation.ts) · [`src/SkillsLibrary.tsx`](../../src/SkillsLibrary.tsx)

## Implementation sequence

### 1. Inspect and assign skills

Merge filesystem evidence, framework manifests, receipts and native catalogs by destination. Distinguish visibility in the picker from native configuration. Bind Codex configuration changes to the writable layer version and the exact selected path. Route framework actions back to setup.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Approve native changes

Bind preview tokens to agent, scope, destination, source revision and live manifest. Recheck ancestors during apply. Stage replacement, verify bytes and reconcile the receipt or recover the previous tree on restart. Treat unassignment, library removal and disk removal as separate operations.

**Traceability** US2 · FR-003, FR-004 · SC-002

## Verification

Change a previewed destination, test independent pins, interrupt replacement and verify shared-copy preservation.

[`tests/skills.test.mjs`](../../tests/skills.test.mjs) · [`tests/foundation.test.mjs`](../../tests/foundation.test.mjs)

Build with `npm run build` and run `node --test tests/skills.test.mjs tests/foundation.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 18](../../tasks/18-skills-management.md)
