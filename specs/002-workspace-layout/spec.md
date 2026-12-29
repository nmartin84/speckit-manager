# Feature Specification: Workspace navigation and preferences

**Feature Branch** `002-workspace-layout` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 1](../../tasks/01-application-foundation.md) · [Milestone 9](../../tasks/09-chat-first-workspace.md) · [Milestone 13](../../tasks/13-project-setup-and-settings.md) · [Milestone 15](../../tasks/15-visual-and-journey-verification.md)
**Phase 16** Open tools over the current workspace from one bottom-left group. See the built [dark desktop](sidebar-tools-dark.png), [light desktop](sidebar-tools-light.png), [Workflows dialog](sidebar-tools-workflows.png) and [phone menu](sidebar-tools-phone.png).

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Keep the selected feature, conversation and document in view while moving between workspace tools on desktop or mobile.

## User Scenarios & Testing

### User Story 1 - Navigate across panes (Priority: P1)

As a developer, I want to keep my place while checking Git, workflows, skills or settings.

**Why this priority** The main work loop depends on the conversation and file staying together.

**Independent Test** Open a long file, type a reply and resize the panes by keyboard. Open Git and Settings from the sidebar in turn. Dismiss each dialog and check the same file, reading position and draft. Repeat using the phone menu.

#### Acceptance Scenarios

