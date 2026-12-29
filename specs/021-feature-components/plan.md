# Implementation Plan: Group features by component

[Specification](spec.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Technical context

Extend [feature management](../006-feature-management/plan.md). Keep component names in the existing project and feature details JSON in SQLite. Older rows default to an empty list. A client that omits the field preserves assignments. An explicit empty array clears them.

## Assignment and discovery

Use [the project index](../../shared/components.ts) to count assignments and reuse the existing spelling for each name. Validate input in [the feature editor](../../server/feature-workspace.ts) and restore it during [workspace discovery](../../server/store.ts). This follows the [local ownership and integrity principles](../../.specify/memory/constitution.md).

The [title picker](../../src/ComponentPicker.tsx) sends one assignment change at a time to `PATCH /api/projects/:id/features` with the feature key, component name and desired assignment state. Update only the components field in the stored JSON. Apply the returned names to the active workspace and retain the previous selection on failure.

## Navigation

Both entry points for [Feature details](../../src/FrameworkControls.tsx) accept typed names and provide buttons for existing components. Build the [sidebar groups](../../src/main.tsx) from the project index. Append unassigned features under Others. Each entry uses the original feature key so the same feature opens the same workspace from any group. Filtering and collapsing affect only navigation.

## Verification

Build with `npm run build`. Run `node --test --test-name-pattern="component filters|native stage prerequisites" tests/foundation.test.mjs tests/integrations.test.mjs` with Chromium available. Check desktop and phone placement, keyboard and pointer actions, retry after a failed save, draft preservation, case handling, counts, clearing and persistence across a database restart.
