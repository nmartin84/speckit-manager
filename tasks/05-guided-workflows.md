# Milestone 5 — Guided workflows

Each feature shows the next actions it can take and waits for the user to choose and submit one.

Consume [framework definitions and artifact discovery](04-framework-integration.md). Read [SKILL.md](../SKILL.md) §§11–15 and 18.

## Implementation

- [x] Register the three native workflows. Apply a project default and allow a feature to select a compatible workflow version. On a switch, preview affected stages and let the user review how completed work maps across.
- [x] Evaluate stage state from prerequisites, native validation, artifacts, execution outcomes, unresolved requirements and task completion. Accept outstanding comments and revision-specific approvals from milestone 7. Explain blocked, active, optional, outstanding and completed stages in navigation.
- [x] Show contextual chat actions such as review, clarify, refine or plan. On selection, prepare an editable command or prompt with feature context. Dispatch through the configured adapters only after submission. Handle native tool approvals separately.
- [x] Persist execution history and support revisiting stages, skipping optional stages, retrying failures and regenerating outdated artifacts. Re-evaluate dependent stages when an upstream artifact changes.

## Acceptance checks

- [x] Generate a specification and observe a relevant suggested action. Inspect and edit the prepared request. Verify the next run starts only when submitted, including after a successful retry.
- [x] Leave a required check unresolved while its output file exists and verify the dependent stage stays blocked with a reason. Satisfy the check, revisit an earlier stage and verify downstream stale work is identified.
- [x] Use different compatible workflow selections on two features. Review a transition on one and verify the other retains its original workflow and progress.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 9 (built-in workflows), 11–13.

## Verification

The browser acceptance test uses a deterministic Claude protocol fixture to create a SpecDD contract, fail and retry its review, and count dispatched requests. It previews a switch to required specification review, verifies the other feature's progress, then revises the contract and observes the stale review blocking implementation. [Browser acceptance](../tests/foundation.test.mjs)

Standard and Lean tests cover their different planning artifacts, unresolved requirements, native checklists, optional skips, project defaults and recovery after restart. The review integration consumes open comment counts and approved revision hashes through `WorkspaceStore.setWorkflowReview`. [Workflow tests](../tests/workflows.test.mjs)
