# Milestone 2 — Environment and onboarding

A user can bring a new, cloned or existing project to a verified setup, or reopen it later to finish.

Build on [workspace registration and storage](01-application-foundation.md). Read [SKILL.md](../SKILL.md) §§4–10, 19 and 22.

## Implementation

- [x] Detect Git, Python, uv, Node.js, npm, PowerShell where applicable, the three agent CLIs, Specify and SpecDD. Show executable paths, versions, minimums, compatibility and applicable authentication status. Allow path overrides and evaluate requirements for the selected OS, agent and framework.
- [x] Create a directory with optional Git initialization, clone via host Git or register an existing directory. Collect the project name, coding agent, supported model and reasoning defaults, and framework-native default workflow. Detect existing setup, offer reuse and reopen incomplete setup with readiness details.
- [x] Use the milestone 4 adapters to initialize Standard or Lean for the selected agent, detect the active Lean preset, discover native actions and artifacts, and initialize or update SpecDD with its installed CLI. See the [framework integration checks](04-framework-integration.md).
- [x] Preview native framework setup commands, the target project and its uncommitted paths. Require approval, verify the resulting framework configuration and refresh readiness.
- [x] Complete guided CLI installation, repair and update coverage, including verification of SpecDD agent bootstrap instructions. Provide user-level or isolated installation methods and manual alternatives.
- [x] Stream installation and setup output, show affected files, verify each operation in multi-step plans and exercise retry safeguards for customized files and presets.
- [x] Implement Git status, history, branch creation/switching, diffs, staging/unstaging, commits, fetch/pull/push, merges and conflict display. Confirm operations that risk work or modify remotes. Refresh after external Git operations and framework-driven branch changes.
- [x] Expose tool readiness under **Settings → System health**. Users can select an agent and framework, inspect required and optional tools, save executable path overrides and rerun discovery.
- [x] Use the configured Git executable for branch lookup. When Git is unavailable, explain in System health that local documents can still be opened and edited.
- [x] Expose installation preferences. Disable Git management controls when Git is unavailable and explain why.

## Acceptance checks

- [x] Run live discovery on Windows. The check detected 10 of 11 tools, reported SpecDD as missing and distinguished signed-in and signed-out agents.
- [x] Verify that tool requirements change with the OS, agent and framework, and that a missing executable override does not silently fall back to PATH. See the [environment tests](../tests/environment.test.mjs).
- [x] Save an executable override in the browser, restart the server and verify the override persists. Clear it and verify automatic discovery resumes. See the [browser tests](../tests/foundation.test.mjs).
- [ ] Run live discovery on Linux with SpecDD installed. No Linux runner was available. On this Windows host, `wsl --exec uname -s` returned usage and Docker was unavailable.
- [x] Exercise all three onboarding paths on Windows. The browser created a Git project with a catalog-selected Devin model, closed the Lean preview, restarted the server, resumed setup and verified the installed Devin skill. It also reused a customized SpecDD repository with a clean Git status and cloned it into a new directory. See the [onboarding browser test](../tests/foundation.test.mjs).
- [x] Clone a remote repository over HTTPS through onboarding. Host Git cloned `nmartin84/nestline-webapp` at commit `3fc8b425`.
- [ ] Clone the same repository over authenticated SSH. GitHub rejected public-key authentication after host key verification succeeded.
- [x] Decline an install preview, check the target locations, then approve setup in a disposable project. Windows verified SpecDD CLI 1.2.0, Specify CLI 1.5.0, the SpecDD bootstrap and agent instructions. Customized instruction and Lean preset edits invalidated stale approvals. [Setup acceptance tests](../tests/onboarding-operations.test.mjs)
- [x] Inspect, stage, unstage and commit from the browser. The Git view followed an external branch switch and listed a merge conflict. A declined push left the disposable bare remote empty. A confirmed push, fetch and pull synchronized the two working trees. [Git acceptance test](../tests/onboarding-operations.test.mjs)

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 1–6, 19.

Dependency rules follow the [Spec Kit installation guide](https://github.github.com/spec-kit/installation.html) and [SpecDD setup instructions](https://github.com/specdd/specdd#readme).
