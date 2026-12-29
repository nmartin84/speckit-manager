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

## Verification

The [automated checks](../../tests/repository-files.test.mjs) used disposable projects and a saved conversation fixture. Chromium exercised the [desktop reader](repository-desktop.png) at 1440 × 900 in dark mode and the [phone reader](repository-phone.png) at 390 × 568 in light mode. Both retained the filter, source and task scroll offsets and unsent message through two round trips.

- Verified duplicate filenames, empty folders, no matches, inert HTML, selectable source without line numbers, changed and deleted files, binary and invalid UTF-8 input, the 2 MiB boundary and an 11,000-line preview.
- Verified nested ignore rules, renamed private keys, links and redirected roots, plus a delayed file response during a switch to a project without specifications.
- Checked a long relative path and a 5,000-character source line with wrapping on and off at 1440, 390 and 320 pixels. Horizontal scrolling stayed in the reader.
- The production build passed. The first full run passed 94 tests with 21 opt-in checks skipped. The final full run passed 93 with the same 21 skips. One Git workspace test encountered a SQLite lock and passed on an isolated rerun. All three repository file tests passed on both runs.
