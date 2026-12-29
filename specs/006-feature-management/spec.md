# Feature Specification: Feature creation, discovery and details

**Feature Branch** `006-feature-management` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Turn a native specification into a selectable feature with its own context, progress and related documents.

## User Scenarios & Testing

### User Story 1 - Create a native feature (Priority: P1)

As a developer, I want to start a feature from a form or project chat.

**Why this priority** Both entry points need to lead back to the resulting repository file.

**Independent Test** Use New feature and a project-chat creation request in separate repositories. Reopen each result from its originating turn.

#### Acceptance Scenarios

1. **Given** a writable project with a creation action, **When** I submit a feature request, **Then** the resulting specification appears with a feature conversation.
2. **Given** an occupied target or read-only project, **When** I request creation through the form, **Then** the operation stops before overwriting anything.

### User Story 2 - Inspect and associate work (Priority: P2)

As a reviewer, I want progress and contract boundaries visible before requesting changes.

**Why this priority** A feature may span several source areas or use a different branch name.

**Independent Test** Link a contract twice, associate a branch and compare task totals, selected contract paths and the actual Git checkout.

#### Acceptance Scenarios

1. **Given** a feature with tasks and clarification markers, **When** I open its details, **Then** counts and outstanding items match current files.
2. **Given** a linked contract removed on disk, **When** I prepare a feature request, **Then** the app asks me to relink it.

### Edge Cases

When several new specifications match one request, report the ambiguity and leave the request unassociated. Never infer ownership from the first result.

## Requirements

### Functional Requirements

- **FR-001** The system MUST route New feature, recognized project-chat creation requests and installed creation commands through the selected native framework.
- **FR-002** The system MUST validate target paths, compare newly created specifications against the pre-turn inventory and associate only a unique match after completion.
- **FR-003** The system MUST show native documents, task progress, outstanding clarifications and review state and allow editing name, description, branch and eligible stage.
- **FR-004** The system MUST let SpecDD features reference other contracts and include inherited ownership limits when preparing work.

### Key Entities

- **Feature** — stable framework key, name, summary, branch, stage, review and linked paths.
- **Creation** — originating turn, starting file list, requested target and reconciled artifact.

## Success Criteria

### Measurable Outcomes

- **SC-001** A single matching output produces one association and one default chat for that feature and agent across two refreshes and a restart.
- **SC-002** Adding the same linked contract twice counts its tasks once. Changing a branch association leaves the checked-out branch untouched.