1. **Given** a selected feature and document, **When** I open and dismiss a tool, **Then** my workspace stays in place and focus returns to the launcher.
2. **Given** a narrow screen, **When** I switch from chat to documents and back, **Then** the composer and document actions remain reachable.
3. **Given** several projects, **When** I open the project dropdown, **Then** I can see the active project and framework, switch projects or register another project. Escape closes the dropdown without changing my selection.
4. **Given** a feature assigned to two components, **When** I expand both folders, **Then** both rows show the same selection and status. Filtering or collapsing folders leaves the active conversation and document intact.
5. **Given** a feature chat with an unsent reply, **When** I open Reviews beside the document path, **Then** I see reviews for the feature and its linked documents. I can open any project review without changing the active feature or losing my reply.
6. **Given** many expanded features, **When** I scroll to the last feature, **Then** the list uses all the space between the project picker and the tools. Opening a conversation or review list leaves my place in the sidebar unchanged.
7. **Given** a suggested workflow step or document review, **When** I scroll to the latest reply, **Then** the action stays at the right of the workflow row and the latest turn ends above the composer.
8. **Given** a long chat, **When** I expand the stage choices, **Then** the last line stays visible if I was at the bottom. If I was reading earlier messages, I keep my place.
9. **Given** an unsent draft, **When** I inspect a stage or open and close the narrow stage picker, **Then** the draft stays unchanged.
10. **Given** an available stage, **When** I select its preparation action, **Then** the request appears in the composer for editing before submission. I can inspect other stages and revisit completed ones from the same row.
11. **Given** an open feature, **When** I click the status in its header or use the keyboard to choose Complete, **Then** the header shows Complete and each sidebar row for that feature shows a green checkmark. My conversation, document and drafts stay open.
12. **Given** a completed feature, **When** I choose another status, **Then** the header, sidebar and Feature details reflect the change. Cancelling the selection or a failed save leaves the saved status intact.
13. **Given** a project or feature, **When** I start a new conversation, **Then** I can immediately type its name below the conversation picker in the current chat panel.
14. **Given** a focused new chat row, **When** I type a name and press Enter, **Then** the workspace opens one new conversation with that name in the current scope. Escape cancels naming and leaves my previous conversation and message draft intact.
15. **Given** a project or feature, **When** I switch documents or open a review in the reader, **Then** I see Quiet reader without a view switcher. On a wide pane the file tabs share the header. On narrow panes they move below it.
16. **Given** a task list, **When** I read a phase or check a task, **Then** I can see its heading, priority when present, and updated completion count. Source notes remain available on demand.
17. **Given** a passage in the preview, **When** I highlight text, **Then** a small popover beside the highlight offers Comment. Choosing Comment opens a floating editor beside the quote without moving the surrounding text. I can save with Save or Ctrl/Cmd + Enter. Cancel or Escape returns me to my reading position. Closing the separate file editor with unsaved changes leaves the saved preview visible and the draft available to resume.
18. **Given** a numbered task in the selected Spec Kit feature, **When** I open its discussion from chat, **Then** the highlighted row and the collapsible excerpt above the messages share a blue tint. On wide screens, the discussion opens on the left and the document stays on the right. Choosing the excerpt's file link returns me to that row.
19. **Given** an unsent reply, **When** I use the task picker, arrow buttons or feature conversation picker to switch conversations and return, **Then** my draft is still there. Clicking task text, checking a task or following a document link does not open a discussion.
20. **Given** an open task discussion, **When** I browse another file or reload the workspace, **Then** the thread remains associated with the same task ID. If that ID disappears or becomes ambiguous, I can still read the history and keep my draft.
21. **Given** a feature with numbered tasks, **When** I switch from General to a task discussion, **Then** the title and workflow stay in two compact rows. The recommendation at the right end of the steps follows the active conversation.
22. **Given** a saved workspace, **When** I reload or switch projects, **Then** I see the compact workspace from its first render. The position and size of the panes stay the same while the app discovers the framework and documents.
23. **Given** a project with long feature and chat lists, **When** I scroll either list, **Then** the setup status and all five tool buttons stay at the bottom left. Workflows, Skills and Git each open in a dialog like Framework & dependencies. Closing the dialog returns to the workspace without a Workspace shortcut.
24. **Given** an open project, **When** I choose Settings, **Then** I can reach both project configuration and app preferences from that one destination. Framework & dependencies still opens setup, and closing it returns me to the same page.
25. **Given** the desktop workspace, **When** I open a project or feature, **Then** the title and workflow rows sit above chat and documents without a separate navigation strip or buttons for collapsing feature panes. I can still resize the sidebar and the chat split.
26. **Given** a phone, **When** I open Menu and dismiss a tool, **Then** focus returns to its button in the open menu. Closing the menu restores the previous pane, conversation, file and draft.
27. **Given** a specification with several user stories, **When** I expand one story’s acceptance scenarios, **Then** I can read the first scenario, open others independently and still see the next story’s goal and priority when I collapse the list.
28. **Given** an open project, **When** I activate the chat icon immediately to the right of the theme switch, **Then** Project chat opens on the right without changing the feature, task discussion, document or workflow.
29. **Given** separate drafts in project and feature chat, **When** I hide and reopen Project chat, **Then** both drafts and the selected project conversation remain available. Reloading starts with the panel closed.
30. **Given** a phone showing Documents, **When** I open Project chat and dismiss it, **Then** I return to the same document and focus returns to the chat toggle.
31. **Given** either chat composer, **When** I click or tab into the message field, **Then** one neutral border marks the focused composer without a second outline around the text.
32. **Given** an open project or feature conversation, **When** I open the conversation picker, **Then** I see the selected chat marked with a check. I can choose another chat or dismiss the list without affecting my draft.
33. **Given** either chat input, **When** I add or delete lines or type enough text to wrap, **Then** the input grows and shrinks automatically without a resize handle. Long drafts scroll inside the input.
34. **Given** Project chat is open, **When** I switch projects, **Then** the panel stays open and shows the destination project's conversation. If I close the panel, it stays closed during subsequent project switches.
35. **Given** documents in different review states, **When** I look at the rounded file tabs, **Then** I can identify the number of unresolved comments, the approved files and the files needing review without opening each document.
36. **Given** a document with review comments, **When** I resolve the last comment, **Then** the badge changes to Needs review. Approval changes it to Approved. A later edit invalidates that approval and restores Needs review.
37. **Given** a saved draft document, **When** I request or begin a review in the reader, **Then** I can highlight text, choose Comment and post a question, inconsistency or change request. The passage stays highlighted after saving. There are no persistent comment icons beside passages or Comment button in the footer.
38. **Given** an inline comment in progress, **When** the saved revision changes, **Then** I keep my comment text and see a warning. I must choose a passage from the new revision before posting.
39. **Given** an unresolved or reopened comment, **When** I open the document, **Then** I see only its highlight at the passage. Clicking or tapping the highlight opens a floating panel with the status, type, comment, original context and Resolve. The surrounding text stays in place.
40. **Given** comments on overlapping text, **When** I click their shared words, **Then** I see both comments in one panel. Clicking a part covered by only one comment shows just that comment. Dragging across the highlights still lets me start a new comment.

