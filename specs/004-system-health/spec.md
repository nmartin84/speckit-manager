# Feature Specification: System health and CLI installation

**Feature Branch** `004-system-health` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Identify missing or incompatible tools and install, repair or update supported framework CLIs with explicit approval.

## User Scenarios & Testing

### User Story 1 - Diagnose readiness (Priority: P1)

As a developer, I want to know which tools block my chosen agent and framework.

**Why this priority** A missing optional tool should not stop local document work.

**Independent Test** Point Git at a missing executable and switch between SpecDD and Lean. Check the reported blockers and clear the override.

#### Acceptance Scenarios

1. **Given** a Windows Spec Kit setup, **When** I inspect required tools, **Then** PowerShell appears alongside relevant runtime requirements.
2. **Given** a missing executable override, **When** I restart and check again, **Then** the bad override remains visible until cleared.

### User Story 2 - Approve a managed installation (Priority: P2)

As a developer, I want to inspect changes to shared tools before applying them.

**Why this priority** Repairs and upgrades affect all projects on the profile.

**Independent Test** Compare the tools directory before preview, after cancellation and after approving a repair in an isolated test profile.

#### Acceptance Scenarios

1. **Given** manual installation mode, **When** I inspect a missing CLI, **Then** instructions are available without an executable plan.
2. **Given** an approved isolated repair, **When** the installed tool reports a different version, **Then** the app rejects verification.

### Edge Cases

An invalid executable override must stay visible as a failure until corrected or cleared. Never silently substitute another executable.

## Requirements

### Functional Requirements

- **FR-001** The system MUST inspect Git, Python, uv, Node.js, npm, PowerShell, Codex, Claude Code, Devin CLI, Specify and SpecDD and distinguish missing, outdated, unverified and signed-out states.
- **FR-002** The system MUST show required and optional tools for the platform and selection and persist executable path overrides.
- **FR-003** The system MUST preview the command and destination for Specify via uv or SpecDD via npm and stream approved install, repair or update progress.
- **FR-004** The system MUST reject changed plans and linked destinations, verify the executable and save the shared override only after success.

### Key Entities

- **Tool report** — path, version, sign-in evidence and requirement for the selected combination.
- **Installation preview** — operation, executable, command, destination and approval token.

## Success Criteria

### Measurable Outcomes

- **SC-001** Switching from Spec Kit to SpecDD updates the required CLI and runtime, and a missing override survives restart until explicitly cleared.
- **SC-002** Decline and manual mode cause zero installation writes, and a successful isolated install reports the verified path after restart.
