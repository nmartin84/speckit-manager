# Feature Specification: Skill assignment, inventory and installation

**Feature Branch** `019-skill-installations` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 18](../../tasks/18-skills-management.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Choose which version of a skill belongs to each project and review the actual native files before changing them.

## User Scenarios & Testing

### User Story 1 - Inspect and assign skills (Priority: P1)

As a maintainer, I want to see which skill copy each project uses and pin different versions.

**Why this priority** Several native locations can provide the same skill name.

**Independent Test** Pin different revisions in two projects and compare inventory with a shared native copy before and after changing one agent.

#### Acceptance Scenarios

1. **Given** two registered projects, **When** I pin a different revision for each, **Then** each retains its choice after restart.
2. **Given** a changed project agent, **When** I refresh inventory, **Then** compatibility is recalculated without deleting the previous agent's files.

### User Story 2 - Approve native changes (Priority: P2)

As a maintainer, I want to know exactly what an install, repair, update or removal will change.

**Why this priority** One user-level change may affect several repositories.

**Independent Test** Preview two project destinations, approve one, then modify a target before applying the second preview. Compare receipts and live bytes.

#### Acceptance Scenarios

1. **Given** two proposed installations, **When** I approve just one destination, **Then** only that native copy changes.
2. **Given** a locally modified copy, **When** I save the customization or refresh the preview, **Then** the old approval cannot overwrite newer bytes.

### Edge Cases

An assigned skill can still be unavailable to the agent. Protect framework-owned copies and preserve unrelated or unmanaged files through updates and removal.

## Requirements

### Functional Requirements

- **FR-001** The system MUST reconcile managed, inherited, external and framework-owned copies with assignments and report missing, modified, unreadable or ambiguous locations.
- **FR-002** The system MUST allow independent assignments, pins, unassignment, picker visibility and explicit Codex native enablement changes with affected-project preview.
- **FR-003** The system MUST default to project scope and require workspace edit access for project installs. User scope requires explicit selection. Each preview MUST identify affected projects, additions, replacements, removals, retained files and local edits.
- **FR-004** The system MUST revalidate approvals, protect pinned versions, allow saving a customized managed project revision and recover interrupted replacements consistently.

### Key Entities

- **Assignment** — intended project revision, pin and visibility.
- **Observed copy** — path, agent, scope, ownership, health and availability.
- **Receipt** — managed destination and installed revision.

## Success Criteria

### Measurable Outcomes

- **SC-001** Two projects retain two independent pins after restart and hiding one picker entry changes zero native configuration files.
- **SC-002** Approving one of two destinations writes exactly one copy. Removing it preserves neighboring files and any inherited user installation.
