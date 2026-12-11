# Milestone 4 — Framework integration

Users can discover or create a native feature and inspect its artifacts and available actions for each supported framework.

Use the [setup results](02-environment-and-onboarding.md) and [agent capability interface](03-coding-agent-integration.md). Read [SKILL.md](../SKILL.md) §§6, 8, 11, 13 and 15–17.

## Implementation

- [x] Discover framework files independently of the coding agent adapter. Read the installed Spec Kit version and list action definitions and invocation names for the selected Codex, Claude Code or Devin CLI integration.
- [x] Share detection, lifecycle operations and setup verification with onboarding. Complete version-, preset- and agent-aware action resolution. Expose native stages, dependencies, artifact rules and validation.
- [x] Discover installed standard Spec Kit actions, including converge where present. List the constitution and Markdown templates, group feature documents and honor the configured feature directory.
- [x] Distinguish project and feature stages in the standard workflow.
- [x] Detect Lean from its enabled preset registry entry and list the installed action files and feature artifacts in a real Lean project.
- [x] Resolve effective Lean templates and encode its reduced workflow requirements.
- [x] Discover SpecDD bootstrap documents and source-adjacent `.sdd` files. Group multiple specifications in the same directory and open their native source.
- [x] Apply SpecDD bootstrap instructions and ownership boundaries to native create/refine, review, implement, verify and update actions. Allow a feature to reference specifications across source areas.
- [x] Select a discovered feature to filter its documents and conversations.
- [x] Create features through controls and chat using native tooling. Persist their identity, description, artifact references, workflow/version, progress, review state, outstanding requirements, conversations, overrides and branch associations. Reconcile branch or file changes after execution.
- [x] Open supporting documents and toggle Markdown tasks from the preview. Save checkbox edits to the native file with a revision check.
- [x] Populate framework-aware chat autocomplete and structured views for stories, requirements and acceptance criteria.

## Acceptance checks

- [x] Compare discovery against standard and Lean projects initialized with Specify and the official SpecDD example. Confirm the installed Spec Kit skills, features created by the native script and source-adjacent SpecDD artifacts.
- [x] Verify Lean omits standard-only workflow requirements and exercise opening a source-adjacent specification in the real SpecDD project through the UI.
- [x] Toggle a Markdown checklist item in the browser and verify the on-disk edit preserves line endings and leaves checkbox examples in code blocks untouched.
- [x] Create features through the UI and chat, inspect the resulting files and default conversation, then rediscover them after restart without duplication.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 6–7, 11, 14.

## Native project checks, December 10, 2026

The workspace discovers native features, project documents and installed Codex or Claude Spec Kit action files. Select a feature to filter its documents and conversations. The framework disclosure opens the local source for an action. Markdown preview checkboxes save through the existing revision-checked document API.

| Project checked | Discovery result |
| --- | --- |
| Standard, Specify 1.4.8 with Codex | Nine installed skills, including converge. The native feature script created a feature under `specs/` and the workspace discovered its `spec.md`. |
| Lean 1.0.0, Specify 1.4.8 with Claude | The enabled preset registry identified Lean. Five core commands were overridden and nine installed skills were visible. Discovery preserves the actual installed set. [Spec Kit presets](https://github.github.com/spec-kit/presets/overview.html) |
| Official SpecDD example | Ten native specifications in six directory groups, including the root spec and source-adjacent specs. The workspace lists bootstrap documents and opens specifications in their native format. [SpecDD example](https://github.com/specdd/example) |

## Completion checks, December 10, 2026

- Registration and the project workspace share framework detection, native setup previews and verification. A live browser run initialized Lean for Devin and verified the installed skill. Standard planning exposes its supporting documents. The Lean plan produces only `plan.md`.
- The browser created `specs/saved-filters/spec.md` through the Lean feature form. In a disposable copy of the official SpecDD example, it opened `src/services/storage.sdd`, displayed the ownership section, completed an action prefix and created `src/services/label.sdd` from a natural-language project chat. After a server restart, both native files resolved to the same feature keys and General conversation IDs. [Browser acceptance](../tests/foundation.test.mjs)
- The browser run also detected an external Git branch switch, linked the new SpecDD contract to `src/models/todo.sdd`, and recovered the link and branch association after restart. The official SpecDD CLI initialized and updated a separate project and resolved its inherited ownership constraints.
- Integration tests cover project and feature action scopes, missing prerequisites, cross-directory ownership, native task counts, blocked requirements, review state, stage and branch metadata, and relinking a moved contract. Review and verify actions use the agent's read-only mode. Writable actions supply the applicable bootstrap and contract boundaries to the native agent. [Framework integration tests](../tests/integrations.test.mjs)
