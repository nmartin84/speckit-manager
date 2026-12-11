# Milestone 8 — Reliability and integration testing

A release check shows which local combinations work, what each was tested with and which acceptance criteria passed.

Verify the completed [foundation](01-application-foundation.md) through [document review](07-formal-document-review.md). Use [SKILL.md](../SKILL.md) §§4–8, 16–18 and 20–25 as the acceptance specification.

## Implementation

- [ ] Exercise the local launch and core journey on Windows and Linux. Record OS, executable paths and versions, agent, framework/preset and results. Include project paths containing spaces.
- [x] Build the nine-pair matrix from Codex, Claude Code and Devin CLI crossed with standard Spec Kit, Lean and SpecDD. For each supported pair, verify real setup, discovery, a user-submitted native action, streamed output and resulting repository changes. Identify native incompatibilities, capability gaps and environmental blockers separately.
- [ ] Exercise all 21 acceptance criteria in §24 through normal UI entry points. Include the sequence from onboarding through feature creation, guided execution, feedback, approval and restart. Capture evidence and unresolved failures against each criterion.
- [x] Exercise missing tools, authentication failures, incompatible versions, declined approvals, interrupted setup, cancellation and restart during execution. Verify recoverable state, useful error details, secret-safe logs and safe retry behavior.
- [x] Exercise external file edits, unsaved drafts, concurrent writers, branch switches, merge conflicts and upstream changes after approval. Verify recovery preserves repository content, comment anchors, history and correct workflow state.
- [ ] Verify localhost binding, project and installation path restrictions, symlink handling, process argument boundaries and native permission handling. Check unsupported controls against real adapter capabilities.

## Acceptance checks

- [x] Record a result for every platform run, agent/framework pair and §24 criterion. Cite observed behavior or a specific reason a run was unsupported or blocked. Count only an exercised real integration as passed.
- [x] Repeat failed cases after fixes. Restart with an existing workspace, resume a conversation, and confirm files, review state and execution history agree with the repository and persisted metadata.

Product acceptance criteria covered in [SKILL.md](../SKILL.md) §24: 1–21 (end-to-end verification).

## Release check · December 10, 2026

