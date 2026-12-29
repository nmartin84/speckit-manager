# Milestone 3 — Coding agent integration

A user can run the project’s selected local agent from chat, manage conversations and resume work after restart.

Use [project settings and environment discovery](02-environment-and-onboarding.md). Read [SKILL.md](../SKILL.md) §§4–5, 11, 15–16 and 20–22.

## Implementation

- [x] Review the official interfaces and record local CLI versions and prompt results for all three agents. Codex and Devin returned replies. Claude returned an authentication error.
- [x] Discover selectable models and reasoning controls from the installed agents. Codex and Claude report per-model effort levels. Devin exposes reasoning variants in its model catalog.
- [ ] Verify an authenticated Claude conversation and native session resumption. The installed CLI currently reports that sign-in is required.
- [x] Run Codex App Server in the registered project directory with native sign-in, streamed events, explicit thread resumption and a read-only sandbox by default.
- [x] Implement the Claude Code and Devin CLI adapters. Expose agent capabilities and normalize streaming text, tool and file events, usage, questions, approvals, cancellation and errors where supported. Verify credential handling across adapters.
- [x] Supply [live agent activity for task 10.6](10-feature-navigation-and-chat.md) from all three adapters. Match action updates by native call ID within the originating turn. Keep current plan steps live only and exclude raw commands, tool arguments and output from saved activity.
- [x] Connect chat to live Codex turns. Display the project agent, native-default settings and turn status. Support turn-specific cancellation and one active run per project.
- [x] Let agent turns run without an elapsed-time cutoff, including while waiting for a permission decision or an answer. Use the [chat composer](10-feature-navigation-and-chat.md) to indicate long-running turns.
- [x] Display selected and agent-reported model and reasoning values. Label unreported values as native defaults. Route answers and approvals to the originating run and enforce workspace write protection for writable runs.
- [x] Create, name and switch between project and feature chats. Persist agent identity, prompts, replies, turn outcomes and the Codex thread ID. Pass the selected feature’s document paths and resume by thread ID.
- [x] Create one default chat per feature and agent when a new native feature is discovered. Support rename, archive and stage association, and persist each turn’s effective settings.
- [x] Use the registered project’s agent for project and feature chats.
- [x] Allow supported model and reasoning overrides per feature. Change agent only in project settings with confirmation, active-run checks and compatibility revalidation. Identify required setup changes and establish sessions for the new agent.

## Acceptance checks

- [x] Verify that a real Codex conversation recalls the first turn after reopening SQLite and resuming the same native thread.
- [x] Verify project and feature chat selection in the browser. Test chat ownership, the per-project execution lock and cancellation of a specific turn.
- [x] Advance the clock past 15 minutes with a native question pending, answer it and verify the same turn completes.
- [x] Exercise Devin through the app and verify a native permission request, cancellation of that request and Ask-mode write restrictions. Verify Claude’s sign-in error through the app and its stream, question and approval handling with protocol fixtures.
- [ ] Exercise Claude’s tool permissions and questions in an authenticated live conversation.
- [x] Reopen two feature chats after a server restart and verify distinct histories. Verify Codex and Devin native resumption and isolation of feature model overrides.
- [x] Attempt an agent switch during execution. After handling the active run, confirm a switch and verify historical chats and specifications remain accessible and the new agent gets its own session.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 3, 8, 10, 20–21.

## Verification on December 10, 2026

| Local CLI | Interface and verification |
| --- | --- |
| Codex 0.174.0 | App Server streams messages and accepts turn-scoped decisions. Live tests verified model and effort selection and native thread resumption. Workspace writes are opt-in. [Codex App Server](https://developers.openai.com/codex/app-server/) |
| Claude Code 2.1.263 | Stream JSON exposes the native model catalog, token usage, tool events and host permission requests. The live prompt returned a sign-in error. Protocol fixtures exercised text deltas, one-time approvals, user answers and request withdrawal. [Claude CLI reference](https://code.claude.com/docs/en/cli-reference) |
| Devin CLI 3000.11.1 | Local ACP sessions default to Ask mode in the app. Enabling workspace edits selects Code mode. Live tests verified session resumption, declining a command and switching a resumed session back to Ask mode. [Devin permissions](https://docs.devin.ai/cli/reference/permissions) |

The live API test covers switching agents in the browser, refusing a switch and a document save during an active run, resetting incompatible settings, and preserving historical conversations and specification files.

The standard test suite runs without paid prompts. Set `SPEC_MANAGER_TEST_CODEX=1`, `SPEC_MANAGER_TEST_CLAUDE=1` or `SPEC_MANAGER_TEST_DEVIN=1` to exercise the corresponding native resumption test. Set `SPEC_MANAGER_TEST_M3=1` for the live API and browser scenario, and `SPEC_MANAGER_TEST_PERMISSIONS=1` for the native Devin permission check.
