# Tasks: Workspace navigation and preferences

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items record completed work. [Phase 23](#phase-23-feature-chat-and-document-reviews) supersedes sidebar chat and review placement in Phases 5 and 9. [Phase 16](#phase-16-sidebar-navigation) supersedes the panel controls and collapse checks in T001, T003, T028, T035 and T040. Source notes include [Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 9](../../tasks/09-chat-first-workspace.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md) · [Milestone 15](../../tasks/15-visual-and-journey-verification.md).

## Phase 1: Foundation

- [x] T001 Provide shared navigation and panel controls for populated and empty workspaces — `src/Layout.tsx`

## Phase 2: User Story 1 - Navigate across panes (Priority: P1)

**Goal** As a developer, I want to keep my place while checking Git, workflows, skills or settings.

**Checkpoint** At 390, 800, 1024 and 1600 pixels wide the user can reach project selection, send and document controls without page-wide horizontal scrolling. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Synchronize the sidebar, header and page content with project selection — `src/main.tsx`
- [x] T003 [US1] Implement pane resizing, collapse controls and narrow navigation with responsive rules in `src/style.css` — `src/Layout.tsx`

## Phase 3: User Story 2 - Personalize future sessions (Priority: P2)

**Goal** As a frequent user, I want familiar colors and defaults each time I return.

**Checkpoint** Dark Modern and Light Modern match the [workspace palette](spec.md#workspace-palette) after save and reload. Changing the default agent leaves every registered project's agent unchanged. (FR-003, FR-004, FR-005, SC-002, SC-003)

- [x] T004 [US2] Bind the preferences form to persisted settings and display save errors — `src/main.tsx`
- [x] T005 [US2] Map the existing Dark and Light preferences to VS Code Dark Modern and Light Modern. Apply shared colors to surfaces, controls, links, selections, focus, dialogs, workflow states, warnings and Git diffs — `src/style.css`

## Phase 4: Regression coverage

- [x] T006 [US1, US2] Verify switching pages and resizing panes with a long document and conversation. Check both palettes after save and reload, keyboard focus, hover and chat contrast. Compare layout and typography with the desktop demo — `tests/foundation.test.mjs`, `tests/visual-workspace.test.mjs`

## Phase 5: Guided folders and sidebar tabs

**Checkpoint** A project can be selected from the dropdown at desktop and phone widths. Grouping and tab changes preserve the current feature, conversation and draft. (FR-006, FR-007, SC-004)

- [x] T007 [US1] Show the active project and framework in a dropdown with project selection and registration. Preserve direct registration for empty workspaces — `src/Sidebar.tsx`, `src/main.tsx`
- [x] T008 [US1] Apply Guided folders to the existing component groups, filters, counts, selection, feature actions and status indicators — `src/main.tsx`, `src/style.css`
- [x] T009 [US1] Combine Chats and Reviews in a keyboard-accessible tab list. Keep the chat portal mounted and show the scope and new conversation action — `src/Sidebar.tsx`, `src/main.tsx`, `src/AgentChat.tsx`, `src/style.css`
- [x] T010 [US1, US2] Verify switching projects, grouping, keyboard navigation, draft retention, review opening and responsive layout in both themes — `tests/foundation.test.mjs`, `tests/visual-workspace.test.mjs`
- [x] T011 [US1] Limit Features to two-thirds of the available sidebar height, give spare space to Chats and Reviews, and scroll the two lists independently (FR-008) — `src/main.tsx`, `src/style.css`
- [x] T012 [US1] Check long feature, chat and review lists on desktop and phone, including space recovered after collapsing folders (SC-005) — `tests/foundation.test.mjs`

## Phase 6: Suggested next step above the conversation

- [x] T013 [US1] Move workflow and review guidance below the chat header, outside the transcript. Keep stage actions accessible and limit panel height so messages and the composer remain visible (FR-009) — `src/AgentChat.tsx`, `src/style.css`
- [x] T014 [US1] Verify panel placement, scroll position, last-line visibility and composer access on desktop and phone, including expanded stage choices (SC-006) — `tests/foundation.test.mjs`

## Phase 7: Inset drawer

- [x] T015 [US1] Attach an inset blue drawer beneath the neutral chat title bar with an accent edge, rounded lower corners and a centered collapse handle (FR-010) — `src/AgentChat.tsx`, `src/style.css`
- [x] T016 [US1] Show named stage actions and direct disclosures for other and past stages. Retain review, retry, resume and skip behavior (FR-009, FR-010) — `src/AgentChat.tsx`
- [x] T017 [US1] Verify drawer placement, keyboard operation, draft retention, scroll position and workflow controls at desktop and phone sizes in both themes (SC-006, SC-007) — `tests/foundation.test.mjs`

## Phase 8: Change status from the feature header

**Checkpoint** Mark a shared feature Complete from its header, reload and change it back. Verify the sidebar checkmarks, saved status and draft retention. (FR-011, FR-012, SC-008)

- [x] T018 [US1] Share the five feature statuses with Feature details and validate a status-only update that preserves other metadata, document reviews and workflow progress — `shared/workspace.ts`, `server/main.ts`, `server/feature-workspace.ts`, `server/store.ts`, `src/FrameworkControls.tsx`
- [x] T019 [US1] Make the status beneath the title keyboard and pointer accessible. Show save errors, update all matching sidebar rows and use a green checkmark for Complete — `src/main.tsx`, `src/style.css`
- [x] T020 [US1] Test desktop and phone changes, reload, cancellation, failed saves, independent document reviews and preservation of the selected workspace — `tests/foundation.test.mjs`

## Phase 9: Name a new chat in the sidebar

**Checkpoint** Choose New conversation, type immediately in the blank Chats row and press Enter to open the named conversation. (FR-013, FR-014, SC-009)

- [x] T021 [US1] Route both new chat actions to a single focused row under the current scope. Keep phone navigation visible while naming — `src/AgentChat.tsx`, `src/main.tsx`, `src/style.css`
- [x] T022 [US1] Confirm a nonblank name once, support cancellation without changing the current draft and keep failed names available for retry — `src/AgentChat.tsx`
- [x] T023 [US1] Verify immediate typing, cancellation, validation, retry, scoped creation and selection after reload on desktop and phone — `tests/foundation.test.mjs`, `tests/visual-workspace.test.mjs`

## Phase 10: Quiet reader

**Checkpoint** Read a task list beside chat and on a phone. Check a task, select a phase title, open a comment and return to the same position. Reopen a saved draft after switching files. (FR-015, FR-016, FR-017, SC-010)

- [x] T024 [US1] Keep documents in preview and combine file tabs with the wide header — `src/main.tsx`, `src/style.css`
- [x] T025 [US1] Style task progress, phase headings and task IDs while preserving links, source offsets and checklist updates — `src/document-reader.ts`, `src/DocumentReview.tsx`
- [x] T026 [US1] Move comments and file editing into dialogs and preserve feedback, approval, revision checks and drafts. [Phase 24](#phase-24-inline-comments-and-document-reviews) supersedes the comment dialog — `src/DocumentPane.tsx`, `src/DocumentReview.tsx`
- [x] T027 [US1] Verify responsive preview, selection mapping, keyboard dismissal, task toggling, saved drafts and review actions — `tests/foundation.test.mjs`, `tests/reliability.test.mjs`, `tests/visual-workspace.test.mjs`
- [x] T028 [US1] Fill the available document pane and verify equal side padding beside chat, with chat collapsed and on a phone (FR-015, SC-010) — `src/style.css`, `tests/foundation.test.mjs`

## Phase 11: Pinned thread

**Checkpoint** Open a task discussion, change tasks, return to the saved draft and follow the neutral header back to the highlighted row. Verify both themes and narrow navigation. (FR-018, FR-019, FR-020, SC-011)

- [x] T029 [US1] Link unique saved checklist IDs to discussion buttons without interfering with checkboxes, links or source selection — `shared/task-threads.ts`, `src/document-reader.ts`, `src/DocumentPane.tsx`, `src/DocumentReview.tsx`
- [x] T030 [US1] Reuse an active per-task chat and validate native file ownership and current task context before a new turn — `server/store.ts`, `server/main.ts`, `server/chat.ts`, `server/feature-workspace.ts`, `shared/workspace.ts`
- [x] T031 [US1] Add neutral pinned excerpts, task navigation, workflow rail actions, linked replies and separate in-memory drafts — `src/AgentChat.tsx`, `src/task-threads.ts`, `src/main.tsx`, `src/style.css`
- [x] T032 [US1, US2] Verify restored conversations, separate drafts, archive handling, stale IDs, related links and both themes on desktop and phone — `tests/pinned-thread.test.mjs`

## Phase 12: Margin threads

**Checkpoint** Replace the Phase 11 presentation with [Margin threads](unified-margin.png). Keep the reader visible across chats and tabs. Check the selected row and excerpt in both themes, resize the panes and return to an unsent reply on a phone. (FR-009, FR-018, FR-019, FR-020, SC-011)

- [x] T033 [US1] Place the reader beside a narrower discussion, keep the divider keyboard accessible and add Chat and Documents switches on small screens — `src/Layout.tsx`, `src/main.tsx`
- [x] T034 [US1, US2] Match the task highlight to the discussion excerpt, separate the reply box and mark the suggested workflow stage — `src/AgentChat.tsx`, `src/task-threads.ts`, `src/WorkflowControls.tsx`, `src/style.css`
- [x] T035 [US1, US2] Check pane geometry, resizing, collapse, mobile navigation and draft retention against the built workspace in both themes — `tests/pinned-thread.test.mjs`

## Phase 13: Inline title and workflow bars

**Checkpoint** Compare [the two bars](margin-threads-header.png) with Margin threads. Confirm that General and task discussions share one recommendation at the end of the steps. (FR-009, FR-021, FR-022, SC-012)

- [x] T036 [US1, US2] Combine the project, native feature name, status, framework and theme switch on one line while retaining access to components and feature settings — `src/main.tsx`, `src/style.css`
- [x] T037 [US1] Display connected steps and the active chat's recommended action on one row. Provide a compact picker and stage details with Skip — `src/AgentChat.tsx`, `src/task-threads.ts`, `src/WorkflowControls.tsx`, `src/style.css`
- [x] T038 [US1, US2] Verify header geometry, theme persistence, stage selection and draft retention across desktop and phone widths — `tests/pinned-thread.test.mjs`

- [x] T039 [US1] Integrate the chat title and controls into the transcript panel and verify that the title stays visible while messages scroll in named chats and task discussions (FR-018, SC-011) — `src/AgentChat.tsx`, `src/style.css`, `tests/pinned-thread.test.mjs`

## Phase 14: Chat on the left

- [x] T040 [US1] Place chat on the left and the wider document reader on the right. Check keyboard and pointer resizing, collapse and restore for both panes, and narrow navigation (FR-018, SC-011) — `src/Layout.tsx`, `src/style.css`, `tests/pinned-thread.test.mjs`

## Phase 15: One layout from startup

**Checkpoint** The compact workspace appears on the first render and keeps its geometry while project data loads. The shared workflow row supersedes the earlier chat drawer. (FR-009, FR-010, FR-018, SC-013)

- [x] T041 [US1] Remove layout selection by task availability. Use one compact header, workflow row, transcript and composer for every project and feature — `src/Layout.tsx`, `src/main.tsx`, `src/AgentChat.tsx`, `src/WorkflowControls.tsx`, `src/task-threads.ts`, `src/style.css`
- [x] T042 [US1, US2] Delay discovery during reload, verify theme and pane stability, and test a new task list appearing during a draft — `tests/pinned-thread.test.mjs`
- [x] T043 [US1] Verify workflow actions, feature controls, navigation and the compact frame across project, Spec Kit and SpecDD workspaces — `tests/foundation.test.mjs`, `tests/visual-workspace.test.mjs`, `tests/release-matrix.test.mjs`

## Phase 16: Sidebar navigation

**Review decision** The [initial mockup](sidebar-navigation.html) showed a Workspace shortcut. Review replaced page navigation with dialogs and removed that shortcut. See the built [dark desktop](sidebar-tools-dark.png), [light desktop](sidebar-tools-light.png), [Workflows dialog](sidebar-tools-workflows.png) and [phone menu](sidebar-tools-phone.png).

- [x] T044 [US1, US2] Mock up bottom-left navigation, one Settings entry and a workspace without the top strip or panel buttons. Check navigation and draft retention in both themes — `sidebar-navigation.html`
- [x] T045 [US1] Group Workflows, Skills and Git with Framework & dependencies in the footer. Open named dialogs over the workspace, remove the Workspace shortcut and retain the shared tools before registration (FR-001, FR-023) — `src/Layout.tsx`, `src/Sidebar.tsx`, `src/Dialog.tsx`, `src/main.tsx`, `src/WorkflowControls.tsx`, `src/style.css`
- [x] T046 [US1, US2] Replace both Settings entries with one Settings dialog. Preserve global preferences, project configuration, project skills, separate framework setup and feature settings (FR-024) — `src/main.tsx`, `src/Layout.tsx`
- [x] T047 [US1] Remove the top strip, all three visibility buttons, obsolete desktop collapse state and unused styles. Retain the title and workflow rows, keyboard and pointer resizing, and independent scrolling (FR-002, FR-025) — `src/Layout.tsx`, `src/style.css`
- [x] T048 [US1] Keep the footer outside the scrolling lists. Provide Menu on phones, restore focus after dismissal and preserve the compact Chat and Documents switches, reading position and drafts (FR-008, FR-026) — `src/Layout.tsx`, `src/Sidebar.tsx`, `src/main.tsx`, `src/style.css`
- [x] T049 [US1, US2] Check all five dialogs, the single Settings path, empty workspace, focus restoration, absence of shortcuts and toggles, and return to a draft in both themes (SC-014) — `tests/foundation.test.mjs`, `tests/pinned-thread.test.mjs`, `tests/release-matrix.test.mjs`
- [x] T050 [US1] Verify long lists and footer positions, phone menu dismissal, pane switching, desktop resizing and stable startup from 390 to 1600 pixels. Update visual references after review (SC-005, SC-010, SC-011, SC-013, SC-015) — `tests/foundation.test.mjs`, `tests/pinned-thread.test.mjs`, `tests/visual-workspace.test.mjs`

## Phase 17: Tasks preview without chat buttons

**Checkpoint** This supersedes the discussion buttons in T029. Clicking task text leaves the file, active chat and draft unchanged. Toggling a checkbox saves completion and refreshes progress. (FR-016, FR-018, SC-010, SC-011)

- [x] T051 [US1] Keep clickable green checkboxes, remove row chat actions and expose task selection in chat — `src/document-reader.ts`, `src/DocumentReview.tsx`, `src/style.css`, `src/AgentChat.tsx`, `src/task-threads.ts`
- [x] T052 [US1] Verify green checkboxes, saved progress, draft retention and chat navigation on desktop and phone — `tests/pinned-thread.test.mjs`

## Phase 18: Stacked panels for Specification and Plan

**Checkpoint** Both previews share the Tasks layout. Readers can compare goals, expand scenarios independently and comment on the original text. (FR-027, SC-016)

- [x] T053 [US1] Show story priorities, goals, scenario counts and expandable Given, When and Then rows while preserving source offsets — `src/document-reader.ts`, `src/reader-panels.ts`
- [x] T054 [US1] Apply the shared section labels, priority badges, source notes and full-width spacing to Specification and Plan — `src/DocumentReview.tsx`, `src/style.css`
- [x] T055 [US1] Check keyboard navigation, selection, links, nested Markdown and narrow layouts. Capture the built reader in both themes — `tests/foundation.test.mjs`, [reader previews](plan.md#quiet-reader)

## Phase 19: Floating workflow panel

- [x] T056 [US1] Align the [workflow panel](floating-workflow.html) with chat and documents. Match the panel styling and keep the recommendation on the right beside the steps or compact picker (FR-022) — `src/style.css`
- [x] T057 [US1] Check both themes, stable loading, alignment, stage overflow and draft retention across desktop and phone widths (SC-007, SC-012, SC-013) — `tests/pinned-thread.test.mjs`, `tests/foundation.test.mjs`, `tests/visual-workspace.test.mjs`

## Phase 20: Project chat panel

**Checkpoint** The [approved mockup](project-chat-panel.html) supersedes the project chat placement in T040 and T041. The sidebar and feature panes keep their existing resize controls. Project chat is the only panel toggle in the title row.

- [x] T058 [US1] Add a closed-by-default right panel, theme-adjacent toggle, narrow overlay, keyboard dismissal and focus return (FR-028) — `src/Layout.tsx`, `src/main.tsx`, `src/style.css`
- [x] T059 [US1] Isolate project conversation selection, drafts, history and stage preparation from the active feature. Keep project reviews and conversation management accessible (FR-013, FR-029) — `src/main.tsx`, `src/AgentChat.tsx`
- [x] T060 [US1, US2] Verify task and document retention, independent conversations, repository links, project selection after reload and both themes on desktop and phone (SC-009, SC-013, SC-017) — `tests/pinned-thread.test.mjs`, `tests/foundation.test.mjs`, `tests/repository-links.test.mjs`, [built views](plan.md#project-chat-panel)

## Phase 21: Chat controls

- [x] T061 [US1, US2] Give both composers one neutral focus border and match the chat toggle to the theme icon (FR-030) — `src/main.tsx`, `src/style.css`
- [x] T062 [US1] Add the themed project conversation list with selection and archive indicators, keyboard navigation and dismissal (FR-031) — `src/ConversationPicker.tsx`, `src/AgentChat.tsx`, `src/style.css`
- [x] T063 [US1, US2] Check both themes, desktop and phone layouts, draft retention and keyboard selection (SC-018) — `tests/pinned-thread.test.mjs`, [built previews](plan.md#chat-controls)

## Phase 22: Chat sizing and project switching

- [x] T064 [US1] Remove the resize handle and size both chat fields to their drafts within the available space (FR-032) — `src/style.css`
- [x] T065 [US1] Retain panel visibility across project switches, keep chat content scoped to its project and make Menu available in the phone overlay (FR-026, FR-028) — `src/main.tsx`, `src/Layout.tsx`
- [x] T066 [US1] Verify wrapping, new lines, long drafts and clearing on desktop and phone, then switch projects with the panel open and closed (SC-019, SC-020) — `tests/pinned-thread.test.mjs`, `tests/foundation.test.mjs`

## Phase 23: Feature chat and document reviews

**Checkpoint** Use the [approved mockup](feature-chat-reviews.html) and compare the [built views](plan.md#feature-chat-and-document-reviews). Switch conversations with a draft present, browse reviews and check the badges after a saved revision changes.

- [x] T067 [US1] Remove the sidebar activity tabs and chat portal. Let Features fill the space between project selection and workspace tools (FR-007, FR-008) — `src/Sidebar.tsx`, `src/main.tsx`, `src/style.css`
- [x] T068 [US1] Share the conversation picker and inline naming form between feature and project panels. Retain task navigation, archive labels and independent drafts (FR-013, FR-018, FR-031) — `src/AgentChat.tsx`, `src/ConversationPicker.tsx`
- [x] T069 [US1] Expose unresolved counts with revision-aware workspace statuses. Add the scoped Reviews menu and inline review actions in the reader (FR-034, FR-035) — `server/feature-workspace.ts`, `shared/workspace.ts`, `src/ReviewMenu.tsx`, `src/DocumentPane.tsx`, `src/DocumentReview.tsx`
- [x] T070 [US1, US2] Use rounded segmented file tabs with accessible review badges and compact indicators in narrow panes. Keep both palettes (FR-005, FR-033) — `src/main.tsx`, `src/style.css`
- [x] T071 [US1, US2] Verify desktop and phone keyboard selection, retained drafts, long lists, scoped reviews, both palettes, approval invalidation and unresolved counts (SC-004, SC-005, SC-009, SC-018, SC-021) — `tests/foundation.test.mjs`, `tests/pinned-thread.test.mjs`, `tests/visual-workspace.test.mjs`

**Verification** The production build passed on Windows. The local regression suite passed 82 tests and skipped 21 opt-in integration checks. The focused browser tests also verified grouped approvals and unresolved totals in Supporting.

## Phase 24: Inline comments and document reviews

**Checkpoint** Highlight a passage and choose Comment. Check that the editor floats next to the selection and the surrounding text stays in place. Save or cancel by keyboard. Check review status and reopen the saved thread in the reader.

- [x] T072 [US1] Put Request review and Begin review in the reader header. Remove the footer Comment action and comment dialog. Keep approval, feedback preview and submission, history and the separate file editor (FR-017, FR-035) — `src/DocumentReview.tsx`
- [x] T073 [US1] Show the Comment popover only on a text selection. Anchor the floating editor to the quote, keep it in the pane and provide the Comment options, Cancel, Save and Ctrl or Cmd + Enter shortcut. Keep passages free of permanent comment buttons (FR-036) — `src/DocumentReview.tsx`, `src/style.css`
- [x] T074 [US1] Keep the exact source range and revision, line and section fallback and existing comment types. Preserve the text after external edits and require a new anchor. Keep reviews spanning headings at the first passage (FR-035, FR-036) — `src/DocumentReview.tsx`
- [x] T075 [US1] Verify the two-step selection flow, unchanged document layout, keyboard save and dismissal, phone sizing, Markdown and SpecDD quotes, revision conflicts, thread actions and badges (SC-010, SC-016, SC-021, SC-022) — `tests/foundation.test.mjs`, `tests/pinned-thread.test.mjs`, `tests/reliability.test.mjs`, `tests/release-matrix.test.mjs`

**Built views** [Highlighted passage](inline-review-selection.png) · [Floating editor](inline-review-desktop.png) · [Phone editor](inline-review-phone.png)

**Verification** The production build passed. The local suite passed 83 tests with 21 opt-in checks skipped and no failures. Chromium checks covered pointer selection, keyboard activation and saving, placement above and below a quote, and the editor at 390 × 568.

## Phase 25: Comment details on demand

**Checkpoint** [Read the highlighted document](review-highlights.png), then open a comment on [desktop](review-popover.png) and [phone](review-popover-phone.png). The panel floats next to the highlighted text. The next heading stays in place when the panel opens, expands or closes.

- [x] T076 [US1] Replace permanently visible passage threads with interactive highlights. Preserve source offsets across formatting and overlapping comments, including when selecting text for another comment (FR-035, FR-036, FR-037) — `src/document-reader.ts`, `src/DocumentReview.tsx`
- [x] T077 [US1] Open the status, comment, original context and Resolve or Reopen in a single floating panel. Support keyboard and pointer activation, dismissal, bounds within the reader and the All comments fallback (FR-037) — `src/DocumentReview.tsx`, `src/style.css`
- [x] T078 [US1] Verify hidden details on save and reload, exact and overlapping highlights, selection by dragging, keyboard and phone interaction, unchanged layout, resolution, reopening and badge updates (SC-021–SC-023) — `tests/pinned-thread.test.mjs`, `tests/foundation.test.mjs`, `tests/reliability.test.mjs`, `tests/visual-workspace.test.mjs`

**Verification** The production build passed. The local suite passed 84 tests with 21 opt-in checks skipped and no failures. Browser checks covered overlapping comments, a drag across highlights, stable heading positions and a 390 × 568 viewport.

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).

Phase 16 follows the T044 review decision. T045–T048 keep every tool reachable as the top strip is removed. T049 and T050 verify the combined change.
