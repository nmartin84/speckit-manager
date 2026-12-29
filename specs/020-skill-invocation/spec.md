# Feature Specification: Native skills in chat and workflow stages

**Feature Branch** `020-skill-invocation` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 18](../../tasks/18-skills-management.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Select an invocable native skill in chat or attach a portable skill requirement to a workflow stage.

## User Scenarios & Testing

### User Story 1 - Invoke a chosen skill (Priority: P1)

As a developer, I want to select a skill, edit the prompt and decide when it runs.

**Why this priority** An incorrect or stale native selection could run unintended instructions.

**Independent Test** Select a skill, remove its mention and send plain text. Repeat with the skill retained and inspect the native selection.

#### Acceptance Scenarios

1. **Given** a prepared skill mention, **When** I remove the mention before sending, **Then** the removed binding is excluded.
2. **Given** a changed native copy, **When** I submit an older draft, **Then** the stale binding is refused.

### User Story 2 - Gate a workflow stage (Priority: P2)

As a workflow author, I want to distinguish essential skills from helpful suggestions.

**Why this priority** Portability requires resolving each reference in the destination project.

**Independent Test** Assign a stage with required and recommended skills and remove each copy separately. Compare eligibility before and after restoring the requirement.

#### Acceptance Scenarios

1. **Given** a workflow with a required package, **When** I remove its callable copy, **Then** the affected stage explains how to restore access.
2. **Given** a missing recommendation, **When** I prepare the stage, **Then** the draft remains available.

### Edge Cases

A disk copy alone cannot establish native support. If the active agent or selected copy changes between preparation and submission, refresh discovery before running.

## Requirements

### Functional Requirements

- **FR-001** The system MUST list effective skills alongside framework commands and allow editing or discarding a draft without starting a turn.
- **FR-002** The system MUST revalidate the exact native copy at send, honor per-agent restrictions and reject unsupported image or command combinations.
- **FR-003** The system MUST store required and recommended references and invocation instructions in published and exported workflow definitions without host-specific bindings.
- **FR-004** The system MUST resolve skills for the current project, explain unavailable dependencies and refresh stage eligibility after remediation.

### Key Entities

- **Binding** — native name, destination and fingerprint for one prepared request.
- **Stage reference** — package identity, source, name and required or recommended level.

## Success Criteria

### Measurable Outcomes

- **SC-001** Discarding a draft runs zero commands. One supported selection reaches the matching agent copy and a changed destination starts zero stale invocations.
- **SC-002** Removing one required skill blocks its stage, restoring it clears the skill gate, and removing a recommendation blocks zero stages.
