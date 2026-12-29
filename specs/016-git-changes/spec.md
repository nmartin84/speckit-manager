# Feature Specification: Git status, diffs and commits

**Feature Branch** `016-git-changes` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 2](../../tasks/02-environment-and-onboarding.md) · [Milestone 14](../../tasks/14-git-workspace.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Inspect the working tree or a feature's files, choose what belongs in the index and commit the reviewed staged content.

## User Scenarios & Testing

### User Story 1 - Compare changes (Priority: P1)

As a reviewer, I want to see both staged and unstaged edits before deciding what to include.

**Why this priority** The latest text on disk can differ from the content staged for commit.

**Independent Test** Stage a file, edit it again and compare each diff against host Git. Include an unrelated path outside the feature.

#### Acceptance Scenarios

1. **Given** a path edited after staging, **When** I switch diff modes, **Then** the two comparisons expose distinct changes.
2. **Given** a feature with a linked contract, **When** I open Changes, **Then** only its owned and linked documents appear.

### User Story 2 - Commit a selected set (Priority: P2)

As a developer, I want to stage and unstage individual files and commit only the staged content.

**Why this priority** Fine-grained selection protects unrelated work.

**Independent Test** Stage two files, unstage one and compare the resulting commit and remaining diff with the original edits.

#### Acceptance Scenarios

1. **Given** two staged paths, **When** I unstage one and confirm a commit, **Then** only the remaining staged content enters history.
2. **Given** an external index change, **When** I submit a stale action, **Then** the app requests refreshed status.

### Edge Cases

A stale status token or active project writer blocks mutation. Missing Git or a non-repository must leave document work available.

## Requirements

### Functional Requirements

- **FR-001** The system MUST show repository status, current branch, recent history and staged and unstaged diffs including untracked and binary file feedback.
- **FR-002** The system MUST limit feature Changes to its document set while keeping the full Git view available and refreshing after external changes.
- **FR-003** The system MUST stage and unstage selected changes, including before the first commit, and require confirmation for conflicts or mixed staged and unstaged edits.
- **FR-004** The system MUST validate the commit message, confirm the operation and refresh index, working tree and history after success.

### Key Entities

- **Git state** — branch, recent history, changed paths, conflicts and snapshot token.
- **Change** — path with separate index and working-tree status.

## Success Criteria

### Measurable Outcomes

- **SC-001** For a file edited twice the two displayed diffs match the respective Git comparisons, and one unrelated path appears only in the project view.
- **SC-002** A two-path stage followed by one unstage produces a one-path commit and leaves the other edit in the working tree.
