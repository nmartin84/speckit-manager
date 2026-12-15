# Milestone 18 — Skills management

Manage reusable skill packages in a global library, install them for individual projects or users, and prepare native invocations in feature chat and workflow stages.

The checklist covers twenty implementation tasks. Each task identifies its dependencies and acceptance checks. See [release acceptance](#release-acceptance) for the complete user journeys and [native compatibility](#native-compatibility) for agent-specific behavior.

## Data model and persistence

- [x] **18.1 · Define the shared skill contracts.** In `shared/skills.ts` (new), define package, revision, source, assignment, receipt, observed copy, capability and stage-reference types. Separate intended scope, management authority and effective invocation. **Depends on** none. **Accept when** fixtures can represent duplicate names, an uninstalled library revision, an inherited external copy and a locally modified installation independently.
- [x] **18.2 · Persist metadata and immutable package revisions.** Extend `server/store.ts` and introduce `server/skill-library.ts`. Store package trees under the configured data directory and index revisions, assignments, receipts and pending operations in SQLite. Support repository-only identities. **Depends on** 18.1. **Accept when** upgrading a populated database preserves existing projects and chats, reopening restores pins and provenance, and identical revision retries leave one complete package.

## Package management and input validation

- [x] **18.3 · Validate complete packages as inert files.** In `server/skill-packages.ts` (new), reuse applicable containment primitives in `server/repository.ts`. Enumerate every accepted file with a digest and bounded size/count. Reject traversal, absolute or colliding entries, devices and unsafe links, junctions and archive expansion. Render previews without executing embedded content. **Depends on** 18.1. **Accept when** directory and ZIP fixtures round-trip nested scripts, references and binary assets, invalid input leaves no published package or outside write, and a script marker is never executed.
- [x] **18.4 · Import from Git, a local directory or a ZIP.** Connect `server/skill-packages.ts`, `server/skill-library.ts` and `server/main.ts`. Accept an explicitly selected source and package subdirectory, stage it outside discovery, resolve Git refs to commits and discard checkout metadata. Use bounded acquisition, validated Git arguments and a checkout/export path that does not run source-provided hooks or filters. **Depends on** 18.2, 18.3. **Accept when** all three sources import via the API, a multi-skill source offers a choice, cancellation publishes nothing, and importing creates no assignment or native install.

## Agent adapters and native discovery

- [x] **18.5 · Extend the dispatcher with skill capabilities.** In `server/agents.ts`, `server/agent-wire.ts` and `shared/skills.ts`, add adapter operations for roots, scoped discovery, compatibility, precedence, effective availability, install/remove targets, invocation, refresh and restart guidance. Share the approved filesystem writer in 18.10. **Depends on** 18.1. **Accept when** an unavailable executable, unsupported feature or unknown session state returns a specific reason and existing chat-driver selection still works.
- [x] **18.6 · Implement Codex discovery and invocation.** Extend `server/codex-agent.ts` and the Codex skills adapter. Scope app-server inventory to the actual working directory, preserve duplicate paths, bind selected mentions to native skill inputs and support path-specific configuration where verified. **Depends on** 18.5. **Accept when** repository and user copies are independently visible, the chosen duplicate is the one submitted, and a stale catalog or restart-pending configuration is accurately reported.
- [x] **18.7 · Implement Claude Code discovery and invocation.** Extend `server/claude-agent.ts` and the Claude skills adapter. Resolve effective command names, personal/project precedence, user-invocable flags, invocation restrictions and watched directories. Verify slash submission and stacking through the actual stream-JSON transport. **Depends on** 18.5. **Accept when** a shadowed project copy cannot masquerade as callable, a model-only skill cannot be explicitly selected, and restricted sessions expose only verified operations.
- [x] **18.8 · Implement Devin CLI discovery and invocation.** Extend `server/devin-agent.ts` and the Devin skills adapter. Resolve platform-specific roots and enabled imports, inspect triggers and execution overrides, and verify explicit slash invocation via ACP. **Depends on** 18.5. **Accept when** platform fixtures include Windows and XDG user roots, model-only or conflicting skills explain their restriction, and unverified duplicate selection, stacking or reload semantics are reported explicitly.
- [x] **18.9 · Build the effective project inventory.** In `server/skill-inventory.ts` (new), `server/frameworks.ts` and `server/main.ts`, reconcile assignments, receipts, framework evidence and the selected adapter's observations. Show owners, conflicting names, effective path, visibility, version drift and affected projects. Refresh on demand and after mutations. **Depends on** 18.2, 18.5 and the adapter being integrated (18.6–18.8). **Accept when** Standard/Lean framework skills point to framework maintenance, ordinary external skills stay external, SpecDD actions remain distinct, and users can distinguish an absent copy from incomplete discovery.

## Installation, project assignment and version management

- [x] **18.10 · Preview and apply native installation and removal.** In `server/skill-installation.ts` (new), `server/main.ts`, `server/store.ts` and relevant project write entry points, resolve the adapter target, preview exact paths and shared-root impact, and verify approval under a destination lock. Check ownership and current bytes again, stage writes, verify installed files and reconcile on startup. Route framework-owned writes to setup and require location-specific consent for external changes, including through generic document-save routes. **Depends on** 18.3, 18.9. **Accept when** cancellation, stale approvals, root changes and competing writes cannot change files, simulated interruption is recoverable, and removing a managed copy preserves other files and reveals any inherited copy.
- [x] **18.11 · Assign projects and handle agent changes.** Connect `server/skill-installation.ts`, `server/store.ts`, `server/main.ts` and `src/AgentSettings.tsx`. Support project-default installs, multi-project outcomes, explicit user installs, project-only packages, unassignment and scoped native disable or picker hiding. Revalidate after the existing confirmed project agent change and offer a migration preview. **Depends on** 18.10. **Accept when** two projects can select independent versions, a failed target can be retried alone, inherited availability remains accurate after unassigning, and switching agents preserves old files, assignments and conversations.
- [x] **18.12 · Update, pin and repair installations.** In `server/skill-library.ts`, `server/skill-installation.ts` and `server/main.ts`, compare available source revisions, the receipt manifest and live files. Preview project impact for updates and library removal. Expose pin, keep edits, save a customized revision, apply a reviewed update and reinstall/repair. **Depends on** 18.10, 18.11. **Accept when** a changed library revision writes no native files, a missing asset can be repaired, modifications and extra files survive a declined update, and removing the library entry leaves existing installations identifiable.

## Library, project settings and editor

- [x] **18.13 · Deliver the global Skills Library.** Add the Skills destination to `src/Layout.tsx` and both shell branches in `src/main.tsx`. Implement `src/SkillsLibrary.tsx` (new) with a searchable, filterable catalog, editable categories, details, package tree, source/version metadata, supported agents, installed locations and assigned projects. Connect import, assignment and explicit user-install dialogs to the real APIs. **Depends on** 18.4, 18.9, 18.11. **Accept when** a user can import before registering a project, then select two projects, approve destinations and inspect the verified results in both themes.
- [x] **18.14 · Deliver the project Skills settings tab.** Add `src/ProjectSkills.tsx` (new) to the project settings view in `src/main.tsx`. Share details, assignment, installation and version controls with the library. Support direct repository import, version selection, pinning, status refresh, native disable where supported and remediation after an agent switch. Provide the same impact and update controls in library details. **Depends on** 18.12, 18.13. **Accept when** a user can identify inherited, protected, incompatible, outdated, modified and missing copies, repair a selected installation, and see the difference between picker visibility and native access.
- [x] **18.15 · Create and edit complete packages.** Add `src/SkillEditor.tsx` (new) and package-scoped read/write endpoints in `server/main.ts` and `server/skill-packages.ts`. Reuse Markdown preview and revision-checked saves. Support raw frontmatter, instructions, structured name/description, directories, script/reference editing and binary asset import/export. Allow saving to the library or, after preview, directly to a project. **Depends on** 18.3, 18.4, 18.10. **Accept when** both destinations can reopen edits, concurrent changes preserve the user's draft, unknown metadata and untouched files survive, and invalid fields identify the affected agent before installation.

## Chat and guided workflow integration

- [x] **18.16 · Prepare and submit native skills in chat.** Extend `src/AgentChat.tsx`, `server/feature-workspace.ts`, `server/chat.ts` and the driver input in `server/agent-wire.ts`. Show searchable effective skills beside commands, descriptions and ownership. Use capability-aware selection, retain normal editable draft behavior and reconcile selected IDs with final text at send time. Revalidate the project agent, permissions, effective feature settings and native copy. **Depends on** 18.9 and the relevant adapter. **Accept when** canceling sends zero turns, removing a mention drops its binding, a changed target prompts refresh, and a submitted selection arrives once through the expected native transport without advancing a framework stage.
- [x] **18.17 · Persist skill references in workflow versions.** Extend `shared/workspace.ts`, `server/workflow-templates.ts` and `src/WorkflowEditor.tsx`. Edit required/recommended references and stage invocation instructions, carry them through publish/export/import and prompt for resolution in a different project. **Depends on** 18.1, 18.9. **Accept when** a version round-trips references and instructions, old templates still load, importing an unresolved reference preserves it for remediation, and publishing a change preserves prior versions.
- [x] **18.18 · Validate skills during guided progression.** Extend `server/workflows.ts`, `server/feature-workspace.ts`, `src/WorkflowControls.tsx` and `src/AgentChat.tsx`. Show skill availability when previewing workflow assignment. Recheck on stage preparation and submission. Offer assign/install on the affected requirement and return to the same stage. Compose supported selections with the existing framework action or stage instruction. For an unsupported combination, explain which explicit user action is available. **Depends on** 18.11, 18.16, 18.17. **Accept when** only affected stages are gated by missing requirements, optional skills remain advisory, existing approvals still apply, and remediation or completion starts zero subsequent turns.

## Integration and release verification

- [x] **18.19 · Exercise storage, ownership and recovery boundaries.** Add `tests/skills.test.mjs` (new) using disposable repositories, temporary user roots and an isolated SQLite database. Extend `tests/workflows.test.mjs` for old templates and unresolved skill references. **Depends on** 18.12, 18.18. **Accept when** malformed archives, links, conflicting names, stale approvals, interrupted operations, concurrent writers and restart/retry paths leave disk and metadata consistent. Verify framework protection through both skills and document APIs.
- [ ] **18.20 · Verify browser journeys and native transports.** Extend `tests/foundation.test.mjs`, `tests/integrations.test.mjs` and the opt-in `tests/release-matrix.test.mjs`. Exercise the AC01–AC15 journeys in the [release acceptance criteria](#release-acceptance), keyboard and theme behavior, two independent projects, agent change and restart. Use harmless skills in isolated homes to verify effective native selection in new and resumed sessions. **Depends on** 18.6–18.8, 18.13–18.19. **Accept when** build and automated suites pass and each agent has recorded version, platform, transport and observed results or a named unsupported/untested capability. A simulated reply alone cannot establish native support.

## Parallel work and first usable slice

After 18.1, persistence (18.2), package validation (18.3) and the adapter contract (18.5) can proceed independently. The three adapter tasks use separate drivers and can run in parallel with package import. Integrate one verified adapter first to exercise import → assignment → approved project install → editable chat invocation. Add the other adapters through the same inventory and installation paths. After inventory, workflow version editing and chat preparation can proceed independently. Package editing can proceed alongside the settings UI once the writer is available. Coordinate shared route/type edits before merging each slice.

## Verification on December 12, 2026

The Windows browser tests exercise the library before project registration, both themes, package editing, two independent project approvals, and canceling or editing a feature-chat draft. Storage tests cover local Git, ZIP and directory sources, stale previews, pins, inherited copies, framework protection, restart recovery and preservation of edits. Remote import accepts public GitHub HTTPS URLs. A local checkout can supply other Git sources.

| Installed CLI | Transport observation on Windows |
| --- | --- |
| Codex 0.174.0 | The selected project package reached the local model endpoint in new and resumed app-server sessions. The duplicate in the isolated user home was absent from the native catalog. Path-specific configuration took effect in a fresh process. Stale configuration approvals were rejected. Installing a required skill opened its workflow stage and removing it blocked the stage again. |
| Claude Code 2.1.263 | The instructions from a single project slash command reached the loopback Messages endpoint in new and resumed writable stream-JSON sessions. Only the first command expanded in a stacked request. Restricted mode omitted the command from its catalog. The picker enables the verified single-command form on this version. |
| Devin CLI 3000.11.1 | The isolated ACP process exited with code 1 before opening a session. Explicit invocation, duplicate resolution, stacking and reload remain unverified. The project inventory reports filesystem observations, configured imports and execution restrictions. |

Run the dedicated native probes with `SPEC_MANAGER_TEST_SKILL_TRANSPORTS=1` and `node --test --test-name-pattern="live skill" tests/release-matrix.test.mjs`. Codex and Claude verification inspects expanded instructions received at a loopback endpoint. Native runs on Linux remain outstanding.

On December 15, a signed-in Windows Devin CLI 3000.11.1 session invoked a single project skill through ACP. The chat picker checks the command’s trigger and directory against `devin skills list` and the driver checks the current session’s command catalog before submission. A new writable chat loaded an HTTP MCP tool from the project-root `.mcp.json`; a resumed chat loaded it from `.devin/mcp_config.json`. Both returned a fresh token supplied only by the tool after per-call approval. Read-only mode could list the tool but could not approve that call. Devin did not discover MCP JSON files inside the skill package. To repeat the signed-in test, set `SPEC_MANAGER_TEST_DEVIN_MCP=1` and run `node --test --test-name-pattern="signed-in Devin" tests/release-matrix.test.mjs`.

## Release acceptance

| ID | Observable result |
| --- | --- |
| AC01 | Open the global Skills Library with zero or multiple registered projects, search and filter it in both themes. |
| AC02 | Refresh discovery and identify an existing external installation without writing to it. |
| AC03 | Import the same example from Git, directory and ZIP. Each produces the complete package and leaves native roots untouched. |
| AC04 | Create and edit a skill with frontmatter, a script and a binary asset. Reopen it and verify the saved revision and untouched bytes. |
| AC05 | Assign a reusable package to two selected projects and see their individual results and versions in its details. |
| AC06 | Preview, cancel, then approve a project install. Only approval writes the verified native copy. Repeat with explicit user scope and inspect the inherited effect. |
| AC07 | Distinguish inherited, framework-managed and external copies. Framework controls lead to setup and external writes require explicit approval. |
| AC08 | Show which copy the configured agent can invoke and explain incompatible, ambiguous, hidden or restart-pending states. |
| AC09 | Select, edit, cancel and submit native skill drafts. Only submission starts a turn, using the feature's effective settings. |
| AC10 | Publish a workflow version with required and recommended stage skills and invocation instructions, then assign it to a feature. |
| AC11 | Remove a required skill, observe the affected stage gate, remediate it and prepare a draft. An absent recommendation leaves the stage usable. |
| AC12 | Publish a new library revision with a pinned and a locally edited project copy. Both survive. Only an explicitly selected and approved update changes an installation. |
| AC13 | Remove an application-managed copy after preview. Preserve neighboring and unmanaged files and reveal any remaining native copy. |
| AC14 | Restart the application and recover assignments, pins, provenance, workflow references and accurate observed installation state. |
| AC15 | Switch the project agent, inspect compatibility and migration options, and confirm old files and historical conversations remain accessible. |

## User journeys

### 1. Build a reusable library

Open Skills from primary navigation, including before registering a project. Search by name or description and filter by category, agent compatibility, source, project and installation status. The details panel shows the description, package tree, source, revision, supported agents, installation locations and assigned projects. Include discovered installations even when the user has never imported them.

Import a selected package from a Git repository, directory or ZIP. When a source contains multiple packages, let the user choose. Create a new package or edit its name, description, frontmatter, Markdown, scripts, references and assets. Provide raw editing, rendered Markdown, file and directory operations, agent-specific validation and conflict feedback. Preserve unknown fields and binary files. Saving to the library makes a revision available for assignment. Native installation requires a separate choice.

### 2. Manage a project's skills

From a library entry, select one or more projects. From the Skills tab in project settings, assign, create or import directly into the repository. Default each assignment to a project installation. Preview and approve destinations and file changes, then verify what the configured agent can discover. Offer user-level installation as an explicit scope with its own impact preview, including visibility in other projects or agents sharing that directory.

Show the requested version, installed revision, native location and effective availability. Let the user pin, update, repair, remove or unassign as applicable. Show available, installed, inherited, incompatible, missing, outdated and locally modified states with text. Scope, ownership and health can coexist. A modified project installation can still be available to chat.

| What the user sees | Management rule |
| --- | --- |
| Library package | Application owns the stored revision. Removing a library entry shows dependent projects and preserves installed copies and their provenance. |
| User-level installation | Inherited wherever the native agent discovers it. Removing one project's assignment leaves inherited access visible. |
| Project installation | Record the repository, agent, physical package and installed revision. Show whether this copy actually wins native resolution. |
| Framework-managed | Attribute ownership using framework evidence. Direct the user to framework setup, update or repair for changes. |
| Externally managed | Discovery grants read access. Editing, adopting or removing a package requires explicit authorization for that package and location. |

Offer native enable/disable only where the adapter can verify its effect and scope. Label an application-only preference “Hidden from picker” and continue to display native availability. On a confirmed project agent change, revalidate assignments, pins and workflow references and offer migration actions. Retain old native files until the user approves a separate operation.

### 3. Use skills in feature chat

Place a searchable Skills picker alongside framework commands. Show descriptions, ownership, compatibility and the effective native copy. Allow one selection or several when the transport supports the combination. Selection prepares an editable invocation. Closing or editing the draft must have no execution side effects. Send uses the existing conversation, project agent, effective feature model and supported reasoning settings. If availability, settings or the resolved copy have changed, explain what the user needs to refresh. Enforce read-only and approval rules on the submitted turn.

### 4. Configure a guided workflow

In a custom workflow stage, choose required and recommended skills and enter invocation instructions. Preserve references across workflow publishing, export, import and version assignment. Validate them when assigning the workflow to a feature and again before preparing or submitting a stage. A missing or incompatible required skill blocks that stage with an explanation and an install or assign action where available. A missing recommendation is advisory. Returning from remediation reevaluates the stage. A ready stage offers an editable draft and awaits the user's submission. Applying a workflow, installing a skill or completing a stage never starts the next turn.

## Installation and storage requirements

- Keep complete, versioned packages on the managed filesystem and metadata in the existing local database. Native installations live in the agent's supported repository or user directory.
- Treat imported files as data. Validate package structure and size, confine reads and writes to approved roots, and keep scripts, hooks, dynamic substitutions and embedded Markdown content inert during management.
- Preview updates and removals with affected projects, paths, unmanaged files, local differences and pins. Recheck at apply time. A stale approval cannot authorize a different operation. Keep customized files recoverable and report per-project outcomes after interruption or partial failure.
- Use the existing compact shell, theme tokens, dialogs and keyboard navigation. Unsupported actions explain the agent, session, scope or ownership constraint. The first release uses local execution and storage.

## Existing integration points

| Existing path | Extension or constraint |
| --- | --- |
| `server/agents.ts`, `server/agent-wire.ts`, three agent drivers | The dispatcher currently returns a tool and chat driver. Add a companion skills adapter with capabilities keyed to the installed version, project working directory, execution mode and transport. Keep framework actions in their current adapter. |
| `server/frameworks.ts`, `server/framework-setup.ts` | Standard and Lean discover installed Spec Kit actions from manifests and legacy path patterns. Reuse their evidence and maintenance path. A same-named package alone cannot establish ownership. SpecDD bootstrap instructions and old prompt files remain framework actions. |
| `server/store.ts`, `server/main.ts`, `server/execution.ts` | Use the existing WorkspaceStore migrations, data directory, local API and process provider. Generalize project write exclusion across skill writes, framework setup, agent changes and active turns. Serialize shared user-root changes by physical destination. |
| `server/repository.ts`, `src/DocumentPane.tsx`, `src/document-reader.ts` | Existing document APIs handle Markdown and .sdd files with revision checks. Packages also contain directories and arbitrary assets. Reuse containment and rendering logic within package-specific boundaries. Route edits of protected skill files through the same ownership checks, including the document editor. |
| `src/Layout.tsx`, `src/main.tsx`, `src/AgentSettings.tsx`, `src/ToolInstallation.tsx` | Reuse the destination rail, project settings, dialog and preview/apply/error patterns. Render global Skills in the shell's empty-project branch as well. Incorporate compatibility results in the existing confirmed agent-change flow. |
| `src/AgentChat.tsx`, `server/chat.ts`, `server/feature-workspace.ts` | Reuse draft preparation, submission and effective settings. A generic skill can be invoked without a framework action or feature-stage transition. Keep native skill identity aligned with the final edited text. |
| `shared/workspace.ts`, `src/WorkflowEditor.tsx`, `server/workflow-templates.ts`, `server/workflows.ts` | The stage validator rejects unknown fields. Extend types, validation, serialization and guided evaluation together. Treat absent skill references as an empty list in existing templates and published versions. |

## Native compatibility

Documentation reviewed December 12, 2026. These are vendor-documented behaviors. Transport verification against installed CLI versions is an implementation task, particularly for resumed and restricted sessions.

| Agent | Discovery and installation | Invocation and limits |
| --- | --- | --- |
| Codex | Target `.agents/skills` in the repository or `~/.agents/skills` for a user install. Discovery follows the working directory toward the repository root and can include admin and bundled locations. Duplicate names may coexist. | Present a `$name` mention and bind its selected path using an app-server skill input. Use `skills/list` with refresh and change notifications where available. A path-specific native enable setting can require a restart. [Skills](https://developers.openai.com/codex/skills/) · [App Server](https://developers.openai.com/codex/app-server/) |
| Claude Code | Target `.claude/skills` and `~/.claude/skills`. Enterprise outranks personal, which outranks project for conflicting directory names. Account for plugin namespaces, legacy commands and enabled setting sources. | Use the effective slash command. User visibility, model invocation and native access are separate controls. The CLI documents stacking and live updates, with location-specific restart conditions. Verify both features in the existing `-p` stream-JSON driver and its restricted mode. [Claude Code skills](https://code.claude.com/docs/en/skills) |
| Devin CLI | Prefer `.devin/skills` and the Devin user config's `skills` directory (XDG on Linux/macOS and `%APPDATA%\devin\skills` on Windows). Discover shared, legacy and imported roots according to the installed configuration. | The directory name supplies `/name`. Native triggers distinguish human and model invocation. A package can set its own model, agent profile or tool grants. Verify duplicate resolution, multi-selection, refresh and effective availability over this application's ACP session before enabling dependent controls. [Skills overview](https://docs.devin.ai/cli/extensibility/skills/overview) · [Creating skills](https://docs.devin.ai/cli/extensibility/skills/creating-skills) |

Resolve effective availability for a particular operation. A package on disk can be shadowed, excluded by native configuration, callable only by the model, or unavailable in a restricted session. Show the reason and last observation. Report uncertainty when the transport cannot confirm a winner or a reload. If a skill's execution settings would conflict with the project's permissions, feature model or reasoning, show the field and prevent incompatible managed invocation. Preserve the original package. Native discovery outside Spec Manager remains visible, including the possibility that another agent reads a shared installation root.

## Package and assignment model

| Record | Identity and responsibility |
| --- | --- |
| Library package and revision | Stable package ID independent of display name. Immutable revision ID, source kind and locator, selected subdirectory and Git ref/commit when available, display version, category and per-file digest manifest. Store package bytes under the configured data directory, outside every native discovery root. |
| Assignment | Project ID, stable skill reference, requested/pinned revision and picker preference. Keep the user's intent when native files are missing or the project's agent changes. Project-only packages can originate in their repository without a public library entry. |
| Installation receipt | Agent, scope, canonical destination, installed revision, ownership and file digests from the approved write. Track observed external locations separately. Reconcile receipts with disk and native discovery before presenting health. |
| Workflow reference | Stable skill reference plus portable source/name identity, requirement level and invocation instructions, scoped to a workflow stage version. Resolve on import and feature assignment. Surface unresolved or ambiguous identities for user selection. |

The API should expose library inventory and revision operations, project-effective inventory, and preview/apply operations for native changes. Resolve destinations from a registered project or the selected agent's user root on the server. Bind approval to scope, owner, revision, affected paths and expected file state. For multiple projects, preview each destination and persist each result independently so retrying a failed target cannot duplicate a successful install.

Stage files outside native discovery roots, validate and snapshot them, then apply the approved package under a destination lock. Coordinate filesystem replacement and SQLite receipts with a recoverable operation record. On failure or restart, reconcile the actual tree, recover a previous copy when safe and surface unresolved conflicts. Updates compare the last installed manifest, current disk and candidate revision. Offer retaining or saving local edits and an explicit reviewed replacement. Handle added and removed files as well as changed bytes. A library revision change alone causes zero native writes.

Keep filesystem storage, discovery and materialization behind interfaces that accept package revisions and project context. The first implementation uses local disk and SQLite. A future worker can consume a revision and manifest through the same boundary.
