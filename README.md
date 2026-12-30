# Spec Manager

Work on a feature with your coding agent and review the specification beside the conversation that produced it. Spec Manager runs locally and keeps specifications, plans, and tasks in your repository as Markdown or SpecDD files.

[Quick start](#quick-start) · [Document review](#review-the-exact-passage) · [Workflow builder](#build-your-review-process-into-the-workflow) · [Git](#inspect-the-change-before-you-commit)

[![The Quiet hours feature in Spec Manager, with a Codex conversation on the left, an open review question on the right, and workflow stages above both panes](docs/screenshots/feature-workspace.png)](docs/screenshots/feature-workspace.png)

The screenshots follow **Quiet hours**, a feature in the fictional Daybreak reading app. The sample conversation proposes holding overnight digests. The reviewer can open the changed file directly from the reply and ask what should happen when three digests are waiting in the morning.

## Quick start

With **Node.js 24.13 or later** installed, start the app from the project directory.

```sh
npm ci
npm start
```

Open the local URL printed by the server. In **Register project**, open an existing directory, create a project, or clone a repository. Select your coding agent and framework, then choose **Detect existing setup** to reuse what the project already has. Select a feature in the sidebar to open its conversations and documents.

| Bring your tools | Available choices |
| --- | --- |
| Coding agent | Codex, Claude Code, or Devin CLI running on your machine |
| Specification framework | GitHub Spec Kit, Spec Kit Lean, or SpecDD |
| Agent permissions | Read-only by default. Enable **Allow workspace edits** in **Settings** for agent changes. |

### Group features by component

Select a feature and click **Add component** beside its title. If it already has components, click their names in the same spot. Search for a component and check or uncheck it, or type a new name and choose **Create**. Each change saves immediately. Press **Esc** or click outside the picker to close it.

The **Features** sidebar groups features by component automatically. A feature assigned to **UI** and **Skills** appears in both groups. Both entries open the same workspace. **Others** comes last and contains features without a component.

Select a group heading to collapse or expand it. Once a project has a component, use the filter to focus on one group or choose **All components** to restore the grouped list. Filtering leaves the open conversation and document in place.

Assignments are local to the project in your Spec Manager profile. To edit several at once, open **Feature details** and enter comma-separated names such as `UI, Skills` in **Components**. Clear the field to remove all assignments. Choose **Save feature details** to apply these edits.

### Open Spec Manager from another computer

Run `npm start -- --host` on the computer with your repository and coding agent. On the other computer, open the printed HTTP URL containing the host’s LAN IP. The default port is 4317. To listen on one interface, pass its address, for example `npm start -- --host 192.168.1.50`. A plain `npm start` listens on localhost.

LAN mode shares the same workspace and agent permissions with anyone who can reach the port. Use a trusted network. If Windows Firewall prompts for access, allow the app on your private network.

**Settings → System health** shows executable paths, versions, and available sign-in information. Framework setup previews the commands and affected files before you approve an installation or update.

## Review the exact passage

Highlight a sentence and leave a question, change request, or inconsistency. **Submit feedback to agent** opens a preview with each comment, its source line, and the original excerpt. Send the comments together, compare the revised document, then resolve the threads and approve that revision.

<img src="docs/screenshots/review-feedback.png" width="454" alt="Feedback preview for Quiet hours showing a delivery question on line 7 and a time zone change request on line 11.">

## Build your review process into the workflow

In the example below, the **Approve delivery rules** stage requires a draft specification and a human decision before planning. Build a template from framework commands, reusable prompts, manual reviews, and file checks. Publish a version or export it as JSON for another project. Each feature keeps its assigned version until you preview and apply a change.

[![Workflow builder showing a three-stage template with Approve delivery rules selected, its review instructions, and Draft the specification checked as a prerequisite](docs/screenshots/workflow-builder.png)](docs/screenshots/workflow-builder.png)

In the workspace, select a stage to see its prerequisites and prepare the next request in chat. You can edit the request before sending it. Each feature keeps its own conversations, so you can switch to a different feature and return to the same discussion.

To remove a custom workflow, open **Workflows**, select one of its versions, and choose **Delete workflow**. If a feature or the project default uses any version, the dialog lists the assignments to change first. **Confirm deletion** permanently removes all versions and their saved stage progress from this project. Chat history and repository files stay intact. Built-in workflows cannot be deleted.

## Inspect the change before you commit

Open **Changes** beside the conversation for a diff limited to the feature’s files. Switch to **Git** for the whole working tree. Here, the staged diff shows the exact delivery rule that will go into the next commit. The same view supports branches, merges, fetch, pull, and push using your host Git credentials.

[![Git workspace showing the staged quiet-hours spec, a draft commit message, and the diff replacing the original overnight mute rule](docs/screenshots/staged-diff.png)](docs/screenshots/staged-diff.png)

<details>
<summary>More workspace controls</summary>

- **Agent activity** shows recent actions while a turn runs. Select **Show all** to review the history. When Codex or Devin shares a plan, the current step appears during the turn. The feed omits token counts, raw commands and tool output.
- **Feature documents** lets you preview and edit source, inspect structured stories and acceptance criteria, and check off Markdown tasks directly in the file.
- **Repository files** opens local file links from chat and document previews in the web app. Browse or filter the working tree, preview images, and edit text directly. Use **Save changes** or Ctrl/Cmd+S to write a draft to disk.
- **Workflows**, **Skills**, **Git**, **Framework & dependencies** and **Settings** open from the bottom of the sidebar. On a phone, tap **Menu** to reach them. Close a dialog with **×** or Escape to return to where you left off.
- **Settings** lets you choose the project agent, model, reasoning effort and workspace edit permission. **Feature settings** can override the model and reasoning effort for one feature. Native permission requests appear in the conversation that raised them.
- **Feature details** shows the stage, task counts, clarifications, and review state. You can associate a branch or link additional SpecDD contracts across directories.
- **Framework setup** can install Specify with uv or SpecDD with npm under the metadata directory. You can choose manual installation, resume setup after a restart, and preview repairs and updates.

</details>

## Configuration

| Setting | Default | Purpose |
| --- | --- | --- |
| `SPEC_MANAGER_DATA` | `~/.spec-manager/` in your home profile | Stores project and workspace metadata in `workspace.sqlite` |
| `SPEC_MANAGER_PORT` | `4317` | Sets the local server port |
| `SPEC_MANAGER_CONFIG` | `spec-manager.local.json` in the launch directory | Selects a JSON configuration file with `dataDir` and `port` |

The server creates the metadata directory on startup. On Windows the default is `%USERPROFILE%\.spec-manager\`. Environment variables take precedence over the JSON configuration. Relative overrides resolve from the directory where you start the server.

If you previously used a launch directory's `.spec-manager` folder, set `SPEC_MANAGER_DATA` to its absolute path to reopen your existing projects and chats. Stop the server before moving an existing metadata directory.

## Testing

```sh
npm run build
npx playwright install chromium
npm test
```

The acceptance suite uses temporary repositories and a separate SQLite database. Set `PLAYWRIGHT_EXECUTABLE_PATH` to use an existing Chromium binary. The desktop and mobile checks cover the journey from an agent reply to an approved revision. [Visual and interaction checks](tasks/15-visual-and-journey-verification.md)

### Release verification

Use Node 24.13.0 and npm 11 as in CI, with Git and access to the npm advisory service. From the repository root, run the following commands.

```sh
npm ci --include=dev --ignore-scripts --no-audit
node --test tests/security.test.mjs
npm run security
```

The command validates the root manifest and lockfile with a dry run, then requests current advisories for all locked packages, including transitive, development, optional and peer dependencies. npm sends package names and versions to the configured registry. ESLint scans JavaScript and TypeScript (including JSX and TSX) under `src/`, `server/` and `shared/` locally. Both checks run even if one fails. They do not start the app, inspect registered projects or apply fixes.

The console summarizes the run. The local report at `specs/022-security-scanning/security-report.json` is replaced on each run and ignored by Git. It includes the commit, dirty flag, UTC timestamps, tool versions, coverage and individual findings. Counts include each affected package/version at npm's highest severity and each source diagnostic. A package can list several advisory IDs. The report omits source, raw tool output and profile paths.

| Exit | Decision | Next action |
| --- | --- | --- |
| 0 | Passed | Review lower-severity items. Only a clean scan of the required commit is release evidence. |
| 1 | Blocked | Fix every High and Critical finding, including existing and transitive issues. |
| 2 | Incomplete | Check the failed step, Git state, npm connectivity, lockfile, tool versions and source coverage. Restore missing inputs and rerun. Partial findings still need attention. |

The [rule mapping and remediation advice](scripts/security-policy.mjs) classify dynamic evaluation as Critical. Shell execution, dynamic module loading, unsafe HTML sinks, disabled escaping, CSRF ordering and hidden source controls are High. Buffer, regular expression, timing and randomness checks are Moderate. Dynamic filenames and object keys are Low review prompts. All recommended `eslint-plugin-security` rules are enabled alongside core and DOM rules. Inline disable comments cannot suppress findings. Unknown or suppressed results block approval.

Review the advisory and dependency chain with `npm explain <package>`. Upgrade the affected dependency or its parent and commit the reviewed lockfile change. If no patch exists, remove or replace the dependency or hold the release. Fix code at the reported location and add a regression test. Run `npm run build`, `npm test` and the full `npm run security` again. Never substitute a previous report or waive a failed check.

#### GitHub enforcement

1. Enable [Security](.github/workflows/security.yml) and Issues. In the `main` ruleset, require pull requests, current branches or a merge queue, and **Security gate** from GitHub Actions without bypass. Protect changes to the workflow, scanner, tests and dependency files with maintainer review. Keep the push branch filter aligned with the default branch. The gate fails if the scan is skipped, fails or lacks its report.
2. Subscribe maintainers to Issues and failed Actions runs. Daily scans run at 06:23 UTC on the default branch. A failure opens an issue linking the run and available report. Download the `security-<sha>-<attempt>` artifact from the run. Treat missing evidence as incomplete.
3. Restrict creation of `v*` tags to reviewed commits, prohibit tag updates and deletion, and restrict the `release` environment to those tags with required reviewers. Reserve publication for the workflow and restrict other release credentials. Tag pushes only scan. Dispatch the workflow on the tag with `publish` off for a dry run. To publish a GitHub release, dispatch on that tag with `publish` on. A new scan must pass in the same attempt, and the publish job rechecks the tag commit. Rerun **all jobs** after any failure. A local equivalent is `npm run security -- --require-commit <full-commit-sha>`.
4. Verify enforcement on a disposable PR with the security fixtures, a blocking test change, a broken scanner and a clean revision. Confirm the first two failures prevent merging, verify the passing artifact SHA and repeat on a disposable release tag without publishing. Confirm a scheduled failure reaches maintainers and links its report. Repository rules, notifications and release permissions require GitHub configuration outside this checkout.

<details>
<summary>Run opt-in native integration checks</summary>

| Setting | What it exercises |
| --- | --- |
| `SPEC_MANAGER_TEST_ONBOARDING_SETUP=1` | Installed Specify, the Devin model catalog, and resumed Lean setup |
| `SPEC_MANAGER_TEST_INSTALL=1` | Isolated npm and uv installs, repairs, and updates |
| `SPEC_MANAGER_M4_EXAMPLE` and `SPEC_MANAGER_M4_SPEC_DD_CLI` | Live framework setup and agent turns using a local SpecDD example checkout, an installed SpecDD executable, Specify, and a signed-in Devin CLI |
| `SPEC_MANAGER_TEST_OLD_NODE` | SpecDD compatibility reporting with an isolated Node executable older than 22 |

For the full matrix, build the app, put Specify, SpecDD, and the agent CLIs on your path, set `SPEC_MANAGER_RELEASE_MATRIX=1`, and run `node --test tests/release-matrix.test.mjs`. Live runs use signed-in accounts and can incur usage charges. For attended permission prompts, also set `SPEC_MANAGER_RELEASE_INTERACTIVE=1` and run `node tests/release-matrix.test.mjs` in a terminal. [Platform results and outstanding checks](tasks/08-reliability-and-integration-testing.md)

</details>

The document workspace draws inspiration from [Specview](https://github.com/artemsky/speckit-specview).
