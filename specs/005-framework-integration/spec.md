# Feature Specification: Framework discovery and project setup

**Feature Branch** `005-framework-integration` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Recognize GitHub Spec Kit, Spec Kit Lean and SpecDD repositories and prepare the chosen project's native integration.

## User Scenarios & Testing

### User Story 1 - Inspect an existing setup (Priority: P1)

As a maintainer, I want to see the commands and templates that actually apply to my checkout.

**Why this priority** A wrong preset can generate the wrong files.

**Independent Test** Open standard, Lean and SpecDD fixtures using the same agent. Compare the exposed commands and templates with the files present.

#### Acceptance Scenarios

1. **Given** an enabled Lean preset, **When** I open the project, **Then** the effective Lean actions and templates are shown.
2. **Given** a SpecDD bootstrap with contracts near source files, **When** I inspect the workspace, **Then** contracts appear under their source directories.

### User Story 2 - Initialize, repair or update (Priority: P2)

As a project owner, I want a reviewable setup plan before native tools touch my project.

**Why this priority** A preview protects custom instructions and preset edits.

**Independent Test** Apply setup in a disposable project, reopen it, then change an affected file between preview and approval of an update.

#### Acceptance Scenarios

1. **Given** a pending setup preview, **When** I edit an affected bootstrap without changing Git status, **Then** the previous approval is refused.
2. **Given** a valid setup, **When** I approve an update, **Then** progress appears and readiness is checked again.

### Edge Cases

A detected framework can expose readable artifacts while the selected agent integration is missing. Offer repair without claiming the project is ready.

## Requirements

### Functional Requirements

- **FR-001** The system MUST recognize Kit metadata or a constitution, the enabled Lean preset and SpecDD bootstrap independently of agent choice.
- **FR-002** The system MUST expose installed agent-specific invocation names, native versions, template precedence, input and output rules and any missing integration.
- **FR-003** The system MUST preview initialization, integration selection, preset changes, updates, affected paths and local changes and allow reuse of verified configuration.
- **FR-004** The system MUST require current approval for writes, stream output and verify resulting commands, preset and bootstrap instructions before reporting readiness.

### Key Entities

- **Framework** — detected variant, native version, project documents, templates and commands.
- **Setup plan** — target, agent, checks, affected files and ordered operations.

## Success Criteria

### Measurable Outcomes

- **SC-001** Three representative repositories show the correct variant, and disabling Lean removes the Lean label on refresh.
- **SC-002** A stale or declined preview writes zero project files. Successful setup can be reopened without repeating initialization.
