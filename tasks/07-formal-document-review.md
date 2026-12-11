# Milestone 7 — Formal document review

A reviewer can submit several anchored comments in one agent request, compare the resulting edit and approve a specific revision.

Connect the [document workspace](01-application-foundation.md), [feature chat](03-coding-agent-integration.md) and [workflow evaluator](05-guided-workflows.md). Read [SKILL.md](../SKILL.md) §§11–12 and 17–18.

## Implementation

- [x] Capture revision snapshots and provide revision history, pending changes and diffs in the document workspace. Keep the live repository file authoritative.
- [x] Anchor line, passage and section comments to document, revision, selected text and surrounding context. Support questions, inconsistencies and change requests. Track open, submitted to agent, revision available, resolved, reopened and outdated comments. Flag uncertain anchors after a rewrite.
- [x] Implement draft, awaiting review, under review, changes requested, revision pending, approved and needs re-review states. Associate approval with the reviewed revision, invalidate it on change and update navigation and workflow gates.
- [x] Add **Submit feedback to agent**. Bundle outstanding comments, requested modifications, revision IDs, paths, excerpts, surrounding text, project, feature and stage. Use the project agent and effective feature settings, stream to the relevant chat and surface resulting file changes.
- [x] Compare previous and updated revisions side by side or as a diff. Let the reviewer resolve or reopen individual comments and explicitly approve the reviewed version.

## Acceptance checks

- [x] Comment on two passages, submit once and inspect the request, conversation and file diff. Verify the reviewer can resolve one comment while keeping the other open.
- [x] Rewrite a commented passage externally. Verify an ambiguous anchor becomes outdated and its original text remains available. Approve a revision, edit it on disk and verify the approval gate requires fresh review.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 15–18.

## Verification

The [Chromium acceptance test](../tests/foundation.test.mjs) selects a passage and a section in a CRLF document, submits both comments to the feature conversation, and inspects the request, streamed reply and on-disk edit. It uses a deterministic Claude protocol fixture with feature-specific model and effort settings. The test also checks independent resolution, ambiguous anchors, the revision diff and the workflow gate after an external edit.

The [recovery test](../tests/review.test.mjs) covers failed dispatch, stale retries, review persistence after reopening SQLite, and restoring an approved file after deletion. The [workflow tests](../tests/workflows.test.mjs) exercise a custom approval gate with document-review approvals.
