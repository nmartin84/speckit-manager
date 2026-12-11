# Milestone 15 — Visual parity and complete workspace journey

Verify that the production workspace reads like the [rendered desktop reference](09-workspace-reference.png) and supports the corresponding real interactions. This adds visual and cross-pane coverage to the existing [reliability milestone](08-reliability-and-integration-testing.md). It does not close its outstanding live platform or authentication checks.

## Implementation

- [x] **15.1 · Establish repeatable visual comparisons (validation, independent).** Use the existing Playwright setup in `tests/foundation.test.mjs`. Open the [local demo](../docs/mockups/mock-live-demo.html) and the built app at 1440×900, 100% zoom, on the same browser/OS. Create a disposable production project containing a comparable feature, populated conversation, open anchored feedback and a gated next stage. Keep sample content in test fixtures. Compare full workspace, Workflows, Git, Settings, onboarding and the feature dialog. Normalize changing paths and dates for comparisons. Check alignment, type scale, page widths, selected rows, pane scroll, buttons, status colors and spacing. Record the viewport, theme and state with each comparison.
- [x] **15.2 · Exercise the cross-pane feature journey (integration validation, after 10–13).** Register or reopen the project, select a feature and conversation, prepare and explicitly send a command, open its edited file, add two comments, submit feedback once, compare the returned revision, resolve, approve and prepare the next action. After [milestone 14](14-git-workspace.md), inspect the real Git diff for that change. Switch to a sibling feature and restart. Assert the on-disk revision, selected scope, chat history, review status and workflow pin at each boundary. Use protocol fixtures for repeatability and the existing release matrix for native evidence.
- [x] **15.3 · Validate responsive behavior and recovery (validation, after the relevant page lands).** Repeat key navigation at 390×844, near the 880px stacking breakpoint, 1120px compact desktop and 1600px wide desktop. Check both themes, keyboard-only dialogs, pane resizing, focus restoration, accessible icon names and status text. Cover no project, missing tools, archived chat, unavailable catalog, deleted file, dirty draft, outdated review and absent Git with actual fixture states.

## Acceptance checks

- [x] **15.1** At the initial desktop size place the sidebar, spanning header and workflow rail, aligned pane headers, composer and review footer against the reference. A populated reading pane shows the title, review state and first story with inline feedback. Scrolling a long pane leaves the other pane's position intact. Document any intentional differences with their product reason.
- [x] **15.2** Run `npm run build` and the relevant foundation, review, workflow, integration and release tests. Update tests to follow the new normal entry points while retaining their persistence, write-conflict, capability and explicit-submission assertions. Record actual outcomes, including tests skipped for a missing host tool or sign-in.
- [x] **15.3** Verify that the mobile user can switch project/feature, return to chat, open a file and submit feedback. At desktop sizes verify that resizers and hidden-panel recovery still work. Keep OS/native verification results with [milestone 8](08-reliability-and-integration-testing.md) and reference any open items by their existing owner.

## Desktop comparisons

Both sides ran in the same Chromium 156.0.8078.4 session on Windows 11 Pro, build 22631, in dark mode at 1440×900 and 100% zoom. Two runs against fresh repositories produced identical PNGs for all twelve captures. The fixture fixes the Git and conversation timestamps, uses UTC and masks temporary paths in Settings. [Recorded dimensions and view states](15-comparisons/comparisons.json)

| View | Demo | Production | What the comparison shows |
| --- | --- | --- | --- |
| Workspace | [Demo](15-comparisons/workspace-demo.png) | [Production](15-comparisons/workspace-production.png) | The 238px sidebar, spanning rail, pane headers and bottom edges align within 2px. The 1px resizer accounts for the horizontal offset. The first story and its open question are visible together. The reader puts review status above the source and shows the revision beside each anchor. |
| Workflows | [Demo](15-comparisons/workflows-demo.png) | [Production](15-comparisons/workflows-production.png) | The 1000px page keeps the stage list beside its properties. Version selection and publication controls occupy more vertical space because features retain their assigned workflow version. |
| Git | [Demo](15-comparisons/git-demo.png) | [Production](15-comparisons/git-production.png) | The wider right column fits a unified Git diff with its comparison target. Stage and commit controls reflect the actual working tree and index. |
| Settings | [Demo](15-comparisons/settings-demo.png) | [Production](15-comparisons/settings-production.png) | The two columns group project and framework settings. The registered location is read-only and each section saves independently. |
| Onboarding | [Demo](15-comparisons/onboarding-demo.png) | [Production](15-comparisons/onboarding-production.png) | Registering another project opens a 1000px dialog over the current workspace so closing it returns to the same project. The fixture reports Git available and Claude missing. |
| Feature settings | [Demo](15-comparisons/feature-settings-demo.png) | [Production](15-comparisons/feature-settings-production.png) | Both dialogs are 480px wide. The production dialog is taller to show the inherited agent, unavailable catalog, and workflow change preview. Keyboard dismissal restores focus to its launcher. |

The title and pane labels match the demo at 23px and 13px. The desktop comparison also checks horizontal padding, the selected feature row, the primary review button, and the pending status color. The comparison detected a difference in that color, which now matches the reference amber `#e7b975`. [Visual checks and fixture](../tests/visual-workspace.test.mjs)

## Journey and recovery

At 390×844, the reviewer switched projects and selected the feature conversation. Preparing the command left both the history and the file untouched. Sending it produced a file card that opened the edited specification. The reviewer added two anchored comments, inspected the feedback preview and sent one bundled turn. On desktop, the reviewer compared the returned revision, resolved both comments, approved that revision and prepared the plan. The displayed working-tree diff matched host Git. After switching to a sibling and restarting, the app restored the sibling selection. Returning to the original feature recovered both turns, the approved disk revision and the distinct workflow pins. An external rewrite then made an anchor ambiguous and required re-review. [Foundation browser journeys](../tests/foundation.test.mjs)

Both themes passed navigation at 390, 800, 880, 881, 1024, 1120 and 1600px. The test checks single-pane navigation through 880px, independent pane scrolling on desktop, keyboard and pointer resizing, and recovery of hidden panels. Recovery fixtures exercised first registration, missing executables, an unavailable model catalog, an archived conversation, a deleted file, a conflicting draft, outdated feedback and editing with Git unavailable. [Foundation checks](../tests/foundation.test.mjs) · [Review recovery](../tests/review.test.mjs)

The December 10 production build passed. The standard suite recorded **36 passed, 0 failed and 17 skipped**. The skips were the nine opt-in native matrix cases and eight live agent, CLI, example-project or installation checks. The Windows browser checks used the installed Chromium executable through `PLAYWRIGHT_EXECUTABLE_PATH`. Milestone 8 owns the native evidence, including the prior six passing Windows pairs, the three Claude sign-in blockers, Linux coverage and credentialed Git transports. [Release matrix and outstanding checks](08-reliability-and-integration-testing.md#release-check--december-10-2026)

## Reproduce

Run `npm run build` and `npm test`. The visual test uses the same Playwright Chromium configuration as the foundation suite. To regenerate the six screenshot pairs and their measurements in PowerShell, run the following after building. [Browser setup and native test options](../README.md#testing)

```powershell
$env:SPEC_MANAGER_VISUAL_OUTPUT = 'tasks/15-comparisons'
node --test tests/visual-workspace.test.mjs
```
