# Spec Manager feature catalog

This catalog covers the 2026-12-28 application baseline and subsequent features. Each numbered directory starts with a Spec Kit specification. Plans and task checklists are linked when available. The identifiers also serve as suggested branch names.

## Features

| ID | Specification | Implementation | Checklist | Done | Milestones |
| --- | --- | --- | --- | ---: | --- |
| 001 | [Local server and workspace storage](001-local-runtime/spec.md) | [Plan](001-local-runtime/plan.md) | [Tasks](001-local-runtime/tasks.md) | 6/8 | 1, 8 |
| 002 | [Workspace navigation and preferences](002-workspace-layout/spec.md) | [Plan](002-workspace-layout/plan.md) | [Tasks](002-workspace-layout/tasks.md) | 6/6 | 1, 9, 13, 15 |
| 003 | [Project registration and setup recovery](003-project-registration/spec.md) | [Plan](003-project-registration/plan.md) | [Tasks](003-project-registration/tasks.md) | 6/7 | 2, 13 |
| 004 | [System health and CLI installation](004-system-health/spec.md) | [Plan](004-system-health/plan.md) | [Tasks](004-system-health/tasks.md) | 6/7 | 2, 13 |
| 005 | [Framework discovery and project setup](005-framework-integration/spec.md) | [Plan](005-framework-integration/plan.md) | [Tasks](005-framework-integration/tasks.md) | 6/6 | 2, 4, 13 |
| 006 | [Feature creation, discovery and details](006-feature-management/spec.md) | [Plan](006-feature-management/plan.md) | [Tasks](006-feature-management/tasks.md) | 6/6 | 4, 10, 13 |
| 007 | [Project identity and agent settings](007-agent-settings/spec.md) | [Plan](007-agent-settings/plan.md) | [Tasks](007-agent-settings/tasks.md) | 6/6 | 3, 13 |
| 008 | [Project and feature conversations](008-conversations/spec.md) | [Plan](008-conversations/plan.md) | [Tasks](008-conversations/tasks.md) | 6/7 | 3, 10 |
| 009 | [Native agent execution and permissions](009-agent-execution/spec.md) | [Plan](009-agent-execution/plan.md) | [Tasks](009-agent-execution/tasks.md) | 8/9 | 3, 8, 10 |
| 010 | [Markdown messages and image attachments](010-chat-content/spec.md) | [Plan](010-chat-content/plan.md) | [Tasks](010-chat-content/tasks.md) | 7/7 | 10, 16 |
| 011 | [Native document reading and editing](011-document-workspace/spec.md) | [Plan](011-document-workspace/plan.md) | [Tasks](011-document-workspace/tasks.md) | 7/11 | 1, 4, 12 |
| 012 | [Open repository links on the desktop](012-repository-links/spec.md) | [Plan](012-repository-links/plan.md) | [Tasks](012-repository-links/tasks.md) | 6/6 | 17 |
| 013 | [Anchored feedback and revision approval](013-document-review/spec.md) | [Plan](013-document-review/plan.md) | [Tasks](013-document-review/tasks.md) | 8/14 | 7, 12, 15 |
| 014 | [Guided stages and implementation recovery](014-guided-workflows/spec.md) | [Plan](014-guided-workflows/plan.md) | [Tasks](014-guided-workflows/tasks.md) | 7/7 | 5, 11 |
| 015 | [Custom workflow builder and versions](015-workflow-builder/spec.md) | [Plan](015-workflow-builder/plan.md) | [Tasks](015-workflow-builder/tasks.md) | 6/6 | 6, 11 |
| 016 | [Git status, diffs and commits](016-git-changes/spec.md) | [Plan](016-git-changes/plan.md) | [Tasks](016-git-changes/tasks.md) | 6/6 | 2, 14 |
| 017 | [Git branches, merges and remotes](017-git-branches/spec.md) | [Plan](017-git-branches/plan.md) | [Tasks](017-git-branches/tasks.md) | 6/7 | 2, 14 |
| 018 | [Skills Library and package editor](018-skills-library/spec.md) | [Plan](018-skills-library/plan.md) | [Tasks](018-skills-library/tasks.md) | 8/8 | 18 |
| 019 | [Skill assignment, inventory and installation](019-skill-installations/spec.md) | [Plan](019-skill-installations/plan.md) | [Tasks](019-skill-installations/tasks.md) | 8/8 | 18 |
| 020 | [Native skills in chat and workflow stages](020-skill-invocation/spec.md) | [Plan](020-skill-invocation/plan.md) | [Tasks](020-skill-invocation/tasks.md) | 8/10 | 18 |
| 021 | [Group features by component](021-feature-components/spec.md) | [Plan](021-feature-components/plan.md) | [Tasks](021-feature-components/tasks.md) | 5/5 | — |
| 022 | [Application security scanning](022-security-scanning/spec.md) | [Plan](022-security-scanning/plan.md) | [Tasks](022-security-scanning/tasks.md) | 6/8 | — |
| 023 | [Repository files](023-repository-files/spec.md) | [Plan](023-repository-files/plan.md) | [Tasks](023-repository-files/tasks.md) | 8/8 | — |

