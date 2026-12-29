# Feature Specification: Repository files

**Feature Branch** `023-repository-files` · **Created** 2026-12-29 · **Status** Implemented

[Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md) · [Document workspace](../011-document-workspace/spec.md) · [Repository links](../012-repository-links/spec.md)

## Overview

Let users inspect files in the current project without leaving Spec Manager. For example, while reading a task about security scanning, a reviewer can open **Repository files**, find `scripts/security.mjs`, read the code alongside the conversation and return to the same task.

Add **Repository files** to the document viewer’s tab strip beside **Changes**. Keep it available in the project viewer when no feature is selected. The tab shows the local working tree, including files outside the current feature. The first version is read-only. Editing, task updates and formal review actions stay in the existing document workspace.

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

### Edge Cases

Distinguish an empty folder from a search with no matches. If a file changes on disk, refreshing shows the latest saved text. If it disappears or becomes unreadable, clear the preview, explain what changed and keep the browser available. For binary, oversized or unsupported files, explain why a preview is unavailable without opening another app.

## Functional Requirements

- **FR-001** Provide a clearly labeled Repository files tab in the existing viewer for both project and feature workspaces. Keep document tabs, Changes and document search available in their existing contexts.
- **FR-002** Support expanding folders and filtering eligible files across the project by partial filename or relative path. Show each match’s full relative path. Clearing the filter restores the folder view.
- **FR-003** Preview saved UTF-8 text files up to 2 MiB, including source, configuration, Markdown and extensionless text files. Preserve indentation and line breaks. Keep line numbers out of copied text and provide a refresh action.
- **FR-004** Treat file contents as inert text. Browsing must never execute code, load embedded resources, launch a desktop application, write files, change review status or send content to an agent. Existing desktop links retain their current behavior.
- **FR-005** Restrict listing, search and preview to the active registered project. Apply the same exclusions to all three, including Git metadata, ignored paths, local credentials and private keys. Reject traversal, symbolic links and redirected roots. Recheck access on open and refresh.
- **FR-006** Preserve each view’s selection and reading position during tab switches, along with the active feature, conversation, unsaved drafts and workflow progress. Keep file browser state separate for each project.
- **FR-007** Support keyboard and touch navigation, visible focus and an accessible selected tab in both themes. Keep long paths and source lines within the viewer so they cannot push chat or navigation off screen.

## Success Criteria

- **SC-001** Users can locate and read both same-named files and the root configuration file in Story 1 without leaving the app. Each preview matches the selected path and saved contents.
- **SC-002** At 1440 × 900 and 390 × 568, switching twice between Tasks and Repository files preserves both reading positions, the search and the unsent reply. No repository file or review state changes.
- **SC-003** Excluded paths yield no listings, search results or preview content. Switching projects during a read exposes zero bytes from the previous project.
- **SC-004** Refreshing a changed file displays the new text. A deleted file, a binary file and a file over 2 MiB each show an explanation and allow another file to be opened immediately.
