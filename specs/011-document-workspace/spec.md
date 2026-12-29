# Feature Specification: Native document reading and editing

**Feature Branch** `011-document-workspace` · **Created** 2026-12-28 · **Status** Implemented with planned extensions

**Input** [Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 4](../../tasks/04-framework-integration.md) · [Milestone 12](../../tasks/12-document-workspace-and-review.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Navigate feature artifacts, inspect structured specifications and edit repository files without losing drafts or overwriting newer content.

## User Scenarios & Testing

### User Story 1 - Read native artifacts (Priority: P1)

As a reviewer, I want to switch between the specification, plan, tasks and supporting files.

**Why this priority** The original document is the source for review and progress.

**Independent Test** Open a feature with a missing plan and two supporting files. Select each file by path and compare the structured sections with its source.

#### Acceptance Scenarios

1. **Given** a partial Kit feature, **When** I choose a missing artifact, **Then** the expected path and available creation action appear.
2. **Given** a feature with several contracts, **When** I switch files and choose Structured view, **Then** the selected contract's sections appear.

### User Story 2 - Save or reconcile edits (Priority: P2)

As an editor, I want to save a draft or check a task even when another tool edits files.

**Why this priority** A stale browser must not erase newer work.

**Independent Test** Open the same file in two editors, make different changes and save in sequence. Compare the retained draft with disk.

#### Acceptance Scenarios

1. **Given** an unchanged task list, **When** I toggle a real task, **Then** only its checkbox changes on disk.
2. **Given** two drafts based on the same revision, **When** one editor saves first, **Then** the other keeps a draft and can compare the new file.

### User Story 3 - See each file's review status (Priority: P3)

**Planned** · As a reviewer, I want to see which artifact still needs attention before switching tabs.

**Why this priority** The header alone cannot express different decisions for several documents.

**Independent Test** Use two projects with identical file paths, different approvals and a missing artifact. Switch projects at a narrow width and inspect every accessible badge.

#### Acceptance Scenarios

1. **Given** three files at different review states, **When** I edit one approved file externally, **Then** only that file changes to Needs re-review.
2. **Given** a missing expected task file, **When** I inspect the tabs, **Then** it reads Not generated and Changes carries no badge.

### Edge Cases

Reject redirected roots, symlink escapes, ignored paths and direct edits to protected skill packages. A missing file must not silently discard its draft.

## Requirements

### Functional Requirements

- **FR-001** The system MUST offer project files and feature-specific tabs, grouped file selection, preview, source and structured sections for stories, requirements and acceptance scenarios.
- **FR-002** The system MUST show applicable missing artifacts and allow creation of a blank document or use of a discovered template.
- **FR-003** The system MUST save source and eligible task toggles against the observed revision, preserving unrelated text, line endings and fenced examples.
- **FR-004** The system MUST refresh clean files on external changes and allow comparison, discarding, explicitly rebasing a draft or recreating a deleted file.
- **FR-005** (Planned) The system MUST use accessible segmented navigation with distinct focus and selection, a badge for each file and a count plus individual statuses for grouped files.
- **FR-006** (Planned) The system MUST scope review lookups to project and path, handle all seven states and use Draft only for confirmed reviewable files after a successful refresh.

### Key Entities

- **Document** — project-relative Markdown or SpecDD file with content revision.
- **Draft** — base revision and unsaved text keyed by project and path.
- **Artifact tab** — native file group or missing expected output.

## Success Criteria

### Measurable Outcomes

- **SC-001** A feature containing spec, plan, tasks and two supporting files exposes all five paths once, with the selected path matching the rendered source.
- **SC-002** Two saves using the same original revision produce one winner and one recoverable conflict. A checkbox toggle changes exactly one marker.
- **SC-003** (Planned) All seven states are accessible to keyboard, touch and screen reader users. Switching projects leaks zero badges between identical relative paths.
