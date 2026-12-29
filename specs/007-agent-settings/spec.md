# Feature Specification: Project identity and agent settings

**Feature Branch** `007-agent-settings` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Choose a project agent and edit permission, then tailor model and reasoning choices to individual features.

## User Scenarios & Testing

### User Story 1 - Set project defaults (Priority: P1)

As a project owner, I want to control which local agent can change this workspace.

**Why this priority** The project defines the execution boundary for every conversation.

**Independent Test** Cancel a switch, retry during a turn and confirm while idle. Compare the agent and old chat visibility after each attempt.

#### Acceptance Scenarios

1. **Given** a newly registered project, **When** I inspect permissions, **Then** agent writes are off by default.
2. **Given** a running turn, **When** I try to change agents, **Then** the switch is refused.

### User Story 2 - Override one feature (Priority: P2)

As a developer, I want a different model for difficult work without changing neighboring features.

**Why this priority** An isolated exception avoids repeated project reconfiguration.

**Independent Test** Select a supported effort for one feature, reopen its settings and compare a sibling before and after clearing the change.

#### Acceptance Scenarios

1. **Given** two features sharing defaults, **When** I set a supported override on one, **Then** only that feature shows a new effective value.
2. **Given** an existing override, **When** I clear it, **Then** project defaults apply again.

### Edge Cases

An unavailable catalog must leave native defaults usable. Do not guess an effort level or silently accept an incompatible inherited override.

## Requirements

### Functional Requirements

- **FR-001** The system MUST support project renaming, Codex, Claude Code and Devin CLI selection, catalog refresh and explicit workspace edit permission.
- **FR-002** The system MUST require an idle project and confirmation to change agent, reset feature overrides and retain repository files and historical chats.
- **FR-003** The system MUST restrict feature controls to model and effort for the current agent and show effective values or native defaults.
- **FR-004** The system MUST validate selections against supported choices and reject project model changes that invalidate inherited effort overrides.

### Key Entities

- **Project configuration** — identity, agent, default model, effort and write permission.
- **Feature override** — optional model and reasoning values scoped to one project feature.

## Success Criteria

### Measurable Outcomes

- **SC-001** Canceling a switch changes zero settings. A confirmed change leaves all prior conversations readable and resets every feature override in that project.
- **SC-002** After a restart exactly one of two features retains its override. Clearing it restores matching effective settings.
