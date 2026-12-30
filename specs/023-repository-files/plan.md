# Implementation Plan: Repository files

[Specification](spec.md) · [Tasks](tasks.md) · [Mockups](mockups.html)

## Viewer and navigation

Use the [split view](split-view.png) beside the existing conversation. Add Repository files immediately after Changes and expose it in the project viewer even without a feature. Keep the file tree collapsible. When the viewer is narrow, show either the [results](phone-search.png) or the [reader](phone-reader.png) at full width. Return to the same results with one action. Retain document search as a separate control.

Keep the current document or diff mounted while browsing. Preserve its scroll position and drafts without changing the selected workflow artifact. Keep the repository view in the project workspace, with its own filter, expanded folders, selection, wrap preference and scroll offsets. Cancel superseded reads and discard late responses on selection or project changes. Never reuse a preview across projects.

## Working tree and access control

Use the registered project API for browsing, opening and saving files. Both GET operations leave the review store unchanged. No operation dispatches a desktop link or invokes an agent.

| Operation | Response |
| --- | --- |
| `GET /api/projects/{id}/repository-files` | Sorted project-relative paths. A trailing slash identifies a directory, including an empty one. Filter this inventory locally by case-insensitive relative path. |
| `GET /api/projects/{id}/repository-file?path=…` | JSON with saved text, revision and edit availability, or an image with MIME type, byte size and base64 data. Each open and refresh rechecks access and reads the file from disk. |
| `GET /api/projects/{id}/repository-file?href=…&source=…` | Resolve the original link relative to the optional source document or project root. Return the same checked preview plus its project-relative path. |
| `PUT /api/projects/{id}/repository-file?path=…` | Accept edited text and the opened revision. Return the saved version, or report a conflict without replacing newer work. |

Reuse the repository root, segment and link checks. Limit text previews to 2 MiB and image previews to 4 MiB. Apply built-in project exclusions, credential and key exclusions and inherited Git ignore rules to discovery and direct reads. Use the `ignore` package for nested `.gitignore` files and local `.git/info/exclude` rules without requiring a Git installation. Exclude sensitive names and inspect up to 256 bytes per eligible file during discovery for private key headers. Recheck the complete preview for key markers. Users should put other sensitive files in the project's ignore rules.

Reject links, redirected roots and nonregular files. Keep text inert, preserve whitespace and render line numbers outside the copied source. Clear stale content on errors. For files over 10,000 lines, use an unwrapped text field and update the visible line numbers on scroll to keep the number of DOM elements bounded.

## Editing and saving

Render the file in a native text field with a decorative, non-interactive layer for line numbers and syntax colors. A click or tap places the caret directly in the file. Show changes immediately and write only on Save changes or Ctrl/Cmd+S. Keep drafts in memory by project and path across tab and file switches until saved or discarded. On a conflict, show the latest disk version and require an explicit decision before using its revision.

Use the same manual-write checks as the document editor, independent of agent permissions. Revalidate the working-tree path and content, check project activity and protected packages, then compare the original byte revision immediately before a same-directory atomic replacement. Preserve UTF-8 BOM and line endings. Observe changes to reviewable documents through the existing review service. Never create a missing target.

## Image previews

Map PNG, JPEG, WebP and GIF extensions to MIME types in `shared/repository-images.ts`. Check the file signature using the same validation as chat attachments. Reject writes to image paths. Keep SVG under the inert text rules.

Decode the selected image locally before displaying it. Discard late results after a selection or project change. Show transparency over a checkerboard and preserve proportions in the available space. Let users switch to actual size and scroll within the pane. Keep the tree, filter and drafts intact when moving between images and text.

## Links from chat and documents

Handle local Markdown links and saved agent references in the workspace click handler. Keep browser navigation for web, mail and same-page links. Reveal the document pane and select Repository files. Close an overlapping project chat while keeping its draft mounted. Leave a docked chat visible.

Resolve the authored destination on the server, including encoded names, location suffixes and contained absolute paths. Pass the resulting relative path to the regular repository reader. Use that path for subsequent refreshes, drafts and saves. Cancel superseded reads and expand the linked file’s parent folders without clearing the user’s filter. Remove the desktop launcher and its API route.

## Verification

Run [link checks](../../tests/repository-links.test.mjs) alongside [repository file checks](../../tests/repository-files.test.mjs). Verify chat and document links, keyboard and narrow-screen navigation, shared drafts, image previews, access errors, external navigation and removal of the launch endpoint.

Open images from the tree and filtered results on desktop and phone. Check dimensions, fitting, actual size and draft recovery. Replace, damage and delete files between refreshes. Check blocked paths, mismatched formats, file size limits and rejected writes.

Click or tap within a line and type without changing modes. Compare the on-screen draft with the unchanged file, switch files and tabs, then save and reopen. Test concurrent saves, external edits, discard, read-only files and approval invalidation.

Follow the [constitution](../../.specify/memory/constitution.md) with disposable registered projects and saved test files. Exercise duplicate paths, uncommitted text, ignore changes, invalid paths, UTF-8 and size boundaries, missing files and inert markup. Test keyboard and touch navigation at 1440 × 900 and 390 × 568, both themes, draft and scroll retention, a project without documents and a delayed response across a project switch. Run the TypeScript/Vite build and regression suite.