The milestone 8 production build passed. Its standard suite recorded 25 passes, zero failures and 16 opt-in skips. Separate live runs verified six of nine Windows agent/framework pairs. The original run passed nineteen of the 21 product criteria. The milestone 14 retest below updates criterion 19. [Rerun instructions](../README.md#release-verification)

**Windows passed the core journey.** Chromium created a Git-backed project with spaces in its path, approved native SpecDD initialization and submitted a bookmark-label feature to Devin. A reviewer prepared and submitted the suggested review stage, sent anchored feedback, inspected the resulting diff, resolved the comment and approved the new revision. After restarting the server against the same SQLite database, the browser recovered the approved file and conversation. A follow-up turn recalled the duplicate-label change. Initial and approved SHA-256 prefixes were `e63735bd43c4` and `cc805806e19b`. [Live browser matrix](../tests/release-matrix.test.mjs)

**Linux is blocked on this host.** Windows 11 Pro x64, build 22631, supplied the only runnable OS. `wsl --status` returned 50, and `wsl --exec uname -s` returned usage and exit 1. Docker was absent from PATH. The Linux platform result applies to all nine pairs. Linux dependency-rule tests ran on Windows and establish rules coverage only.

### Windows agent and framework results

Each passing row used a fresh repository, a native setup command approved in the UI, a discovered action submitted from **New feature**, in-flight text or tool events, a completed reply in the conversation and a new file verified on disk. Standard used workflow 1.0.2, Lean used preset 1.0.0, and SpecDD used bootstrap 1.6. Kit rows produced `specs/001-bookmark-labels/spec.md`; SpecDD rows produced `labels.sdd`. [Matrix assertions and per-run diagnostics](../tests/release-matrix.test.mjs)

| Local agent | Standard Spec Kit | Spec Kit Lean | SpecDD |
| --- | --- | --- | --- |
| Codex 0.174.0, gpt-6.2-astra, high | Pass · `$speckit-specify` · `cd46312537a1` | Pass · `$speckit-specify` · `0f651053ed16` | Pass · `/specdd.create` · `a547f3c41862` |
| Claude Code 2.1.263 | Blocked at sign-in after setup and `/speckit-specify` submission | Blocked at sign-in after setup and `/speckit-specify` submission | Blocked at sign-in after setup and `/specdd.create` submission |
| Devin CLI 3000.11.1, swe-2-flash-medium | Pass · `/speckit-specify` · `01f930e0a3d8` | Pass · `/speckit-specify` · `d52584870b3c` | Pass · `/specdd.create` · `e63735bd43c4` |

Claude returned its native sign-in error on both attempts for each framework. Its authenticated behavior remains unverified. The runs established no native agent/framework incompatibility. Selecting a model from Devin's real catalog left the separate effort control disabled. The Codex run exercised a separate reasoning-effort override. [Agent-switch browser test](../tests/foundation.test.mjs)

### Executables used

Paths below use the Windows environment variables for the tested account. The release runner also emits the resolved tool inventory.

| Tool | Version | Executable |
| --- | --- | --- |
| Node.js / npm | 24.13.0 / 11.6.2 | `%ProgramFiles%\nodejs\node.exe` / `npm.cmd` in the same directory |
| Git | 2.47.1 | `%ProgramFiles%\Git\cmd\git.exe` |
| Python / uv | 3.12.10 / 0.11.23 | `%WINDIR%\py.exe` / `%USERPROFILE%\.local\bin\uv.exe` |
| Windows PowerShell | 5.1.22621.4391 | `%WINDIR%\System32\WindowsPowerShell\v1.0\powershell.exe` |
| Codex | 0.174.0 | `%LOCALAPPDATA%\Programs\OpenAI\Codex\bin\codex.exe` |
| Claude Code | 2.1.263 | `%USERPROFILE%\.local\bin\claude.exe` |
| Devin CLI | 3000.11.1 | `%LOCALAPPDATA%\devin\cli\bin\devin.exe` |
| Specify | 1.4.8 | `%USERPROFILE%\.local\bin\specify.exe` |
| SpecDD CLI | 1.2.0 | `%TEMP%\spec-manager-m8-tools\node_modules\.bin\specdd.cmd` |
| Chromium headless shell | 156.0.8078.4 | `%LOCALAPPDATA%\ms-playwright\chromium_headless_shell-1248\chrome-headless-shell-win64\chrome-headless-shell.exe` |
| Incompatible Node probe | 20.19.5 | `%TEMP%\spec-manager-m8-tools\node_modules\node-win-x64\bin\node.exe` |

### Product acceptance on Windows

| §24 | Result | Observed behavior |
| --- | --- | --- |
| 1 · Project onboarding | Pass | Created and initialized a Git directory, registered an existing project, and cloned a local Git repository through the browser. Authenticated remote cloning remains unverified. |
| 2 · Dependencies | Pass | System health discovered the local tools, reported a missing override after restart, flagged Node 20 for SpecDD, and recovered when the override was cleared. |
| 3 · Agent selection | Pass | Registered projects with each of the three agents. Claude's execution blocker appears in the matrix. |
| 4 · Framework selection | Pass | Chose each framework during onboarding and verified the native configuration. |
| 5 · Missing components | Partial | Guided setup installed missing project files and the Lean preset. A missing CLI leads to a manual install or path override. The app has no guided CLI installer or installation-location controls. |
| 6 · Initialize or reuse | Pass | Initialized fresh projects and reopened or reused detected native configuration. |
| 7 · Features | Pass | Native agents created new feature files. Discovery associated them with feature keys and scoped conversations. |
| 8 · Feature settings | Pass | Selected a model and low reasoning effort through Codex feature settings. The completed turn reported those settings and the sibling feature kept its defaults. |
| 9 · Workflow selection | Pass | Published and selected a custom version through the editor, previewed a transition, and verified distinct feature pins. |
| 10 · Conversations | Pass | Created, renamed, archived and restored feature conversations through chat. Separate conversations retained distinct histories. |
| 11 · Native actions | Pass | The matrix exercised installed Spec Kit actions and SpecDD creation. The core journey also submitted a guided SpecDD review from chat. |
| 12 · Suggested next step | Pass | The feature offered Review specification. Selection populated the editable request. |
| 13 · Explicit execution | Pass | Checked the feature conversation was empty after preparing review, submitted it, and verified exactly one completed stage before submitting feedback. |
| 14 · Native documents | Pass | Saved exact edits to disk, toggled real task checkboxes, and reconciled a stale draft with an external file. |
| 15 · Formal review | Pass | Anchored a review on the native spec. Additional browser checks covered multiple comments, original context and ambiguous rewrites. |
| 16 · Send feedback | Pass | Submitted a requested requirement through the document panel to the real Devin feature chat. The two-comment bundling regression used a protocol fixture. |
| 17 · Review revisions | Pass | Compared the native agent's edit against the earlier snapshot and checked the changed requirement in the diff. |
| 18 · Approval | Pass | Approved the edited revision, reopened it after restart, and verified a later external edit invalidates approval in the workflow checks. |
| 19 · Git management | Pass on Windows with local remotes | Milestone 14 verified staged and working-tree diffs, commit contents, branch association and checkout, remote synchronization and conflict reporting. See the transport coverage below. |
| 20 · Restart and resume | Pass | Reopened the same approved spec, feature conversation and turn after server restart. A subsequent native Devin turn recalled the edit. Codex and Devin also passed independent native session resumption checks. |
| 21 · Project agent switch | Pass | The browser confirmed a Codex-to-Devin switch. The backend refused an active-run switch, preserved specification content and historical chats, and executed in the new agent's conversation. |

The browser and integration assertions for these rows are in the [foundation suite](../tests/foundation.test.mjs), [release matrix](../tests/release-matrix.test.mjs), [workflow checks](../tests/workflows.test.mjs) and [review recovery checks](../tests/review.test.mjs).

### Reliability and retests

- **Milestone 14 Git coverage.** Windows with Git 2.47.1.windows.1 and Node 24.13.0 passed the Git workspace and feature Changes browser journeys. Two disposable clones synchronized through a local bare remote. Declining a push preserved the remote ref, and confirming it updated the ref. Linux and credentialed HTTPS/SSH fetch, pull and push remain unverified. [Git workspace checks](../tests/onboarding-operations.test.mjs) · [Document and checkout checks](../tests/foundation.test.mjs)

- Two editors observed a real branch switch and merge conflict. The losing editor retained its unsaved draft, the Git index retained its unmerged entries, and the reviewed passage retained its original text. Two simultaneous saves from the same revision produced one successful write and one HTTP 409. [Repository recovery tests](../tests/reliability.test.mjs)
- A controllable CLI partially initialized a project, and a controllable agent streamed a reply before the server was killed. After restart, retry preserved the partial file, retained the interrupted turn and completed a new turn. The store records the native worker PID so retries can wait if the worker outlives the server. The failure test also checked the exit code and verified diagnostic markers stayed out of HTTP errors, logs and turn history. These are fault-injection tests. [Interruption tests](../tests/reliability.test.mjs)
- The server launched at 127.0.0.1. Checks covered repository read/write containment, linked directories, rejection of a linked setup destination and exact argument boundaries for a native process in a path containing spaces. CLI installation containment remains unverified because there is no app-managed CLI installer. [Foundation](../tests/foundation.test.mjs) · [Path checks](../tests/reliability.test.mjs)
- A live Devin command was declined and the target file remained absent. During an attended SpecDD run, the prompt initially lacked command details. The adapter now recovers earlier details for the matching tool-call ID. The retest displayed the SpecDD commands and working directory for individual decisions. [Adapter tests](../tests/integrations.test.mjs) · [ACP tool calls](https://agentclientprotocol.com/protocol/v1/tool-calls)
- The first release run exposed a race between turn completion and feature discovery, a brittle wording assertion, and a Windows cleanup lock. The matrix now reads the feature association after reconciliation and requests exact acceptance text for the diff. Temporary-project cleanup retries transient locks. The affected Windows runs passed on retest.
- The native example journey exposed input going to the previous conversation while **New chat** was still opening. The UI now pauses interaction with that conversation during creation. The retest created and reopened native Lean and SpecDD features using the official example at commit `ef01dc795721`. The two-comment regression also waits for the browser to acknowledge resolution before performing its external rewrite. [Browser tests](../tests/foundation.test.mjs)
