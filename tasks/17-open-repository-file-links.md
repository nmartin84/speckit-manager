# Milestone 17 — Open repository file links in the default application

Extend the [chat transcript](16-chat-markdown-and-theme-colors.md) and [document preview](12-document-workspace-and-review.md) so activating a Markdown file link opens the existing repository file with its desktop association.

## Implementation

- [x] **17.1** Resolve chat links from the registered project root and document links from the containing document. Handle encoded filenames, absolute local file links and line fragments. Keep web links, email links and in-page anchors working in the browser.
- [x] **17.2** Dispatch an explicit click or keyboard activation through the local project API. Check repository containment and file type before invoking the Windows, macOS or Linux desktop opener. Surface missing files and launch failures in the workspace.

## Acceptance checks

- [x] **17.1** Activate links from a chat and nested document in the browser. Verify the selected project, file context, keyboard behavior and visible errors.
- [x] **17.2** Exercise path validation and desktop handoff using disposable repository files. Cover filenames with spaces, missing files, directories, linked paths, attempts to leave the project and runnable targets.

The [repository-link tests](../tests/repository-links.test.mjs) capture the filename at the desktop handoff and check the command arguments for all three platforms. The browser test uses the real local API for a missing file. The installed viewer for a successful open depends on the desktop account’s file associations.
