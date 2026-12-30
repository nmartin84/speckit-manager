# Feature Specification: Repository files

**Feature Branch** `023-repository-files` · **Created** 2026-12-29 · **Status** Implemented

[Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md) · [Document workspace](../011-document-workspace/spec.md) · [Chat content](../010-chat-content/spec.md)

## Overview

Let users inspect files in the current project without leaving Spec Manager. For example, while reading a task about security scanning, a reviewer can open **Repository files**, find `scripts/security.mjs`, read the code alongside the conversation and return to the same task.

Add **Repository files** to the document viewer’s tab strip beside **Changes**. Keep it available in the project viewer when no feature is selected. The tab shows the local working tree, including files outside the current feature. Let users view images, type directly in eligible text files and save changes in the same tab. Task controls and formal reviews stay in the document workspace.

## User Scenarios & Testing

### User Story 1 - Find and read a repository file (Priority: P1)

As a developer, I want to browse folders or search by path so I can check the code or configuration mentioned in a conversation.

**Independent Test** Open a project containing `src/index.ts`, `server/index.ts` and `package.json`. Find one file by browsing and the others by searching. Compare each preview with the saved file.

#### Acceptance Scenarios

1. **Given** an open feature, **when** I select Repository files, **then** I can browse from the project root while the current conversation stays open.
2. **Given** two files named `index.ts`, **when** I search for that name, **then** I see both relative paths. Searching for `server/index` narrows the results to the server file.
3. **Given** a file with uncommitted changes saved on disk, **when** I open it, **then** I see its current text, relative path and line numbers inside the viewer. I can select and copy lines without launching another application.
4. **Given** a project with no feature or specification, **when** I open Repository files, **then** I can still browse and read the project’s files.

### User Story 2 - Return to my work (Priority: P1)

As a reviewer, I want to move between a task and its implementation without losing my reading position or a reply in progress.

**Independent Test** Scroll to a task, start a chat reply, inspect a source file and switch back and forth using only the keyboard. Repeat on a phone using touch.

#### Acceptance Scenarios

1. **Given** an unsent reply and a task in view, **when** I inspect a file and return to Tasks, **then** the same task is in view and the conversation and draft are unchanged.
2. **Given** a source file opened from filtered results, **when** I visit Specification and return to Repository files, **then** the same file, scroll position, filter and expanded folders are restored.
3. **Given** a narrow screen, **when** I select a file, **then** I can use the full viewer width to read it and return to the same folder or results without repeating my search.
4. **Given** two projects with the same relative path, **when** I switch projects during a file load, **then** the previous project’s file, results and late responses never appear in the new project.

### User Story 3 - Edit and save a repository file in the web app (Priority: P1)

As a user, when I open a file in the Repository files tab, I want to click or tap directly in the text and start editing immediately, without clicking Edit or Modify, so I can make and save changes in place.

**Independent Test** Open `src/index.ts`, click in the middle of a line and type. Check that each change appears at the caret immediately and the saved file stays unchanged. Save, reopen and verify the new text on disk. Repeat with touch and with an external change before saving.

#### Acceptance Scenarios

1. **Given** a writable UTF-8 file, **when** I click or tap in the text and type, **then** the caret starts at that position, edits appear immediately in the same view and the file is marked unsaved. There is no mode switch or dialog.
2. **Given** an edited file, **when** I use **Save changes** or Ctrl/Cmd+S and the save succeeds, **then** the viewer shows the saved text and confirms the save. The conversation, reply draft and file search remain in place.
3. **Given** unsaved changes, **when** I switch files or tabs and return in the same session, **then** I see my draft for that project and path and can keep typing or discard it without writing.
4. **Given** an external change, deletion or loss of access, **when** I save, **then** my draft remains available and the app explains why it could not save. A changed version must be reviewed before retrying against it.

### User Story 4 - View an image in Repository files (Priority: P2)

As a user, when I use the Repository files tab, I want to click an image and view it right there in the tab.

**Independent Test** Select a PNG from the folder tree and a JPEG from filtered results. Verify each image and its relative path appear in the viewer without launching another application. Repeat on a phone and return to the same results.

#### Acceptance Scenarios

1. **Given** a supported image in the active project, **when** I select it in the tree or search results, **then** I see the image and its relative path in Repository files. The preview preserves the image’s proportions and fits the available space.
2. **Given** an image in view, **when** I select another file or return to the file list, **then** I keep my filter, expanded folders, conversation and unsaved drafts.
3. **Given** an image that was replaced, removed or damaged on disk, **when** I refresh, **then** I see the updated image or a clear explanation with the stale preview removed.
4. **Given** an excluded image or a link outside the project, **when** I try to browse, search or open it, **then** the app exposes neither its contents nor an eligible result.
5. **Given** a large image, **when** I select **Actual size**, **then** I can scroll within the viewer to inspect details and use **Fit to view** to see the whole image again.

### User Story 5 - Follow a file link from chat or a document (Priority: P1)

As a user, I want to click a file link in chat or the document viewer and open it in the Repository files tab so I can inspect or edit it without leaving the web app.

