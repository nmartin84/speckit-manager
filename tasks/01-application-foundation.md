# Milestone 1 — Application foundation

A user can register a local workspace, edit a specification on disk, and reopen the workspace after restarting the app.

Start here. Use the [interface mockup](../docs/mockups/mockup.svg) for the panel layout. Read [SKILL.md](../SKILL.md) §§2, 11, 17, 19–22 and 25.

## Implementation

- [x] Inspect the repository and study Specview’s navigation and document review patterns. Evaluate the proposed React/TypeScript, Vite, Node/TypeScript, SQLite and event-stream stack. Record the stack choice, architectural risks and first runnable slice in a concise implementation plan.
- [x] Start the single-user backend on localhost by default. Put repository access, execution and storage behind backend interfaces. Use workspace IDs and repository-relative paths, with environment and configuration-file overrides for host locations.
- [x] Support LAN access through `npm start -- --host` and binding to a specific address through `--host <address>`. Print usable browser URLs and validate request hosts and browser origins against the listener.
- [x] Create `~/.spec-manager/` in the user's home profile on first startup and store project and workspace metadata in `workspace.sqlite` there. Prefer `SPEC_MANAGER_DATA` when set, then the JSON configuration's `dataDir`, then the home-profile default.
- [x] Register and reopen authorized directories. Persist project identity and settings in the metadata store. Validate resolved paths and symlinks on reads and writes, including when creating a file.
- [x] Build three resizable, collapsible panels for navigation, chat and documents. Connect the project picker and document tabs to real repository data. Add light and dark themes and settings for default directory, project defaults, logs and data location.
- [x] Render documents and support raw editing and saving. Watch for external edits, renames and deletions. Check the saved revision before writing and let the user reconcile a stale edit while retaining their draft.

## Acceptance checks

- [x] Verify the default loopback listener and opt-in LAN listener. Open the workspace API at a LAN address, perform a same-origin write, and reject unrelated hostnames and origins.

- [x] Start the server from two different directories with the same home profile and verify both open the same metadata database. Verify that a relative `dataDir` resolves from the launch directory and that `SPEC_MANAGER_DATA` overrides it.
- [x] Register a workspace containing a specification, edit it in the browser, verify the exact change on disk, restart the app and reopen the same project and file.
- [x] Change a clean file from an editor and see it refresh. Repeat with an unsaved browser draft and verify both versions are available. Verify reads and writes outside the authorized workspace are rejected, including through symlinks.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 14, 20 (project persistence).

Verified on Windows with Node 24.13 and headless Chromium. The [foundation tests](../tests/foundation.test.mjs) cover registration, native file edits, restart recovery, external changes, draft reconciliation, path containment and panel controls. The center workspace reserves agent chat for milestone 3.