### User Story 2 - Personalize future sessions (Priority: P2)

As a frequent user, I want familiar colors and defaults each time I return.

**Why this priority** Preferences remove repeated setup and keep the interface readable.

**Independent Test** Save each appearance in Settings, open a conversation and document, then reload. Compare the workspace with the palette below. Change the default agent and compare the registration form with an existing project's settings.

#### Acceptance Scenarios

1. **Given** a saved appearance, **When** I reopen the application, **Then** Dark uses VS Code Dark Modern and Light uses VS Code Light Modern without requiring me to save again.
2. **Given** a changed default agent, **When** I open registration, **Then** the new default is offered without altering existing projects.
3. **Given** an open workspace, **When** I save the other appearance, **Then** the new colors apply immediately to navigation, chat, documents, dialogs and settings. The selected feature and document stay the same.

#### Workspace palette

Use the workbench colors from Microsoft's [Dark Modern](https://github.com/microsoft/vscode/blob/main/extensions/theme-defaults/themes/dark_modern.json) and [Light Modern](https://github.com/microsoft/vscode/blob/main/extensions/theme-defaults/themes/light_modern.json) themes. Dark Modern inherits the [default dark list selection](https://github.com/microsoft/vscode/blob/main/src/vs/platform/theme/common/colors/listColors.ts).

| UI role | Dark Modern | Light Modern |
| --- | --- | --- |
| Chat and document background | `#1F1F1F` | `#FFFFFF` |
| Sidebar and workspace title row | `#181818` | `#F8F8F8` |
| Panel borders | `#2B2B2B` | `#E5E5E5` |
| Body text | `#CCCCCC` | `#3B3B3B` |
| Input background / border | `#313131` / `#3C3C3C` | `#FFFFFF` / `#CECECE` |
| Selected navigation background / text | `#04395E` / `#FFFFFF` | `#E8E8E8` / `#000000` |
| Links | `#4DAAFC` | `#005FB8` |
| Primary button and focus border | `#0078D4` | `#005FB8` |
| Primary button hover / label | `#026EC1` / `#FFFFFF` | `#0258A8` / `#FFFFFF` |

### Edge Cases

A long feature name or a short screen must leave the menu and footer reachable. With no registered project, show registration directly, retain the shared destinations and global Settings, and omit project readiness, setup and Project chat. With no reviews, show an empty state in Reviews. Reviews offers a project-wide filter. Without a feature, keep project documents and the chat toggle available.

## Requirements

### Functional Requirements

