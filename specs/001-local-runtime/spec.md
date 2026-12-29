# Feature Specification: Local server and workspace storage

**Feature Branch** `001-local-runtime` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 8](../../tasks/08-reliability-and-integration-testing.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Run Spec Manager on the repository host and reopen the same projects and history across launches.

## User Scenarios & Testing

### User Story 1 - Start a local session (Priority: P1)

As a developer, I want a working browser address when I start the app.

**Why this priority** An unintended network listener could expose local project access.

**Independent Test** Run npm start, repeat with --host and a specific interface, and compare the listener and printed URLs in each case.

#### Acceptance Scenarios

1. **Given** a plain launch, **When** I open the printed URL, **Then** the workspace loads on loopback at the configured port.
2. **Given** an explicit LAN launch, **When** a browser submits a write from an unrelated origin, **Then** the server rejects it.

### User Story 2 - Recover the same profile (Priority: P2)

As a returning user, I want my project list to survive a change of launch directory.

**Why this priority** A predictable profile makes recovery and deliberate isolation possible.

**Independent Test** Register a temporary project and restart from another working directory under the same home profile. Compare project IDs and metadata locations.

#### Acceptance Scenarios

1. **Given** one home profile, **When** I start from two different directories, **Then** both launches show the same registered project.
2. **Given** a relative configuration path and an environment override, **When** I restart, **Then** the override selects the metadata directory.

### Edge Cases

LAN access shares the host's workspace and permissions with every reachable client. Origin checks do not authenticate individual users.

## Requirements

### Functional Requirements

- **FR-001** The system MUST listen on localhost by default at port 4317 and print reachable URLs for explicit LAN or single-address binding.
- **FR-002** The system MUST validate the request host and browser origin against the active listener before processing a write.
- **FR-003** The system MUST default to `~/.spec-manager/workspace.sqlite` and honor `SPEC_MANAGER_CONFIG`, `SPEC_MANAGER_DATA` and `SPEC_MANAGER_PORT` with environment overrides taking precedence.
- **FR-004** The system MUST resolve relative overrides from the launch directory and preserve existing projects and sessions across schema upgrades.

### Key Entities

- **Workspace profile** — metadata directory, listener configuration and application preferences.
- **Project** — stable ID, registered root and settings shared by the host's clients.

## Success Criteria

### Measurable Outcomes

- **SC-001** In three launch modes the printed address reaches the intended interface, and both unrelated-host and unrelated-origin probes fail.
- **SC-002** Changing the launch directory creates zero duplicate projects, and selecting a separate data directory isolates its project list.
