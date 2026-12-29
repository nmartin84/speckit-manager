# Feature Specification: Anchored feedback and revision approval

**Feature Branch** `013-document-review` · **Created** 2026-12-28 · **Status** Implemented with planned extensions

**Input** [Milestone 7](../../tasks/07-formal-document-review.md) · [Milestone 12](../../tasks/12-document-workspace-and-review.md) · [Milestone 15](../../tasks/15-visual-and-journey-verification.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Review a saved document, send unresolved feedback in one conversation turn and approve the exact revision that addresses it.

## User Scenarios & Testing

### User Story 1 - Anchor and manage comments (Priority: P1)

As a reviewer, I want questions and requested changes attached to the correct passage.

**Why this priority** A repeated sentence can have different meanings in different sections.

**Independent Test** Comment on the second of two identical phrases, reload the review and rewrite the surrounding text to make the anchor ambiguous.

#### Acceptance Scenarios

1. **Given** two identical formatted phrases, **When** I select the second one and comment, **Then** the thread anchors to the second occurrence.
2. **Given** an ambiguous external rewrite, **When** I reopen the review, **Then** the original excerpt remains available as outdated.

### User Story 2 - Send feedback and decide (Priority: P2)

As a reviewer, I want to inspect a proposed revision before approving it.

**Why this priority** Workflow gates depend on evidence that the reviewed file still matches disk.

**Independent Test** Submit two comments together, revise the document and try approval before and after resolving the second thread.

#### Acceptance Scenarios

1. **Given** two unresolved issues, **When** I preview and explicitly send feedback, **Then** one linked turn includes both issues.
2. **Given** an approved revision, **When** the file changes externally, **Then** approval no longer satisfies the workflow.

### User Story 3 - Resolve issues from marked text (Priority: P3)

**Planned** · As a reviewer, I want to activate a marked passage and resolve one of its issues directly.

**Why this priority** Several issues can refer to the same text and some anchors can disappear.

**Independent Test** Add two comments to one constitution passage, resolve one by keyboard and remove the passage before navigating to the remaining issue.

#### Acceptance Scenarios

1. **Given** two unresolved questions on one passage, **When** I activate the mark and resolve one, **Then** the mark remains and the count falls to one.
2. **Given** a passage removed by an edit, **When** I activate the unresolved count, **Then** I can still reach its original thread.

### User Story 4 - Reject and review another revision (Priority: P3)

**Planned** · As a reviewer, I want to reject a proposal, annotate it and compare the next edit against it.

**Why this priority** Repeated feedback needs a clear comparison baseline.

**Independent Test** Run a three-revision feedback cycle, reject the middle revision and inspect both the next comparison baseline and the approval history.

#### Acceptance Scenarios

1. **Given** feedback sent on revision A, **When** I reject B and submit remaining and new issues, **Then** approval stays pending and B becomes the next baseline.
2. **Given** revision C under comparison, **When** the file changes again, **Then** approval requires the latest revision.

### Edge Cases

An ambiguous or removed passage becomes outdated while retaining its original context. Restoring old approved bytes after an intervening change still requires fresh review.

## Requirements

### Functional Requirements

- **FR-001** The system MUST support requesting and beginning review of saved documents, selecting text or a line and recording a question, inconsistency or change request.
- **FR-002** The system MUST show unresolved counts, inline discussions and a list with independent resolve and reopen actions.
- **FR-003** The system MUST preview unresolved comments with locations and context, submit once using effective settings and let the reviewer revisit a failed request.
- **FR-004** The system MUST show revision history and differences, block approval with open issues or stale state and invalidate approval on subsequent changes.
- **FR-005** (Planned) The system MUST make each unresolved passage operable by keyboard or pointer and let reviewers select among overlapping threads.
- **FR-006** (Planned) The system MUST open the issue list from the unresolved count and update counts and marks immediately after resolution.
- **FR-007** (Planned) The system MUST place Compare revisions by the decision controls with both revisions labeled, additions and removals visible and explicit Approve and Reject actions.
- **FR-008** (Planned) The system MUST keep rejection separate from sending feedback and include all remaining issues in the next preview.

### Key Entities

- **Review** — project path, current revision, baseline, version and decision.
- **Comment** — issue type, status, original passage, location, surrounding text and feedback turn.
- **Snapshot** — observed revision, content and approval history.

## Success Criteria

### Measurable Outcomes

- **SC-001** After reopening two threads and resolving one, exactly one remains unresolved. No ambiguous rewrite silently moves a comment to a different occurrence.
- **SC-002** Canceling the preview creates zero turns. Sending two issues creates one turn, and approval succeeds only after both are resolved on the current file.
- **SC-003** (Planned) Two resolutions reduce the count from two to one to zero, with the mark clearing only on the second resolution.
- **SC-004** (Planned) A three-revision review produces exactly one follow-up turn after rejection, compares B with C and records approval only for the resolved current revision.
