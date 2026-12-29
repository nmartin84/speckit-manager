# Implementation Plan: Workspace navigation and preferences

**Branch** `002-workspace-layout` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Keep the selected feature, conversation and document in place while using tools on desktop or mobile. A shared sidebar footer opens dialogs over the populated workspace or registration view.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Global settings in SQLite, with pane and navigation state held by the browser.
- **Dependencies** [Local server and workspace storage](../001-local-runtime/plan.md)
- **Boundary** Keep navigation reachable with a long feature name, no registered project or a narrow screen.

## Constitution Check

[Project principles I, V](../../.specify/memory/constitution.md) apply. Keep shared preferences distinct from the selected project's state and make recovery controls keyboard accessible.

## Project Structure

[`src/Layout.tsx`](../../src/Layout.tsx) · [`src/main.tsx`](../../src/main.tsx) · [`src/Sidebar.tsx`](../../src/Sidebar.tsx) · [`src/Dialog.tsx`](../../src/Dialog.tsx) · [`src/WorkflowControls.tsx`](../../src/WorkflowControls.tsx) · [`src/AgentChat.tsx`](../../src/AgentChat.tsx) · [`src/style.css`](../../src/style.css)

## Implementation sequence

### 1. Navigate across panes

Compose navigation around the same project workspace. Keep the feature header and workflow rail above the scrolling chat and document panes. Derive review text, branch, framework and agent from the active selection.

Keep Guided folders, component filtering, registration and the project picker in the sidebar. Let Features fill the column down to the tools and scroll independently. Phase 23 moves conversation selection and review navigation into the panes they control.

Mount a single compact workspace in `Layout.tsx` and `main.tsx`. Keep the same pane widths and header heights while workspace discovery runs. Render the selected document once its scope is known. Cache the last applied theme for startup and use the saved settings once they arrive.

Render the active conversation’s recommendation in the workflow row. Keep the transcript and composer separate. When an expanded stage reduces the transcript height, keep the last line visible only if the reader was already at the bottom.

Render one naming form beneath the conversation picker in each chat panel. Route New chat from Manage conversations to the same field. Keep the name local until confirmation, reuse the scoped chat endpoint and select the conversation only after a successful save.

**Traceability** US1 · FR-001, FR-002, FR-006, FR-007, FR-008, FR-009, FR-010, FR-013, FR-014 · SC-001, SC-004, SC-005, SC-006, SC-007, SC-009

**Built sidebar before Phase 16** [Chats in Dark Modern](guided-folders-chats.png) · [Reviews in Light Modern](guided-folders-reviews.png) · [Long feature and chat lists](guided-folders-long-list.png)

#### Sidebar tools

The reviewed design supersedes the [initial mockup](sidebar-navigation.html). Place the logo in the project picker and start the main area at the existing title row. See the built [dark desktop](sidebar-tools-dark.png), [light desktop](sidebar-tools-light.png), [Workflows dialog](sidebar-tools-workflows.png) and [phone menu](sidebar-tools-phone.png).

In `Layout.tsx`, render Workflows, Skills, Git, Framework & dependencies and Settings in one footer below project readiness. Omit readiness and setup during registration. Remove the Workspace shortcut and keep the workspace mounted, including the Changes view. Reuse the project setup dialog pattern for all tool launchers. Give the larger tools a wide dialog with a fixed title and Close button above a scrollable body. Native modal behavior confines focus to the top dialog and restores focus on dismissal.

Use the existing workflow editor, skills library, Git workspace and Settings contents in `main.tsx`. Keep setup and feature details available from inside those tools. When Workflows reopens during an assignment refresh, follow the saved version until the user selects a different one. Keep project and app settings in the same dialog while preserving feature-specific controls in the title row.

Remove the top strip and desktop visibility controls. Retain the resizable dividers and the Chat and Documents switches through 880 pixels. At 600 pixels and below, provide Menu alongside the pane switches or above registration. Keep the menu open behind tool dialogs and handle Escape in the innermost control first. Return to the previous pane when the menu closes. Give the feature list its own scroll area above the footer.

