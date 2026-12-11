# Milestone 11 — Feature workflow rail and builder

Read the selected feature's progress across the top of the workspace, inspect a gate, and prepare an eligible action. Adapt [guided workflows](05-guided-workflows.md) and [custom workflows](06-custom-workflows.md) after [the shell](09-chat-first-workspace.md). The [demo](../docs/mockups/mock-live-demo.html) functions are `workflowRail()`, `stageClick()` and `workflows()`. Product scope is SKILL.md §§12–15.

## Implementation

- [x] **11.1 · Render the live workflow rail (UI modification).** Move `StageNavigation` in `src/WorkflowControls.tsx` above both workspace panes. Show the selected workflow chip, guided progression indicator, editor link and horizontally scrollable stage sequence. Use numbered circles, green completion checks, a lavender current stage and a lock with the reason for a blocked checkpoint. Read ordered stages, optional/skipped, outstanding, active, retry and stale status from `Feature.guidance`. Support workflows with several simultaneously eligible actions. Route a review checkpoint to its document and an eligible command or prompt to the correct project/feature composer in [10.2](10-feature-navigation-and-chat.md). Preserve explicit manual completion, skip and revisit where supported. Use the existing server evaluator.
- [x] **11.2 · Give the versioned editor its own Workflows page (UI modification, independent of 11.1).** Adapt `src/WorkflowEditor.tsx` and `WorkflowControls`. Put workflow name, framework, version and ordered stage rows on the left. Put selected-stage properties, compatible built-ins and feature assignment on the right. Stack at narrow widths. Show required/optional chips, action summaries and keyboard reorder buttons. Expose existing stage kinds, dependencies, inputs/outputs, validation, manual checkpoints, reusable prompts, enabled state and completion settings. Keep import/export and field-specific validation visible.
- [x] **11.3 · Publish and assign as distinct actions (UI integration, after 11.2).** Use `server/workflows.ts` and the existing version transition preview. Publishing returns a reusable version. Assignment lets the user compare stages, then apply the version to this feature or set the project default for future features. Refresh the chip, stage rail and suggestions after confirmation. Detect stale previews and prepared commands after a workflow change.

## Acceptance checks

- [x] **11.1** Extend [workflow](../tests/workflows.test.mjs) and browser checks using a custom workflow with reordered, optional, blocked and completed stages. Verify reasons, keyboard access and scrolling. Approval unlocks its dependent stage and prepares zero turns. Selecting a command places its editable text in the correct conversation. Test a project-scoped stage from a feature.
- [x] **11.2** Duplicate a built-in, edit a prompt and an approval condition, move a stage, export/import and reopen. A cycle and an incompatible command identify their affected stages. Verify controls remain reachable with a long stage list and at narrow width.
- [x] **11.3** Publish a second version, decline a transition, then preview and apply for one feature. Verify both features' pins and prior execution history after restart. The rail, next-step card and version chip must agree.

## Verification

The [browser checks](../tests/foundation.test.mjs) follow a custom workflow from duplication through publication and assignment. They cover keyboard reordering, narrow screens, approval without a chat turn, project and feature composers, stale prepared commands, and both feature pins after restart.

The [workflow tests](../tests/workflows.test.mjs) check resolved review documents, display order, stale transition tokens and the originating feature pin for project-scoped actions.