**Independent Test** Follow a project-relative file link from General chat, a saved file reference from a feature reply and a relative link from a nested document. Confirm the correct file opens in Repository files on desktop and phone. Edit the file, then follow another link to the same file and check that the draft remains.

#### Acceptance Scenarios

1. **Given** a local link in a chat message or saved agent reply, **when** I click, tap or press Enter, **then** the app reveals Repository files and opens the target from the active project. My conversation and unsent reply remain available.
2. **Given** a link in a nested document, **when** I follow it, **then** relative paths resolve from that document’s folder. I can return to the original document at its previous position.
3. **Given** links to text and images, **when** I follow them, **then** I get the same inline editor or read-only image viewer as a tree selection. Opening a link never writes to disk, executes file contents or launches a desktop application.
4. **Given** a missing, excluded, unsupported or outside file, **when** I follow its link, **then** I see an explanation in the tab and can browse another file. The last preview is cleared.
5. **Given** a web, email or same-page link, **when** I follow it, **then** the browser handles it without opening Repository files.

### Edge Cases

Distinguish an empty folder from a search with no matches. Refreshing a changed file shows the latest saved content or offers it for comparison when a draft exists. If the file disappears or becomes unreadable, clear the saved preview, keep any draft available to copy or discard, and explain what changed. For unsupported binary formats, corrupt images or oversized files, explain why a preview is unavailable without opening another app.

## Functional Requirements

- **FR-001** Provide a clearly labeled Repository files tab in the existing viewer for both project and feature workspaces. Keep document tabs, Changes and document search available in their existing contexts.
- **FR-002** Support expanding folders and filtering eligible files across the project by partial filename or relative path. Show each match’s full relative path. Clearing the filter restores the folder view.
- **FR-003** Preview saved UTF-8 text files up to 2 MiB, including source, configuration, Markdown and extensionless text files. Preserve indentation and line breaks. Keep line numbers out of copied text and provide a refresh action.
- **FR-004** Treat text previews and edits as inert text. Browsing must never execute code, load embedded resources, launch a desktop application, write files, change review status or send content to an agent.
- **FR-005** Restrict listing, search and preview to the active registered project. Apply the same exclusions to all three, including Git metadata, ignored paths, local credentials and private keys. Reject traversal, symbolic links and redirected roots. Recheck access on open and refresh.
- **FR-006** Preserve each view’s selection and reading position during tab switches, along with the active feature, conversation, unsaved drafts and workflow progress. Keep file browser state separate for each project.
- **FR-007** Support keyboard and touch navigation, visible focus and an accessible selected tab in both themes. Keep long paths and source lines within the viewer so they cannot push chat or navigation off screen.
- **FR-008** Make existing, writable UTF-8 files up to 2 MiB directly editable on open by pointer, touch or keyboard. Show changes as the user types. Write only on explicit save. Preserve the file’s UTF-8 byte order mark, line ending convention and executable permissions. Saving affects only the selected file and does not stage, commit, run code or contact an agent.
- **FR-009** Recheck FR-005, write permissions, managed skill protections, project activity and the opened revision on every save. Reject invalid content, stale revisions and missing targets. Keep the draft on failure and use the existing document review rules for changed specifications.
- **FR-010** Preview PNG, JPEG, WebP and GIF images up to 4 MiB in the existing viewer on desktop and mobile. Show the relative path, format, pixel dimensions and file size. Apply the same project and path safeguards as text previews. Validate the format and decode the image before display. Keep image previews read-only, with no text editing controls, script execution or external resource requests. Open SVG source as inert text under the text file rules.

- **FR-011** Route explicitly activated local file links from project chat, feature chat and rendered documents to Repository files. Resolve chat paths from the project root and document paths from the containing folder. Support root-relative paths, contained absolute paths, local file URLs, encoded names and location suffixes. Use the resolved project-relative path for selection, drafts and saves.
- **FR-012** Apply the same access and content checks as opening a file from the tree. Preserve browser navigation for non-file links. On small screens, reveal the document pane and move an overlapping project chat out of the way while retaining its state.

## Success Criteria

- **SC-001** Users can locate and read both same-named files and the root configuration file in Story 1 without leaving the app. Each preview matches the selected path and saved contents.
- **SC-002** At 1440 × 900 and 390 × 568, switching twice between Tasks and Repository files preserves both reading positions, the search and the unsent reply. No repository file or review state changes.
- **SC-003** Excluded paths yield no listings, search results or preview content. Switching projects during a read exposes zero bytes from the previous project.
- **SC-004** Refreshing a changed file displays the new text. A deleted file, an unsupported binary file and a text file over 2 MiB each show an explanation and allow another file to be opened immediately.
- **SC-005** At both screen sizes in SC-002, a user can place the caret with one click or tap, type immediately, save and reopen a file entirely in the app. Discarded edits, conflicts and rejected saves leave disk contents untouched.
- **SC-006** At both screen sizes in SC-002, users can open images from the tree and search results, see the correct image and path, and return to their work without leaving the tab or losing their place.
- **SC-007** On desktop and phone, activating a local link opens the intended file in the active workspace. Rendering a link alone makes no file request. Different links to one file share a draft. Missing or blocked targets expose no file content, and the former desktop launch route is unavailable.
