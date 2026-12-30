# Tasks: Repository files

[Specification](spec.md) · [Plan](plan.md) · [Mockups](mockups.html)

## User Story 1 - Find and read a repository file

- [x] T001 Apply the same project boundary, path, ignore and credential rules to inventory and direct reads in `server/repository.ts` and `server/repository-files.ts`.
- [x] T002 Add read-only project routes in `server/main.ts`. Limit UTF-8 previews to 2 MiB and distinguish missing, inaccessible, binary, unsupported and oversized files.
- [x] T003 Add the project and feature tab, expandable tree, path filter, selectable numbered source and refresh in `src/main.tsx` and `src/RepositoryFiles.tsx`.
- [x] T004 Cover access restrictions, saved text, refresh and error recovery in `tests/repository-files.test.mjs`.

## User Story 2 - Return to my work

- [x] T005 Preserve the active document, conversation, draft and reader positions across tab switches. Isolate project state and discard stale requests.
- [x] T006 Implement collapsible desktop navigation, full-width mobile reading, visible keyboard focus and both themes in the viewer and its styles.
- [x] T007 Exercise keyboard, touch, duplicate names, project-only browsing, inert text and delayed responses in disposable workspaces.
- [x] T008 Run the build and regression tests and record verification results here.

## User Story 3 - Edit and save a repository file in the web app

- [x] T009 Add revision-aware saves for existing files and enforce access, size, encoding, conflict and project write checks.
- [x] T010 Let users click or tap directly in the file and type immediately in `src/RepositoryEditor.tsx`. Support explicit save, discard, draft recovery and conflict handling in the same tab.
- [x] T011 Verify desktop and phone editing, on-disk changes, failed saves, protected files and review consistency using disposable projects.

## User Story 4 - View an image in Repository files

- [x] T012 Preview eligible PNG, JPEG, WebP and GIF files in the tab with their relative path, dimensions, size and an explanation for invalid or unavailable images.
- [x] T013 Verify image selection from folders and filtered results on desktop and phone, including refresh, access restrictions and draft retention.

## User Story 5 - Follow a file link from chat or a document

- [x] T014 Route local links from chat and document previews to Repository files in `src/main.tsx`. Reveal the selected file on desktop and mobile without losing the originating context.
- [x] T015 Resolve link paths in `server/repository.ts` and use the guarded repository read API in `server/main.ts`. Remove the platform launcher and its endpoint.
- [x] T016 Open linked text and images in `src/RepositoryFiles.tsx`, using the resolved path for tree selection, drafts, refresh and save.
- [x] T017 Replace desktop dispatch tests with in-app navigation and access tests in `tests/repository-links.test.mjs`. Retire the superseded desktop feature and update references.

## Verification

The [automated checks](../../tests/repository-files.test.mjs) used disposable projects and a saved conversation fixture. Chromium exercised the [desktop reader](repository-desktop.png) at 1440 × 900 in dark mode and the [phone reader](repository-phone.png) at 390 × 568 in light mode. Both retained the filter, source and task scroll offsets and unsent message through two round trips.

- Verified duplicate filenames, empty folders, no matches, inert HTML, selectable source without line numbers, changed and deleted files, binary and invalid UTF-8 input, the 2 MiB boundary and an 11,000-line preview.
- Verified nested ignore rules, renamed private keys, links and redirected roots, plus a delayed file response during a switch to a project without specifications.
- Checked a long relative path and a 5,000-character source line with wrapping on and off at 1440, 390 and 320 pixels. Horizontal scrolling stayed in the reader.
- The initial reader build passed. The first full run passed 94 tests with 21 opt-in checks skipped. A repeat passed 93 with the same 21 skips. One Git workspace test encountered a SQLite lock and passed on an isolated rerun. All three original repository file tests passed on both runs.

### Inline editing

- In the [desktop editor](editor-desktop.png) and [phone editor](editor-phone.png), one click or tap placed the caret within a line. Typed characters appeared there immediately. The on-disk file stayed unchanged until Ctrl+S on desktop or Save changes on mobile.
- Verified that switching between same-named files and visiting Tasks retained the draft. After an external edit, saving preserved both versions for review. Discarding the draft left the external edit intact.
- Verified read-only packages, competing saves, busy projects, ignored and missing targets, byte order marks, CRLF line endings, the size limit and invalidation of a previous document approval.
- Verified undo and wrapping a 5,000-character line at 320 pixels. The production build and targeted security lint passed. The final regression run passed 95 tests, including all four repository file tests, with 21 opt-in tests skipped.

### Image previews

- Checked the [desktop preview](image-desktop.png) and [phone preview](image-phone.png) in Chromium. Opened a PNG from the folder tree and JPEG, WebP and GIF files from filtered results. Verified fitted proportions, actual size, file details and return to an unsaved text draft.
- Replaced a 512 × 512 PNG with a 192 × 192 PNG and refreshed. A damaged replacement and a subsequent deletion each cleared the preview and explained the problem.
- Verified rejection of oversized files, format mismatches, private keys, ignored and linked paths, and attempts to write image files through the text editor API.
- The production build and targeted security lint passed. The full regression run passed 96 tests, including all five repository file tests, with 21 opt-in tests skipped.

### Links from chat and documents

- The [link tests](../../tests/repository-links.test.mjs) opened saved General and feature replies, user message links and nested document links in Chromium. The same target retained its draft across three link forms and saved to the correct file. Phone checks covered the project chat overlay, feature chat and a linked image.
- Verified inert HTML source, encoded names, local file URLs, line suffixes, normal web and fragment navigation, and errors for missing, ignored, linked or outside files. The retired launch endpoint returned HTTP 404.
- The build, targeted security lint and all eight focused tests passed. The full run passed 96 tests with no failures and 21 opt-in tests skipped.