**Traceability** US1, US2 · FR-001, FR-002, FR-008, FR-023–FR-026 · SC-005, SC-014, SC-015 · [Phase 16](tasks.md#phase-16-sidebar-navigation)


#### Quiet reader

Use [Quiet reader](document-concepts.html) in the document pane. Place the segmented file tabs beside the file actions on wide panes and below the heading on narrow panes. Keep the path, Reviews and edit action above the independently scrolling preview. Leave 16 pixels of padding on each side of the preview.

Use the Markdown parser's original offsets for the title, phase labels, priorities and task IDs. Keep the existing SpecDD renderer and revision checks. Compose comments within the saved preview and open file edits in a separate dialog. Keep draft recovery, review history, approval and feedback submission available.

Keep the green checkboxes in `tasks.md` connected to the existing revision-checked save action. Remove the row click handler, discussion icon and hover treatment. Keep links and text selection usable. Offer the task picker in Manage conversations when numbered tasks are loaded. Preserve navigation from chat excerpts back to the document.

Render [Stacked panels](user-story-concepts.html) from the existing Markdown tokens. Keep story goals visible and open the first scenario inside each expanded list. Use the action following When as the row label, and keep custom scenario content in its original Markdown layout. Derive plan step labels and document counts from the file. Keep the original heading and paragraph offsets for review.

**Traceability** US1 · FR-015, FR-016, FR-017, FR-027 · SC-010, SC-016

**Built reader** [Beside chat](quiet-reader-desktop.png) · [Expanded](quiet-reader-wide.png) · [Phone](quiet-reader-phone.png)

**Stacked panels** [Specification](reader-stacked.png) · [Expanded scenarios](reader-scenarios.png) · [Plan](reader-plan.png) · [Phone](reader-phone.png)

#### Margin threads

Use one feature layout for GitHub Spec Kit and SpecDD with [chat on the left and documents on the right](margin-threads-light.png). Keep this order across tabs and conversations. Give feature chat 36% of the available width by default and retain the split when switching features. Measure resizing from the left chat pane and let the reader fill the remaining space. Keep both panes mounted when either is hidden.

Use a single [chat panel](margin-threads-chat.png) for the title, conversation controls and scrolling messages. Align the title with the document tabs. Place the selected task’s blue excerpt between the title and the transcript. Keep the reply box separate. Use the [compact title and floating workflow](floating-workflow/margin-threads-header.png) for General and task discussions. The layers icon opens components, the native directory name opens feature settings and the framework opens workflow selection. Save theme changes through the existing settings endpoint. Keep the status picker beside the name.

Place the [floating workflow](floating-workflow.html) between the title and the panes. Share the document panel’s border, 9-pixel corner radius and shadow. Use the same side insets as the panes and a 12-pixel gap above and below on desktop. Reserve the same space during discovery. See the built [dark desktop](floating-workflow/margin-threads-desktop.png), [light desktop](floating-workflow/margin-threads-light.png) and [phone](floating-workflow/margin-threads-phone.png).

Show the active chat’s primary action at the end of the workflow row. Keep review, retry and resume behavior. Use stage details for Skip and stage preparation. When the available header width is 760 pixels or less, replace the row of stages with a picker. At 880 pixels and below, show Chat and Documents switches. Opening a task reveals chat and following the file link reveals the document.

Use [the shared Markdown task parser](../../shared/task-threads.ts) to identify unique numbered list items in the selected feature's native task file. The [reader](../../src/DocumentReview.tsx) publishes saved tasks to [the workspace](../../src/task-threads.ts). Refresh the saved file separately while a pinned conversation remains open on another document. Preserve original source offsets and keep draft edits out of the excerpt.

Store a nullable task ID on the existing chat record. Enforce uniqueness for active threads by project, scope, agent and task ID. Resolve and validate the task at creation and at the start of each turn. Supply the saved path, line, ID and text to the agent without changing the user's stored prompt. Keep independent drafts in the current feature session and retain only the selected chat ID in browser storage.

**Traceability** US1 · FR-009, FR-018, FR-019, FR-020, FR-021, FR-022 · SC-011, SC-012

**Built workspace** [Light desktop](margin-threads-light.png) · [Dark desktop](margin-threads-desktop.png) · [General chat](margin-threads-general.png) · [Tablet](margin-threads-tablet.png) · [Phone discussion](margin-threads-phone.png) · [Phone reader](margin-threads-phone-reader.png)

#### Project chat panel

The [approved design](project-chat-panel.html) moves project conversations out of feature navigation. Place the Project chat toggle immediately to the right of the theme switch in the full-width title row. Start closed on page load. Hold the open state in `App` so it survives project switches. Keep conversation data and lazy mounting in the project workspace, which remounts when the project changes. Keep the feature workflow and its panes together below the title row. Dock the panel beside them when the workspace has at least 940 pixels after sidebar resizing. Otherwise overlay the right edge and make the covered panes inert. Allow dismissal from the shade, Close, Escape or the toggle. Give nested controls first use of Escape.

On phones, move Menu from the covered workspace to the project chat header while the panel is open. Let Escape dismiss the menu first and return focus to Menu so the user can change projects without closing chat.

Create a separate `AgentChat` with the existing empty project scope on first open. Keep it mounted across feature changes and pause history polling while hidden. Keep the conversation picker, naming form and management actions inside the panel. Give the feature exclusive control over its task pin and workflow recommendation. Preserve independent drafts and the existing per-scope selection keys. Route project stages, project review feedback and feature creation to the panel. Keep all project reviews available through the Reviews scope selector.

**Traceability** US1 · FR-013, FR-018, FR-021, FR-028, FR-029 · SC-009, SC-013, SC-017 · [Phase 20](tasks.md#phase-20-project-chat-panel)

**Built workspace** [Closed](project-chat-built-closed.png) · [Dark desktop](project-chat-built-dark.png) · [Light desktop](project-chat-built-light.png) · [Phone](project-chat-built-phone.png)

#### Chat controls

Apply focus to the shared composer’s outer border. Suppress the message field’s extra outline and keep system focus colors in forced-colors mode. Use the same icon button sizing, color and stroke for Project chat and the theme switch.

Use CSS `field-sizing: content` and `resize: none` on the shared message field. Reserve two lines, grow up to twelve as text wraps and let the composer grid limit growth on short screens. Scroll excess text inside the field so the toolbar stays visible.

**Sizing and navigation checks** US1 · FR-028, FR-032 · SC-019, SC-020 · [Phase 22](tasks.md#phase-22-chat-sizing-and-project-switching)

Keep project and feature chat selections in `AgentChat`. Let [ConversationPicker](../../src/ConversationPicker.tsx) track the highlighted row while the list is open. Move the highlight with arrows, Home, End or a title prefix. Commit with Enter, Space or a click. Keep focus on the trigger and dismiss the list on Escape, focus loss or an outside click. The project panel handles a subsequent Escape.

**Built picker** [Dark desktop](project-chat-built-picker-dark.png) · [Light desktop](project-chat-built-picker-light.png) · [Phone](project-chat-built-picker-phone.png)

#### Feature chat and document reviews

Follow the [approved prototype](feature-chat-reviews.html). Share the picker and naming flow between the two chat panels, with distinct accessible names and selection keys. Keep task arrows in the feature header and offer direct task selection through Manage conversations. Keep the workflow action and pinned excerpt connected to the selected chat.

Return unresolved counts with the existing workspace review statuses after observing saved revisions. Read the counts maintained by the review transaction in `workflow_reviews`. Keep the response scoped to available reviewed files. No schema migration or per-tab requests are needed.

Use [ReviewMenu](../../src/ReviewMenu.tsx) for feature and project review selection. Apply the same badge rules to individual files and groups. Prefer the unresolved total, then approval of the entire group, then Needs review for remaining active reviews. Preserve the exact document status in the reader. Show passage feedback on demand as described in [Phase 25](#comment-details-on-demand).

**Traceability** US1, US2 · FR-007, FR-008, FR-013, FR-031, FR-033–FR-035 · SC-004, SC-005, SC-009, SC-018, SC-021 · [Phase 23](tasks.md#phase-23-feature-chat-and-document-reviews)

**Built views** [Dark desktop](feature-chat-reviews-built-dark.png) · [Feature picker](feature-chat-reviews-built-picker.png) · [Light review menu](feature-chat-reviews-built-light.png) · [Phone](feature-chat-reviews-built-phone.png)

#### Inline comments and document reviews

Place Request review and Begin review in the reader header for eligible revisions. Keep status, Approve and Submit feedback to agent in the footer. Remove the footer Comment button and the comment dialog. Keep the separate agent feedback preview so reviewers can check the batch before sending it.

In [DocumentReview](../../src/DocumentReview.tsx), center a small Comment popover over highlighted text. Keep passages free of permanent comment controls. Allow Tab and Enter to activate the action and Escape to dismiss it. Use the existing source offsets from [document-reader](../../src/document-reader.ts) to quote the saved text.

Follow the [SpecView demo](https://artemsky.github.io/speckit-specview/) for the two-step interaction. Measure the selected range, then float a card up to 440 pixels wide at the left edge of the quote. Prefer the space below the range, flip above if needed and clamp to the reader when the pane resizes. Preserve text layout. Focus the input and show Cancel, Save and the Ctrl/Cmd + Enter shortcut. The Comment chip opens review type, line and section options, including nested headings. If the selection cannot be mapped precisely, require an explicit choice.

Bind the quote to the saved revision. If the file changes, keep the draft text, invalidate the quote and ask the reviewer to select again. Use the existing version-checked review operations. Keep the original range even when it spans headings. Return focus and reading position on cancellation.

**Traceability** US1 · FR-017, FR-035, FR-036 · SC-010, SC-016, SC-021, SC-022 · [Phase 24](tasks.md#phase-24-inline-comments-and-document-reviews)

**Built views** [Selection popover](inline-review-selection.png) · [Desktop editor](inline-review-desktop.png) · [Phone editor](inline-review-phone.png)

#### Comment details on demand

Keep the document at its original height after saving or loading comments. In [document-reader.ts](../../src/document-reader.ts), split rendered text at unresolved comment boundaries. Preserve the original source offsets for each fragment, including escaped characters. Associate the fragment with every comment that covers it. A drag across fragments still selects source text for the comment editor.

In [DocumentReview](../../src/DocumentReview.tsx), use the clicked line of the highlight to position a single floating panel with the same bounds as the comment editor. Let the reviewer open it by pointer or keyboard. Show status, type, body, original context and the individual Resolve or Reopen action. Refresh the highlights and counts after either action. Keep the panel open for immediate reversal and dismiss it on Escape, Close, outside interaction or a revision change. Keep resolved and outdated comments accessible from All comments.

**Traceability** US1 · FR-035–FR-037 · SC-021–SC-023 · [Phase 25](tasks.md#phase-25-comment-details-on-demand)

**Built views** [Highlights at rest](review-highlights.png) · [Open panel](review-popover.png) · [Phone panel](review-popover-phone.png)

### 2. Personalize future sessions

Read global preferences through /api/state and save through PUT /api/settings. Map the existing `dark` and `light` values to [Dark Modern and Light Modern](spec.md#workspace-palette) in the shared stylesheet. Use separate colors for links, primary actions, focus and selection across destinations, dialogs and live content. Keep registration defaults separate from project identity.

**Traceability** US2 · FR-003, FR-004, FR-005 · SC-002, SC-003

## Verification

Run `node --test tests/pinned-thread.test.mjs` after building. Check pane order, the initial split, keyboard and pointer resizing and switching panes on a phone. Exercise separate drafts, a prepared stage, keyboard selection, related tasks, file navigation, task edits and reload. Check that repeated opens reuse one conversation, archives retain their history and an ambiguous or missing ID cannot start a new turn.

For Phase 16, check the footer against SC-014 and SC-015, including registration, setup dismissal, nested dialogs, keyboard focus and restoring a draft. Run `node --test tests/onboarding-operations.test.mjs tests/release-matrix.test.mjs` alongside the workspace checks. The live release matrix remains opt-in.

Check the reader in both themes. Verify badge updates on comment resolution, approval and external edits. Check the feature filter, project-wide reviews and independent scrolling with 24 features. Open a linked document, expand source notes, toggle a task, comment on a formatted heading and dismiss the inline form. Check stale comment recovery, section anchors and keyboard focus on desktop and at phone width. Reopen an editor draft after a file change and verify conflict handling. Exercise revision comparison, feedback and approval against a disposable project.

Start a chat by pointer and keyboard on desktop and phone. Type immediately, cancel with Escape, then confirm a name with Enter. Check blank names, failed saves, retry and selection after reload in project and feature chat.

Scroll a long chat to the latest turn on desktop and a short phone screen. Check the workflow action in both themes. Inspect stage choices by keyboard and verify draft, scroll position and composer access.

Hold the workspace response on reload with and without a task list. Compare the two header rows and pane geometry before and after releasing the response. Confirm that discovering tasks while typing leaves the draft intact. Open Project chat, verify the project and feature conversations independently, then close it and compare the original pane geometry. (SC-013, SC-017)

Switch pages and resize panes in both themes while a long document and a live conversation are open. Check computed colors against the palette table and keep the desktop demo as the reference for layout and typography. Exercise project switching, registration, shared features, filtering, keyboard conversation selection, empty reviews and opening a review with a chat draft present.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/visual-workspace.test.mjs`](../../tests/visual-workspace.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/visual-workspace.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 9](../../tasks/09-chat-first-workspace.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md) · [Milestone 15](../../tasks/15-visual-and-journey-verification.md)
