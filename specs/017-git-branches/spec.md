# Feature Specification: Git branches, merges and remotes

**Feature Branch** `017-git-branches` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 14](../../tasks/14-git-workspace.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Manage local branches and synchronize a selected remote with explicit confirmation and visible conflict recovery.

## User Scenarios & Testing

### User Story 1 - Work with local branches (Priority: P1)

As a developer, I want to create, switch and merge branches while keeping local work safe.

**Why this priority** An unexpected checkout can change every open artifact.

**Independent Test** From two branches with conflicting lines, merge through the Git view and compare unresolved paths against host Git.

#### Acceptance Scenarios

1. **Given** a committed branch, **When** I create another branch, **Then** the original stays checked out until I switch.
2. **Given** conflicting edits on two branches, **When** I confirm a merge, **Then** the conflicting paths remain available for resolution.

### User Story 2 - Synchronize a remote (Priority: P2)

As a developer, I want to fetch, pull and push using my host credentials.

**Why this priority** Changes to shared branches require an explicit destination and decision.

**Independent Test** Use a local bare repository and two clones. Compare remote refs after canceling and confirming a push, then pull in the second clone.

#### Acceptance Scenarios

1. **Given** a pending push, **When** I decline confirmation, **Then** the remote ref stays unchanged.
2. **Given** a change pushed from another clone, **When** I confirm fetch and pull, **Then** the local checkout reflects the remote change.

### Edge Cases

A feature's branch association is descriptive. Only an explicit checkout changes the working tree, and an external checkout must not discard an open draft.

## Requirements

### Functional Requirements

- **FR-001** The system MUST show current and available branches, validate new names and confirm branch creation, switch and merge targets.
- **FR-002** The system MUST refresh externally changed branches and show unresolved conflicts with instructions to resolve, stage and commit.
- **FR-003** The system MUST require a configured remote and confirmation for fetch, pull and push and limit synchronization to the intended target.
- **FR-004** The system MUST reject pull or push without a committed local branch, refuse ambiguous push destinations and report access failures without exposing credentials.

### Key Entities

- **Branch** — local ref, checked-out or detached status and merge state.
- **Remote operation** — configured remote, action, current branch and reviewed repository token.

## Success Criteria

### Measurable Outcomes

- **SC-001** A conflicting merge lists each unmerged file and leaves the losing browser draft available for comparison.
- **SC-002** With two clones and a bare remote, a declined push changes zero refs and a confirmed push followed by pull yields matching commit IDs.
