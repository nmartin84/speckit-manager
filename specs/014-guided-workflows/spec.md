# Feature Specification: Guided stages and implementation recovery

**Feature Branch** `014-guided-workflows` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 5](../../tasks/05-guided-workflows.md) · [Milestone 11](../../tasks/11-workflow-rail-and-builder.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Identify the next eligible stage from live project evidence and resume partial work without losing checked tasks.

## User Scenarios & Testing

### User Story 1 - Choose a valid next action (Priority: P1)

As a developer, I want the workflow to explain what is ready and why another stage is blocked.

**Why this priority** A suggested action must respect actual repository state and the selected workflow.

**Independent Test** Compare the same feature under standard and review-required workflows before and after approving its specification.

#### Acceptance Scenarios

1. **Given** a specification with outstanding questions, **When** I inspect a dependent stage, **Then** the blocking reason appears.
2. **Given** an eligible stage, **When** I select it and edit the prepared request, **Then** execution waits for explicit submission.

### User Story 2 - Continue partial implementation (Priority: P2)

As a developer, I want to keep valid progress after an interruption or a changed plan.

**Why this priority** Regenerating completed work can discard checked items and reviewer decisions.

**Independent Test** Interrupt after one checkbox change, edit a planning input and reopen the feature. Inspect the resume request and the existing task list.

#### Acceptance Scenarios

1. **Given** a failed implementation with checked tasks, **When** I restart and choose Resume implementation, **Then** the draft directs the agent to the remaining work.
2. **Given** changed planning inputs and a valid task list, **When** I explicitly keep the existing list, **Then** its checkbox progress survives.

### Edge Cases

An output file alone cannot satisfy a missing approval, unresolved requirement or failed mandatory checkpoint. Stale prompts must be prepared again.

## Requirements

### Functional Requirements

- **FR-001** The system MUST display the pinned workflow, keyboard-accessible stepper, prerequisite reasons, evidence, suggested actions and review links.
- **FR-002** The system MUST evaluate project and feature stages against installed commands, required artifacts, outstanding items, approvals, tasks and execution history.
- **FR-003** The system MUST support skipping optional feature steps, revisiting prior stages, retrying failures and detecting stale dependent work.
- **FR-004** The system MUST allow eligible Kit implementation to resume from the current task file and offer explicit retention or regeneration after planning changes.

### Key Entities

- **Stage** — scope, prerequisites, action, inputs, outputs, validation and optionality.
- **Progress** — selected workflow, execution, input revisions, skip and retry evidence.

## Success Criteria

### Measurable Outcomes

- **SC-001** A blocked stage yields zero executable drafts. Selecting a ready stage starts zero runs and submitting it starts one.
- **SC-002** A retry after a quickstart edit preserves every previously checked item, and no planning stage is automatically rerun.
