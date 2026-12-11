# Milestone 6 — Custom workflows

A user can build a reusable workflow, validate it and run a specific version on a feature.

Extend the [guided workflow registry and evaluator](05-guided-workflows.md). Read [SKILL.md](../SKILL.md) §§5, 12 and 14–15.

## Implementation

- [x] Build a visual editor for new workflows and copies of built-ins. Add, remove, reorder, enable and disable stages. Store stable IDs, names, descriptions, required/optional status and execution types.
- [x] Support framework commands and custom actions using reusable prompts, plus manual review checkpoints. Define prerequisites, expected inputs/outputs, validation, completion and suggested next actions. Resolve commands through the framework adapter.
- [x] Validate definitions on activation and import. Identify cycles, missing prerequisites, unknown commands and framework mismatches at the affected stage. Keep agent selection at project scope.
- [x] Save reusable templates, import and export definitions, and retain historical versions. Pin each feature and execution to its version. Preview the impact of moving a feature to a new version and preserve previous execution history.
- [x] Allow a compatible template to become a project default or a feature override. Run custom stages through the existing chat preparation and explicit submission flow.

## Acceptance checks

- [x] Duplicate a built-in, add a review checkpoint and reusable prompt, export and import the workflow, and run the resulting stages on a feature. Verify an invalid command and a cycle each prevent activation with an actionable error.
- [x] Publish a second version while a feature uses the first. Verify its history and progress still refer to the first version. Move it through the reviewed transition and check that another feature stays on its pinned version.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 9 (custom workflows), 12–13.

## Verification

The [browser acceptance test](../tests/foundation.test.mjs) duplicates a built-in, adds and reorders stages, exchanges JSON, confirms a manual checkpoint and submits an edited prompt through a fixture agent. It checks rejected definitions and previews a second version, then verifies both feature pins and the original execution history.

The [workflow tests](../tests/workflows.test.mjs) cover adapter command resolution, revision-specific approvals, disabled stages, project-scoped checkpoints, project defaults, concurrent version edits and persistence after restart.
