# Feature Specification: Custom workflow builder and versions

**Feature Branch** `015-workflow-builder` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 6](../../tasks/06-custom-workflows.md) · [Milestone 11](../../tasks/11-workflow-rail-and-builder.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Design reusable workflows, publish immutable versions and control which features move to them.

## User Scenarios & Testing

### User Story 1 - Design and publish (Priority: P1)

As a maintainer, I want to build a process from native commands, prompts and human checks.

**Why this priority** A validated reusable definition is the basis for consistent execution.

**Independent Test** Round-trip a workflow with a manual checkpoint, then introduce a dependency cycle in a copy of its exported definition.

#### Acceptance Scenarios

1. **Given** a copied built-in workflow, **When** I add a review and reusable prompt then export and import JSON, **Then** the order and stage rules survive.
2. **Given** a prerequisite cycle or unavailable command, **When** I try to publish, **Then** the affected stage is identified.

### User Story 2 - Manage assignments and removal (Priority: P2)

As a project owner, I want to upgrade one feature without disturbing another.

**Why this priority** Old executions need a stable record of which process ran.

**Independent Test** Publish two versions, move only one of two features and try deleting both the assigned template and an unused namesake.

#### Acceptance Scenarios

1. **Given** two features using version one, **When** I publish version two and apply a preview for one feature, **Then** the other remains on version one.
2. **Given** a workflow used by a project default or feature, **When** I request deletion, **Then** all blocking assignments are listed.

### Edge Cases

Names are insufficient identifiers. Two custom workflows with the same name must remain independently selectable and deletable.

## Requirements

### Functional Requirements

- **FR-001** The system MUST support creating, duplicating, naming, enabling, disabling, reordering and removing stages with prerequisites, scope, inputs, outputs, skills and suggested next actions.
- **FR-002** The system MUST validate imports and publication for framework compatibility, enabled dependencies, command availability, cycles and completion rules.
- **FR-003** The system MUST separate publication from default selection and feature assignment, preview progress changes and retain prior execution history on transition.
- **FR-004** The system MUST protect built-ins and assigned versions and require confirmation to delete all versions and stage progress of an unused custom workflow while preserving chats and files.

### Key Entities

- **Template** — project and framework identity with numbered versions.
- **Stage definition** — stable ID, kind, dependencies, validation, completion and next actions.
- **Assignment** — project default or feature pin to a specific version.

## Success Criteria

### Measurable Outcomes

- **SC-001** A valid export and import preserves the stage graph. Cyclic and incompatible imports create zero published versions.
- **SC-002** After restart one feature uses each version. Confirmed deletion of an unassigned namesake removes zero chats, repository files or unrelated templates.
