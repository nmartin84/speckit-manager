# Implementation Plan: Repository files

[Specification](spec.md) · [Tasks](tasks.md) · [Mockups](mockups.html)

## Viewer and navigation

Use the [split view](split-view.png) beside the existing conversation. Add Repository files immediately after Changes and expose it in the project viewer even without a feature. Keep the file tree collapsible. When the viewer is narrow, show either the [results](phone-search.png) or the [reader](phone-reader.png) at full width. Return to the same results with one action. Retain document search as a separate control.

Keep the current document or diff mounted while browsing. Preserve its scroll position and drafts without changing the selected workflow artifact. Keep the repository view in the project workspace, with its own filter, expanded folders, selection, wrap preference and scroll offsets. Cancel superseded reads and discard late responses on selection or project changes. Never reuse a preview across projects.

## Working tree and access control

Use two GET operations under the registered project API. Neither operation updates the review store, dispatches desktop links or invokes an agent.

| Operation | Response |
| --- | --- |
| `GET /api/projects/{id}/repository-files` | Sorted project-relative paths. A trailing slash identifies a directory, including an empty one. Filter this inventory locally by case-insensitive relative path. |
| `GET /api/projects/{id}/repository-file?path=…` | JSON with the saved UTF-8 text in `content`. Opening or refreshing a file rechecks access and reads it from disk. |

Reuse the repository root, segment and link checks and the 2 MiB limit. Apply built-in project exclusions, credential and key exclusions and inherited Git ignore rules to discovery and direct reads. Use the `ignore` package for nested `.gitignore` files and local `.git/info/exclude` rules without requiring a Git installation. Exclude sensitive names and inspect up to 256 bytes per eligible file during discovery for private key headers. Recheck the complete preview for key markers. Users should put other sensitive files in the project's ignore rules.

Reject links, redirected roots and nonregular files. Keep text inert, preserve whitespace and render line numbers outside the copied source. Clear stale content on errors. For files over 10,000 lines, use an unwrapped text node and update the visible line numbers on scroll to keep the number of DOM elements bounded.

## Verification

Follow the [constitution](../../.specify/memory/constitution.md) with disposable registered projects and saved test files. Exercise duplicate paths, uncommitted text, ignore changes, invalid paths, UTF-8 and size boundaries, missing files and inert markup. Test keyboard and touch navigation at 1440 × 900 and 390 × 568, both themes, draft and scroll retention, a project without documents and a delayed response across a project switch. Run the TypeScript/Vite build and regression suite.