## Reading the baseline

- The [constitution](../.specify/memory/constitution.md) summarizes the project principles. Spec Manager uses it to discover these feature directories. Native commands still depend on the selected agent integration.
- Each specification groups scenarios by priority. US, FR, SC and task numbers are local to one feature. Plans link to the implementation and regression suites.
- Checked tasks describe code or coverage present in the working tree. They do not certify a fresh test run or live platform support. Unchecked tasks retain open implementation and verification work.
- The specification, plan and task files are readable without running a workflow. The built-in standard Kit workflow also checks for `research.md`, `data-model.md` and `quickstart.md` as planning outputs. These supporting files are outside this catalog. The planning stage can show **Check framework setup** when the native agent integration is absent.

## Open work

[Application security scanning](022-security-scanning/tasks.md) tracks automated checks and remediation of High and Critical findings before release.

The [document workspace](011-document-workspace/tasks.md) retains the pending tab design and per-file review badges. [Document review](013-document-review/tasks.md) tracks direct passage resolution and the reject-and-revise flow. Other open tasks concern live integration and release verification. See [release checks](../README.md#release-verification) for opt-in tests and account usage.

## Original milestones

The original notes remain the record of design decisions and historical test results. Features combine related backend and interface milestones.

| Original milestone | Feature IDs |
| --- | --- |
| [01 application foundation](../tasks/01-application-foundation.md) | [001](001-local-runtime/spec.md), [002](002-workspace-layout/spec.md), [011](011-document-workspace/spec.md) |
| [02 environment and onboarding](../tasks/02-environment-and-onboarding.md) | [003](003-project-registration/spec.md), [004](004-system-health/spec.md), [005](005-framework-integration/spec.md), [016](016-git-changes/spec.md), [017](017-git-branches/spec.md) |
| [03 coding agent integration](../tasks/03-coding-agent-integration.md) | [007](007-agent-settings/spec.md), [008](008-conversations/spec.md), [009](009-agent-execution/spec.md) |
| [04 framework integration](../tasks/04-framework-integration.md) | [005](005-framework-integration/spec.md), [006](006-feature-management/spec.md), [011](011-document-workspace/spec.md) |
| [05 guided workflows](../tasks/05-guided-workflows.md) | [014](014-guided-workflows/spec.md) |
| [06 custom workflows](../tasks/06-custom-workflows.md) | [015](015-workflow-builder/spec.md) |
| [07 formal document review](../tasks/07-formal-document-review.md) | [013](013-document-review/spec.md) |
| [08 reliability and integration testing](../tasks/08-reliability-and-integration-testing.md) | [001](001-local-runtime/spec.md), [009](009-agent-execution/spec.md) |
| [09 chat first workspace](../tasks/09-chat-first-workspace.md) | [002](002-workspace-layout/spec.md) |
| [10 feature navigation and chat](../tasks/10-feature-navigation-and-chat.md) | [006](006-feature-management/spec.md), [008](008-conversations/spec.md), [009](009-agent-execution/spec.md), [010](010-chat-content/spec.md) |
| [11 workflow rail and builder](../tasks/11-workflow-rail-and-builder.md) | [014](014-guided-workflows/spec.md), [015](015-workflow-builder/spec.md) |
| [12 document workspace and review](../tasks/12-document-workspace-and-review.md) | [011](011-document-workspace/spec.md), [013](013-document-review/spec.md) |
| [13 project setup and settings](../tasks/13-project-setup-and-settings.md) | [002](002-workspace-layout/spec.md), [003](003-project-registration/spec.md), [004](004-system-health/spec.md), [005](005-framework-integration/spec.md), [006](006-feature-management/spec.md), [007](007-agent-settings/spec.md) |
| [14 git workspace](../tasks/14-git-workspace.md) | [016](016-git-changes/spec.md), [017](017-git-branches/spec.md) |
| [15 visual and journey verification](../tasks/15-visual-and-journey-verification.md) | [002](002-workspace-layout/spec.md), [013](013-document-review/spec.md) |
| [16 chat markdown and theme colors](../tasks/16-chat-markdown-and-theme-colors.md) | [010](010-chat-content/spec.md) |
| [17 open repository file links](../tasks/17-open-repository-file-links.md) | [012](012-repository-links/spec.md) |
| [18 skills management](../tasks/18-skills-management.md) | [018](018-skills-library/spec.md), [019](019-skill-installations/spec.md), [020](020-skill-invocation/spec.md) |