- **FR-001** The system MUST offer project selection, registration and feature navigation in the workspace. Make Workflows, Skills, Git and Settings reachable from the sidebar even before registration.
- **FR-002** The system MUST support keyboard and pointer resizing of adjacent panes, independent scrolling and narrow-screen pane navigation. Keep the sidebar, chat and reader visible together on wide workspaces with documents. Remove manual desktop pane collapse and restore.
- **FR-003** The system MUST let users save light or dark appearance, default project directory and agent, manual or isolated installation and document-save logging.
- **FR-004** The system MUST show the active storage location and keep save logs free of document content.
- **FR-005** The system MUST apply the workspace palette across all destinations using the existing `dark` and `light` preferences. Dark Modern remains the default. Keyboard focus, selected items, review states, warnings and Git changes MUST remain distinguishable in both themes.
- **FR-006** The sidebar MUST use the Guided folders design with a project dropdown, a component filter, collapsible alphabetical folders, counts and vertical guides. Count each feature once in All components, list it in every assigned group and place unassigned features in Others last. Preserve feature actions and running indicators.
- **FR-007** Place the feature conversation picker, New conversation and Manage conversations in the chat header. Place Reviews in the document viewer. The sidebar MUST contain neither list. Opening or dismissing either picker MUST preserve the active chat, document and drafts.
- **FR-008** Features MUST fill the available height between the project picker and sidebar footer. Long feature, conversation and review lists MUST scroll independently. Keep the project picker and workspace tools reachable.
- **FR-009** Feature conversations MUST use the same layout. Show the recommendation on the workflow row and keep prepare, review, skip and revisit actions accessible there. Expanded stages MUST leave room for messages and the composer. Omit the recommendation in archived chats, chats from a previous agent or chats without actions.
- **FR-010** Render the compact header, workflow row and chat-first split during discovery, before a task list exists and after it loads. Preserve the saved theme across refresh. Keep stage transitions, retry, regeneration, resume and document review available without a second guidance panel.
- **FR-011** The status indicator in the feature header MUST let users choose Draft, Under review, Changes requested, Needs re-review or Complete by pointer or keyboard. Save the choice immediately for that feature only. Offer the same choices in Feature details. Show save errors and allow retry. Project chat has no feature status control.
- **FR-012** Complete MUST show a green checkmark in every sidebar entry for the feature unless a running chat temporarily replaces it. Changing feature status MUST preserve document reviews, approvals and workflow progress. Draft resumes showing the status from document reviews when available.
- **FR-013** Both new chat actions MUST focus a single empty name field below the conversation picker in the relevant chat panel. Keep the current conversation selected while naming, including on phones.
- **FR-014** Enter or the row's confirm button MUST create and select one conversation using the trimmed name, up to 120 characters. Blank names MUST leave the row open without saving. Escape or Cancel MUST dismiss the row without creating a chat. A failed save MUST show an inline error and retain the name for retry.
- **FR-015** Use [Quiet reader](document-concepts.html) for project and feature documents. Keep the rendered preview mounted, with no Preview, Edit source, Structured view or Review tabs. Keep file navigation, Changes, search and creation accessible. Fill the available document pane with 16 pixels of padding on each side and scroll independently of the header and footer.
- **FR-016** Present task progress near the title, distinguish phase labels and priorities from heading text, and omit redundant bullets on checklists. In `tasks.md`, keep checkboxes clickable and green when checked. Task text stays selectable without per-row chat controls. Preserve original source positions, links, Markdown formatting and native SpecDD content. Keep a catalog task list's introductory links and source notes under a disclosure.
- **FR-017** Offer Request review and Begin review in the reader when applicable. Keep review status, approval and submission of unresolved feedback in the footer. Remove the separate Comment button from the footer. Preserve review history and revision checks. File editing MUST open separately and protect unsaved drafts and conflicting revisions. Never replace the saved preview with an unsaved draft.
- **FR-018** Use [Margin threads](margin-threads-light.png) for every feature, regardless of framework or task file. Keep the resizable conversation on the left and the wider reader on the right across tabs and chats. Place the chat title and controls inside the same bordered panel as the transcript. Keep the title visible while messages scroll and the reply box separate. On narrow screens provide Chat and Documents switches. For uniquely numbered checklist items in the selected Spec Kit feature’s own `tasks.md`, show the task ID, a collapsible excerpt matching the highlighted row, an independently scrolling transcript and a separate reply box. Offer previous, next and direct task selection, and links to other known task IDs mentioned in replies.
- **FR-019** Keep one active conversation per project, feature, agent and task ID. Use the saved task text as context for each new turn. Reject missing or ambiguous IDs and exclude fenced examples. Preserve the existing review, command, permission and archival rules. Navigating alone MUST NOT send messages or change a task marker.
- **FR-020** Preserve each conversation's unsent text, attachments, skills and prepared request while switching chats within a feature. Keep drafts in memory. Persist the selected conversation and saved history across reloads.
- **FR-021** Show the project and, when selected, the feature and editable status in one row with the framework and theme switch at the right. Keep component selection and feature settings accessible. Switching themes must preserve the other saved preferences.
- **FR-022** Place the workflow in a [floating panel](floating-workflow.html) aligned with the outer edges of chat and documents. Match their background, border, rounded corners and shadow. Connect the workflow steps in a single row with checkmarks for completed steps and a highlighted recommendation. Put the primary action at the far right when available. Allow stage inspection and access to Skip without changing a draft. On narrow screens, collapse the steps into a picker beside the action.
- **FR-023** Place one group of labeled icon buttons below the active project's agent and readiness in the bottom-left footer, outside both scrolling lists. Order them Workflows, Skills, Git, Framework & dependencies and Settings. Omit the Workspace shortcut. Workflows, Skills and Git MUST open named modal dialogs over the mounted workspace using the same interaction as framework setup. Close and Escape MUST dismiss only the top dialog and restore focus to its launcher.
- **FR-024** One Settings dialog MUST retain project configuration, project skills and app preferences where applicable. Remove the duplicate Project settings entry. Keep Framework & dependencies as a distinct setup action and preserve feature-specific settings in the title row.
- **FR-025** Remove the top destination strip and all three Navigation, Workspace and Documents panel buttons from every page, including the empty workspace. Leave no empty header space, replacement panel toolbar or hidden tab stops. Preserve the compact title, theme switch, workflow actions and resize dividers.
- **FR-026** Keep the Chat and Documents switches at widths up to 880 pixels when a feature and documents are available. At 600 pixels and below, provide Menu in the workspace and registration view. Keep the menu open behind tool dialogs. Close menu and Escape MUST return focus to Menu. Selecting a project, feature, chat or document reveals its content. Preserve the active pane, reading position and unsent draft when inspecting tools.
- **FR-027** Use [Stacked panels](user-story-concepts.html) in the Specification preview. Show the goal, rationale, independent test and priority together. Keep numbered acceptance scenarios in a counted disclosure under each story. Share the full-width typography, section labels and dividers of Tasks across Specification and Plan. Preserve the source text for review comments.
- **FR-028** Project chat MUST start hidden on page load and retain its open or closed state across project switches. Keep conversation selection and content specific to each project. Place one toggle immediately after the theme button, expose its expanded state and remove the sidebar shortcut. Dock the [panel](project-chat-panel.html) on the right of the workflow and panes when space permits. On smaller screens overlay the workspace below the title. Support dismissal by toggle, Close and Escape, handling an inner dialog or naming field first. Restore focus to the toggle.
- **FR-029** The panel MUST provide project conversation selection, creation, management, history and a separate composer. Keep project drafts in memory when hiding the panel or switching features. Opening it MUST preserve feature selection, task pin, recommendation, document, pane and draft. Route project stages, feature creation conversations and project review feedback to the panel. Preparing a stage alone MUST NOT submit it.
- **FR-030** Both chat composers MUST show one neutral focus border in either theme. Keep keyboard focus visible on their controls. Match the project chat icon to the theme icon’s size, stroke and muted color. Indicate the open state with a subtle background.
- **FR-031** Both conversation pickers MUST show a themed list of chat names with a check on the current chat and labels for archived or previous-agent conversations. Support pointer selection, keyboard navigation and typing the start of a title. Escape MUST dismiss the list before the panel. Dismissing the list alone must preserve the current conversation.
- **FR-032** Both message fields MUST size themselves to the draft, including wrapped lines, without a manual resize grip. Limit growth to the available composer space or twelve lines, whichever is smaller. Keep Send visible and scroll longer messages inside the field.
- **FR-033** Follow the [approved mockup](feature-chat-reviews.html) for file tabs. Use a rounded strip with an inset selected tab and retain the current workspace palette. Show a comment icon and unresolved count first, a check for Approved or a clock for Needs review. Narrow panes MAY hide the words while retaining icons, counts and accessible descriptions. Leave drafts without review activity, missing files and Changes unbadged.
- **FR-034** In Reviews, default to the selected feature and its linked documents. Offer All project reviews, including when no feature is selected. Identify same-named files by path. Grouped tabs MUST sum unresolved comments and show Approved only if every file is approved. A partially approved group with no open comments needs review.
- **FR-035** Highlight unresolved passages and keep their status and actions hidden until the reader opens the highlight. Reflect changes to outstanding comments, approval and saved revisions in the tabs and Reviews. Preserve existing feedback submission, history and approval checks.
- **FR-036** Follow the [SpecView selection interaction](https://artemsky.github.io/speckit-specview/) with the workspace palette. Only show Comment in a popover centered above the highlight, moving it below when needed. Dismiss it when the selection clears or the user presses Escape. Choosing Comment MUST open a floating card below the selection or above it when space is limited. Keep the card inside the reader without reflowing the document. Include the exact quote, comment field, save shortcut, Cancel and Save. Keep review type, line and section choices under Comment options for Markdown and SpecDD. Require an exact current range and a nonempty comment to post. Retain the text if the revision changes and require reselection. Preserve the full range across headings. Cancel and Escape MUST dismiss the form and restore the reading position.
- **FR-037** Open one floating panel at the highlighted text on click, tap, Enter or Space. Include only the comments covering that text, with status, type, body, original context and Resolve or Reopen for each. Keep the panel inside the reader without reserving document space. Close it on Escape, the close button, outside interaction or revision change. Remove resolved highlights and retain resolved and outdated threads in All comments.

### Key Entities

- **Workspace selection** — current project, feature, chat and file.
- **Preferences** — appearance, default directory, default agent, installation mode and save logging.

## Success Criteria

### Measurable Outcomes

- **SC-001** At 390, 800, 1024 and 1600 pixels wide the user can reach project selection, send and document controls without page-wide horizontal scrolling.
- **SC-002** Both themes survive reload and changing the default agent leaves every registered project's agent unchanged.
- **SC-003** In both themes, computed workspace colors match the palette table after saving and reloading. Chat text, links and code have at least 4.5:1 contrast against their backgrounds.
- **SC-004** Browsing reviews by keyboard and pointer preserves the selected conversation and its draft. A shared feature has the same selected state in every visible folder, and the project dropdown remains reachable at every width in SC-001.
- **SC-005** With 24 features and long chat and review lists at 1440 × 900 and 390 × 568, scroll to the last feature, select a chat, then open another feature’s review from All project reviews. Verify the sidebar keeps its scroll position and the original chat retains its draft.
- **SC-006** At 1440 × 900 and 390 × 568, scrolling a long conversation to the bottom leaves the suggestion in place, the end of the latest turn visible and the composer reachable. No guidance appears after the last turn.
- **SC-007** In both themes, the workflow bar stays above chat and documents. Keyboard users can inspect stages and return to their draft without losing their reading position.
- **SC-008** At desktop and phone widths, a user can mark a feature Complete or reopen it from the header. The saved choice survives reload, agrees with Feature details and updates every matching sidebar row without changing another feature or losing a draft.
- **SC-009** At 1440 × 900 and 390 × 568, activating New conversation, typing and pressing Enter opens the named chat without a second click. Verify project and feature scope, cancellation with a message draft, blank input, retry and selection after reload.
- **SC-010** Check the preview beside chat, after resizing the split and in Documents on a 390 × 568 phone. Its content width must match the scrollable viewport width minus 32 pixels. Verify one preview, no mode tabs, no page overflow, and unchanged reading position after dismissing a comment. Selecting a styled phase title must quote the exact source text. Verify that task rows have no chat buttons. Checking a task must change only its marker and refresh progress without switching chats.
- **SC-011** Open two task discussions by keyboard and pointer, switch back to General and verify the three drafts independently. Reopen the active thread after reload. Check the matching excerpt and task highlight in both palettes. Verify that named chats and task discussions have a continuous panel and that scrolling messages leaves the chat title in place. Resize the left chat pane with the keyboard and pointer, switch between Chat and Documents on narrow screens, and reach the composer at 390, 800, 1024 and 1600 pixels. Verify that reordering or editing a task preserves the ID link and deleting or duplicating it prevents a new turn.
- **SC-012** At 1024, 1440 and 2736 pixels, the seven standard stages and recommendation fit on one line. The panel aligns with chat on the left and documents on the right, with 12 pixels of space above and below. At 390 and 800 pixels, reach every stage through the picker. Prepare the recommendation from Documents on a phone. Verify that the theme persists after reload and that inspecting stages preserves drafts.
- **SC-013** Delay workspace discovery during a reload. Check the saved theme and identical header height, workflow height, chat width and reader position before and after discovery. Repeat with and without a task file. Create the file while drafting a reply, then open and close Project chat.
- **SC-014** At the widths in SC-001 in both themes, verify one footer group, one Settings entry, no Workspace or Project settings shortcut, no top strip and no Navigation, Workspace or Documents toggles. With no project, verify registration and four shared tools. With a project, exercise all five dialogs by keyboard and pointer. Check focus restoration, the selected feature, chat, draft, file and scroll position after dismissal.
- **SC-015** Repeat SC-005 with the footer visible. Its position must remain fixed while either list scrolls. At 390 × 568, reach all five actions, dismiss a dialog and then the menu with Escape, verify focus at each step and switch between Chat and Documents.
- **SC-016** Open both stories at desktop and phone widths. Use Enter and Space to inspect scenarios. Confirm the counts match the source and a comment on a story title, priority, scenario clause or plan step quotes the selected text exactly. The document must fit the pane in either theme.
- **SC-017** At 1440 × 900 verify one toggle after the theme switch, separate project and feature drafts, a readable document beside the panel and an unchanged task highlight and recommendation. At 390 × 568 verify the overlay, reachable composer, focus restoration and return to Documents. Exercise both themes, project chat creation, project-only sending and selection after reload with the panel hidden.
- **SC-018** Check both composer borders and compare the two header icons in both themes. Verify the current conversation, archived status, selection by pointer and keyboard, dismissal by Escape and outside click, and a picker that fits a 390 × 568 phone.
- **SC-019** At 1440 × 900 and 390 × 568, check both inputs for growth with Shift+Enter and wrapping, internal scrolling with long drafts, a visible Send button and a return to the original height after clearing.
- **SC-020** Switch between two projects with Project chat open. Verify the conversation changes with the project, the first draft does not appear in the second project and the original conversation is selected on return. On a phone, dismiss Menu with Escape, then reopen it to switch projects with the panel still open. Close the panel and switch again to verify it remains hidden.
- **SC-021** Check both themes and a 390 × 568 phone. Show two unresolved comments on Specification, Approved on Plan and Needs review on Tasks. Resolve one comment, edit the approved file and approve the new revision. Verify the count and both status changes, the unbadged Changes tab and access to the full labels in Reviews.
- **SC-022** Request and begin a review without opening a comment dialog. Check for no Comment action at rest, one popover after highlighting and a floating editor only after choosing Comment. Verify the next heading stays in place, the card fits the reader at 390 × 568 and Ctrl/Cmd + Enter saves. Post from a formatted selection, a line and a section containing a subheading. Check the saved quote, highlight, Resolve and Reopen, badge and unchanged source file. Change the file during composition and verify that posting stays disabled until reselection. Check keyboard focus and cancellation.
- **SC-023** Open a document with overlapping comments on desktop and at 390 × 568. Verify that the panel starts closed, opens at the selected highlight and fits the reader. Confirm the next heading stays in place even after expanding original context. Test keyboard activation, dismissal, selection across highlights, resolution, reopening and reload.
