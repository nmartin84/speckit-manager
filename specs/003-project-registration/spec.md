# Feature Specification: Project registration and setup recovery

**Feature Branch** `003-project-registration` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Open a local directory, create a project or clone a repository and resume any remaining setup later.

## User Scenarios & Testing

### User Story 1 - Register a working directory (Priority: P1)

As a developer, I want to bring an existing or new project into the workspace.

**Why this priority** Every repository action needs a known working directory.

**Independent Test** Register an existing folder twice, create a new folder with Git and clone a disposable repository. Count distinct project roots.

#### Acceptance Scenarios

1. **Given** an existing registration, **When** I choose the same resolved directory again, **Then** the original project opens.
2. **Given** a new destination, **When** I choose Git initialization or clone a local repository, **Then** a distinct working directory is registered.

### User Story 2 - Resume configuration (Priority: P2)

As a project owner, I want to detect existing setup and return to unfinished configuration.

**Why this priority** Native setup can take several steps and may be interrupted.

**Independent Test** Stop after registration but before approving setup. Reopen the app and finish setup using the same project ID.

#### Acceptance Scenarios

1. **Given** a repository with one detected framework, **When** I inspect setup, **Then** I can reuse its configuration.
2. **Given** a registered project awaiting setup, **When** I close the preview and restart, **Then** I can return to setup for that project.

### Edge Cases

A failed clone may leave files in the destination. Preserve anything written there and explain how to inspect it before retrying.

## Requirements

### Functional Requirements

- **FR-001** The system MUST accept existing absolute directories, new directories with optional Git initialization and clones from local paths, HTTPS or SSH using host credentials.
- **FR-002** The system MUST reject embedded passwords and occupied new destinations and require Git only for Git-dependent operations.
- **FR-003** The system MUST collect project identity, agent, supported model and effort defaults and framework preference alongside readiness information.
- **FR-004** The system MUST keep registration separate from approval of framework changes and make incomplete setup recoverable.

### Key Entities

- **Project registration** — canonical root, display name, coding agent, model defaults and preferred framework.
- **Source** — existing folder, new destination or Git remote.

## Success Criteria

### Measurable Outcomes

- **SC-001** Each of the three source choices yields a usable project and reopening the same root adds zero registrations.
- **SC-002** Closing a setup preview changes zero framework files, and the same project can resume after one restart.
