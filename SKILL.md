# Spec Manager — Guided Spec-Driven Development Environment

## 1. Project objective

Build a modern web application called Spec Manager that simplifies managing and executing spec-driven software development workflows.

The application should provide a unified, chat-first development environment where users can manage projects, install and configure specification frameworks, interact with AI coding agents, manage features, review specifications and progress through guided development workflows.

The application should eliminate the need for users to memorize framework commands, manually manage specification files or understand the underlying framework's directory structure.

The application must orchestrate existing coding agents and specification frameworks rather than recreate their functionality.

## 2. Reference projects

Review the following projects and their official documentation:

- Interface and document review inspiration: https://github.com/artemsky/speckit-specview
- GitHub Spec Kit: https://github.com/github/spec-kit
- Spec Kit documentation: https://github.github.com/spec-kit/
- SpecDD: https://github.com/specdd/specdd

Use Specview as inspiration for document presentation, structured requirements, navigation, task tracking and inline review functionality.

Extend these concepts into a complete chat-driven development environment.

## 3. Core design principles

- Chat-first user experience.
- Guided development workflow progression.
- Repository-native specification management.
- Assisted framework installation and configuration.
- Minimal manual command entry.
- Project-level coding agent selection.
- Feature-level model and reasoning configuration.
- Feature-level workflow customization.
- Formal specification review and approval.
- Independent framework and coding agent integrations.
- Minimal administrative overhead.
- Clean, compact and information-dense interface.
- Local-first architecture with a future Kubernetes deployment path.

## 4. Supported coding agents

Support the following coding agents as first-class integrations:

- OpenAI Codex.
- Claude Code.
- Devin CLI.

All agents must execute locally against the associated project's working directory during the initial version.

Investigate official SDKs, application protocols and programmatic CLI interfaces for each agent.

Potential integration mechanisms include:

- Codex App Server or Codex SDK.
- Claude Agent SDK or Claude Code CLI.
- Devin local CLI.

Devin Cloud execution is outside the initial scope.

Prefer structured programmatic interfaces over parsing interactive terminal output.

Implement a common agent adapter interface supporting, where available:

- Executable discovery.
- Version detection.
- Installation and authentication status.
- Session creation and resumption.
- Natural-language prompting.
- Command and skill invocation.
- Streaming responses.
- Model selection.
- Reasoning effort configuration.
- Tool execution events.
- File modification events.
- Interactive questions.
- Approval requests.
- Cancellation.
- Usage reporting.
- Error handling.

Each adapter must expose its supported capabilities.

Do not assume that every agent supports the same models, reasoning levels, execution controls or event types.

Leverage existing agent authentication mechanisms. Do not unnecessarily store credentials or bypass native security and approval mechanisms.

## 5. Agent configuration hierarchy

Each project must have exactly one configured coding agent at any given time.

The coding agent can only be changed through project settings.

Users must not be able to assign different agents to individual features, tasks or workflow stages.

Each project should define:

- Coding agent.
- Default model.
- Default reasoning effort.
- Agent-specific execution settings.

Individual features may independently override:

- AI model.
- Reasoning effort.

Features must inherit the project's coding agent.

Only display models and reasoning configurations supported by the selected agent.

When changing the project-level coding agent:

- Check for active executions.
- Require explicit user confirmation.
- Revalidate framework compatibility.
- Revalidate project and feature model settings.
- Identify required integration configuration changes.
- Preserve existing specification files.
- Preserve historical conversations.
- Establish appropriate sessions for the newly selected agent.

Do not attempt to transfer native session identifiers between different coding agents.

## 6. Supported specification frameworks

The application must provide functional support for the following frameworks out of the box:

1. GitHub Spec Kit — standard GitHub workflow.
2. Spec Kit Lean — official lightweight Spec Kit preset.
3. SpecDD.

Do not treat Spec Kit Lean or SpecDD as placeholder integrations.

Implement an extensible framework adapter architecture that allows additional frameworks and flavors to be supported later.

Each framework adapter should define:

- Framework detection.
- Version detection.
- System dependencies.
- Installation methods.
- Project initialization procedures.
- Upgrade and repair procedures.
- Supported coding agents.
- Available commands, skills and actions.
- Native workflow definitions.
- Required and optional stages.
- Stage dependencies.
- Directory conventions.
- Supported document formats.
- Document discovery and parsing.
- Feature discovery and creation.
- Workflow state detection.
- Validation requirements.
- Suggested next actions.

Framework adapters must remain independent of coding agent adapters.

Resolve framework command invocation based on the installed framework version and the project's configured coding agent.

Do not hardcode one command syntax across all agents.

## 7. System environment and dependency management

Implement a system environment service that discovers installed development tools and their availability to the application backend.

Detect relevant tools, including:

- Git.
- Python.
- uv.
- Node.js.
- npm.
- PowerShell where applicable.
- Codex CLI.
- Claude Code CLI.
- Devin CLI.
- Specify CLI.
- SpecDD CLI.

Track information such as:

- Installed status.
- Detected version.
- Executable path.
- Minimum required version.
- Compatibility.
- Authentication status where applicable.
- Missing dependencies.

Allow users to configure executable paths when automatic discovery fails.

Provide a system health interface showing missing dependencies, incompatible versions and available corrective actions.

Dependency requirements must be determined by the selected framework, agent and operating system.

Do not require users to install tools unrelated to their chosen configuration.

## 8. Framework installation and setup manager

Framework installation and initialization must be integrated into the application.

Users should not be required to manually install or configure a supported specification framework before registering a project.

When a framework is selected, determine whether:

- Required system dependencies are installed.
- The framework CLI is installed.
- The installed version is compatible.
- The project has already been initialized.
- Required framework presets are installed.
- The selected coding agent has the necessary integration files.
- Existing framework configuration is valid.

If requirements are missing, present a guided setup process.

The setup process should:

1. Identify missing dependencies.
2. Explain why each dependency is needed.
3. Present supported installation methods.
4. Display the proposed commands and affected locations.
5. Request user approval.
6. Execute approved installation or initialization commands.
7. Stream setup output into the interface.
8. Verify successful installation.
9. Verify project initialization.
10. Confirm coding agent integration.
11. Refresh the project's available workflows and commands.

Use official installation sources and supported framework tooling.

Prefer user-level or isolated installations where practical. Do not silently install system-wide packages or request elevated permissions.

Provide manual installation instructions when an operation cannot be safely automated.

### GitHub Spec Kit setup

Support:

- Installing the Specify CLI.
- Initializing new projects.
- Initializing existing projects.
- Configuring the selected coding agent integration.
- Discovering installed commands and skills.
- Detecting existing framework configuration.
- Verifying initialization.
- Updating or repairing existing installations with approval.

### Spec Kit Lean setup

Treat Spec Kit Lean as a preset of GitHub Spec Kit rather than an unrelated framework installation.

Support:

- Installing or detecting the Specify CLI.
- Initializing the base Spec Kit framework when necessary.
- Installing the official Lean preset.
- Verifying active preset configuration.
- Discovering the effective Lean commands and templates.
- Preserving the Lean preset's simplified workflow.

### SpecDD setup

Support:

- Installing the official SpecDD CLI.
- Initializing SpecDD in the project.
- Detecting existing bootstrap files.
- Configuring the selected agent to follow framework bootstrap instructions.
- Discovering native .sdd specification files.
- Verifying and updating framework files.

### Setup safeguards

Never silently:

- Overwrite existing project files.
- Replace customized framework templates.
- Modify unrelated projects.
- Upgrade framework versions.
- Remove existing presets.
- Change coding agent configuration.
- Execute privileged installation commands.

Preview potentially destructive operations and require explicit approval.

Check for uncommitted Git changes before operations that could overwrite project files.

Use supported framework mechanisms to perform installations, updates and repairs instead of recreating those mechanisms.

## 9. Project onboarding

Provide a guided project creation and registration wizard.

Support three onboarding methods:

- Initialize a brand-new project.
- Clone a remote Git repository.
- Register an existing local project or repository.

The onboarding process should guide users through:

1. Selecting the project source.
2. Selecting or creating the project directory.
3. Configuring the project name.
4. Selecting a coding agent.
5. Configuring the default model and reasoning effort.
6. Selecting a specification framework.
7. Checking environment readiness.
8. Installing missing framework components.
9. Initializing the framework.
10. Selecting a default workflow.
11. Discovering existing features and specifications.
12. Confirming project readiness.

If an existing project already contains a supported framework, detect it and offer to reuse its configuration.

Do not automatically overwrite or replace existing configurations.

Support existing codebases adopting spec-driven development for the first time.

Projects should remain accessible when setup is incomplete, with clear indicators showing which requirements remain unresolved.

## 10. Git management

Provide integrated Git management when Git is available on the host system.

Support:

- Initializing Git repositories.
- Cloning remote repositories.
- Viewing repository status.
- Viewing current branches.
- Creating branches.
- Switching branches.
- Viewing commit history.
- Viewing changed, staged and untracked files.
- Reviewing file diffs.
- Staging and unstaging files.
- Creating commits.
- Fetching remote changes.
- Pulling remote changes.
- Pushing commits.
- Merging branches.
- Viewing merge conflicts.
- Associating features with relevant branches.

Reuse the host's existing Git authentication mechanisms, including configured credential helpers and SSH credentials.

Do not store repository credentials unnecessarily.

Require explicit confirmation for operations that could discard work, overwrite changes or modify remote repositories.

Account for framework commands that create or switch branches automatically.

Refresh application state when Git operations occur externally.

If Git is unavailable, disable Git-dependent functionality and explain the missing dependency. Permit non-Git functionality where the selected framework supports it.

## 11. Application interface

Create a modern, desktop-oriented web interface consisting of three resizable and collapsible panels.

### Left panel — Project navigation

Display:

- Registered projects.
- Project features.
- Conversations.
- Workflow stages.
- Feature status.
- Review status.
- Project settings.
- Git branch information.

Provide controls for registering projects, creating features and starting conversations.

Clearly distinguish completed, active, optional, blocked and outstanding workflow stages.

### Center panel — Agent chat

The chat interface must be the primary interaction mechanism.

Support:

- Natural-language conversations.
- Streaming agent responses.
- Framework-aware command autocomplete.
- Contextual workflow hints.
- Inline action buttons.
- Interactive clarification questions.
- Approval requests.
- File modification summaries.
- Tool execution events.
- Command execution status.
- Conversation history.
- Cancellation.
- Document review feedback submissions.

Display the active coding agent, model and reasoning effort.

Allow model and reasoning configuration at the feature level.

The coding agent must remain inherited from the project.

### Right panel — Document workspace

Provide a live view of documents associated with the active feature.

Support:

- Rendered documents.
- Raw document editing.
- Document tabs.
- Structured user stories.
- Functional requirements.
- Acceptance criteria.
- Interactive task checklists.
- Inline review comments.
- Revision history.
- Review status.
- File diffs.
- Supporting documents.
- External file change detection.

Adapt document presentation to the selected framework and its native document format.

Provide dark and light themes.

Prioritize compact layouts, readability and efficient use of screen space.

## 12. Guided workflow progression

Guided progression must be the application's primary workflow execution model.

The application should evaluate the current state of each feature and recommend appropriate next actions.

Determine workflow state from:

- Active workflow definition.
- Existing specification artifacts.
- Completed stages.
- Missing required artifacts.
- Unresolved requirements.
- Outstanding review comments.
- Document approval status.
- Task completion.
- Execution results.
- Framework validation requirements.

Present contextual guidance and interactive action buttons directly in the conversation.

For example, after generating a specification, display actions such as:

- Review specification.
- Clarify requirements.
- Refine specification.
- Generate implementation plan.

Selecting a suggested action should prepare the appropriate framework command or prompt, including relevant project and feature context.

Allow the user to review or modify the prepared command before submitting it.

Do not automatically execute subsequent workflow stages.

Users must explicitly initiate each stage.

Support revisiting previous stages, skipping optional stages, retrying failed operations and regenerating outdated documents.

When an upstream document changes, identify downstream artifacts that may require review.

Workflow completion must not be determined solely by the existence of an output file.

Keep workflow progression approvals separate from native agent tool execution approvals.

## 13. Built-in workflows

Provide native workflow definitions for all three supported frameworks.

### GitHub Spec Kit

Support the standard framework lifecycle and available commands for applicable stages, including:

- Constitution.
- Specify.
- Clarify.
- Plan.
- Checklist.
- Tasks.
- Analyze.
- Implement.
- Converge, when provided by the installed version.

Distinguish project-level stages from feature-level stages.

Discover actual installed commands rather than assuming every version provides identical capabilities.

### Spec Kit Lean

Use the official Lean preset's effective commands and templates.

Preserve its reduced documentation requirements and simplified development process.

Do not impose the standard Spec Kit workflow on Lean projects.

### SpecDD

Support its native specification-first development lifecycle, including:

- Project initialization.
- Specification creation and refinement.
- Specification review.
- Implementation.
- Verification.
- Specification updates.

Respect SpecDD's source-adjacent specifications, ownership boundaries, bootstrap instructions and native .sdd format.

Do not force SpecDD into Spec Kit's numbered feature directories or Markdown artifact conventions.

## 14. Custom workflow builder

Implement a visual workflow editor that allows users to create reusable custom development workflows.

Users should be able to:

- Create workflows from scratch.
- Duplicate built-in workflows.
- Add and remove stages.
- Reorder stages.
- Enable and disable stages.
- Mark stages as required or optional.
- Associate stages with framework commands.
- Define reusable AI prompts.
- Define manual review checkpoints.
- Define stage dependencies.
- Specify expected output artifacts.
- Configure validation and completion conditions.
- Save reusable workflow templates.
- Import and export workflow definitions.

Workflows must be associated with a compatible specification framework.

Each project should have a default workflow.

Individual features must be able to select a different compatible workflow.

For example:

- A small bug fix could use a three-stage workflow.
- A major feature could use a comprehensive workflow.
- A refactoring feature could use a specialized architecture review workflow.

Changing a feature's workflow must not silently invalidate completed work. Identify affected stages and let the user review the transition.

Each workflow stage should support:

- Unique identifier.
- Display name.
- Description.
- Execution type.
- Framework command or custom prompt.
- Required or optional status.
- Prerequisites.
- Expected inputs.
- Expected outputs.
- Review requirements.
- Completion conditions.
- Suggested subsequent actions.

Validate workflow definitions before activation.

Prevent circular dependencies, invalid commands and incompatible framework configurations.

Version workflow definitions so changes do not silently alter existing execution history.

All workflows must use guided progression.

Custom workflows must not override the project's coding agent.

## 15. Feature management

Allow users to create, discover and manage features within registered projects.

Each feature should maintain:

- Feature identifier.
- Feature name.
- Description.
- Associated specification artifacts.
- Selected workflow and workflow version.
- Current workflow stage.
- Workflow execution history.
- Completion status.
- Review status.
- Outstanding requirements.
- Multiple conversations.
- Optional model override.
- Optional reasoning effort override.
- Relevant Git branch information.

Support feature creation through dedicated controls and through natural-language chat.

Use native framework mechanisms to create features and their associated documents.

For frameworks without discrete feature directories, allow a feature to reference one or more native specification files or source areas.

Do not replace native framework artifacts with application-specific records.

## 16. Conversation and session management

Support multiple independent conversations per feature.

Automatically create a default conversation when a new feature is created.

Users should be able to:

- Create additional conversations.
- Rename conversations.
- Archive conversations.
- Switch conversations.
- Resume conversations.
- Associate conversations with workflow stages or development activities.

Also support project-level conversations for activities such as framework setup, constitution management and project-wide changes.

Conversation records should retain:

- Project identifier.
- Feature identifier where applicable.
- Coding agent.
- Native agent session identifier.
- Conversation messages.
- Associated workflow stages.
- Execution history.
- Model and reasoning configuration used.

Resume native agent sessions where supported.

Preserve conversations when the application restarts or the project's configured coding agent changes.

When starting a new conversation, provide the agent with relevant project and feature context without unnecessarily injecting every previous conversation.

Prevent conflicting concurrent write operations against the same project working directory.

## 17. Repository-native document management

All specification documents must be created and maintained directly within the associated project's repository using the selected framework's native directory structure and document format.

For example, a Spec Kit project may contain:

    my-project/
      .specify/
        memory/
          constitution.md
      specs/
        001-authentication/
          spec.md
          plan.md
          tasks.md
        002-user-settings/
          spec.md
          plan.md
          tasks.md
      src/

SpecDD may instead use .sdd files located alongside the relevant source files.

Respect the actual installed framework configuration and directory conventions.

Repository files must remain the authoritative source of specification content.

Do not store duplicate authoritative copies of specification documents in the application database.

Application metadata and historical revision snapshots may be stored separately where necessary.

Monitor registered project directories for external modifications.

Changes made through VS Code, Git, terminal commands or other development tools must automatically appear within the application.

Protect unsaved document edits from being silently overwritten by external changes.

## 18. Formal document review system

Implement a formal specification review system inspired by modern code review and pull request interfaces.

Users should be able to:

- Open a document for review.
- Select individual lines, passages or document sections.
- Attach inline comments.
- Request revisions.
- Ask questions.
- Flag inconsistencies.
- Review pending changes.
- Compare document revisions.
- Approve individual documents.
- Resolve or reopen comments.

Support document review statuses such as:

- Draft.
- Awaiting review.
- Under review.
- Changes requested.
- Revision pending.
- Approved.
- Needs re-review.

Support comment statuses such as:

- Open.
- Submitted to agent.
- Revision available.
- Resolved.
- Reopened.
- Outdated.

Associate comments with the relevant document, selected text, document revision and surrounding context.

Handle document changes gracefully so comments are not silently moved to unrelated text when an agent rewrites a section.

### Submit feedback to agent

Provide a prominent Submit feedback to agent button within the document review interface.

Users should be able to collect multiple inline comments before submitting them.

When submitting feedback, construct a structured request containing:

- Project context.
- Feature context.
- Document paths.
- Relevant document revisions.
- Selected text and surrounding context.
- Outstanding comments.
- Requested modifications.
- Applicable workflow stage.

Send the request to the project's configured coding agent using the selected feature's model and reasoning configuration.

Stream the agent's response into the relevant conversation.

Detect resulting file modifications and present them for review.

Allow users to compare previous and updated documents, resolve comments and approve the revised specification.

Do not automatically resolve comments merely because the agent modified a document.

Document approvals must be associated with a specific document revision.

If an approved document changes, mark it as requiring re-review.

Allow custom workflows to require document approval before subsequent stages become available.

## 19. Application settings

Provide application-level settings for:

- Appearance and themes.
- Default project directory.
- Coding agent executable paths.
- Framework executable paths.
- Default project configuration.
- Installation preferences.
- Default workflow preferences.
- Logging.
- System environment information.
- Data storage locations.

Provide a dedicated system health and integrations interface showing installed agents, available frameworks, dependencies and compatibility information.

## 20. Technical architecture

Evaluate a lightweight, maintainable technology stack consisting of:

- React and TypeScript frontend.
- Vite development environment.
- Node.js and TypeScript backend.
- SQLite for initial application metadata.
- WebSockets or server-sent events.
- Filesystem monitoring.
- Structured agent process management.

Separate the application into logical services:

- Project management.
- Environment and dependency management.
- Framework installation and setup.
- Framework adapters.
- Coding agent adapters.
- Execution management.
- Workflow orchestration.
- Workflow definition registry.
- Conversation management.
- Repository management.
- Git management.
- Document management.
- Document review.
- Application persistence.

Keep frontend components independent of agent-specific communication protocols and framework-specific command syntax.

The browser must communicate with a backend service for repository access, local process execution and persistent state.

## 21. Local-first deployment and future Kubernetes migration

The initial application must run as a locally hosted web application on Windows and Linux.

Initially assume a single user and local repositories.

However, design architectural boundaries that allow the application to migrate into a Kubernetes-hosted web service in the future.

Separate the following concerns:

- Web frontend.
- Application API.
- Agent execution.
- Framework execution.
- Repository storage.
- Application metadata storage.
- Real-time execution events.

Introduce an execution-provider abstraction that initially executes processes on the local host.

Future execution providers may support isolated Kubernetes workers, containers or remote execution environments.

Do not tightly couple the workflow orchestrator to local subprocesses or host-specific filesystem paths.

Use repository-relative paths and workspace identifiers internally where practical.

Keep persistence access behind a repository or storage abstraction so SQLite can eventually be replaced with PostgreSQL.

Support configuration through environment variables and explicit configuration files.

Make services container-friendly, but do not introduce Kubernetes, distributed queues, microservices or distributed storage as mandatory dependencies in the initial version.

The initial version should remain easy to launch and operate locally.

For future Kubernetes deployment, account for:

- Per-user or per-project execution isolation.
- Persistent repository workspaces.
- Remote Git authentication.
- Secret management.
- Persistent application storage.
- Worker lifecycle management.
- Authentication and authorization.
- Horizontal scaling.
- Execution recovery.
- Secure separation between users.

A Kubernetes-hosted service must not assume it can directly access a user's local filesystem or locally installed coding agents.

Treat remote workspace provisioning and execution as separate future capabilities.

## 22. Security and reliability

Restrict filesystem operations to explicitly authorized project directories and approved installation locations.

Implement:

- Project path validation.
- Directory traversal protection.
- Safe symbolic link handling.
- Safe process argument construction.
- Installation approval controls.
- Process cancellation.
- Repository write conflict protection.
- External file modification handling.
- Structured execution logging.
- Error recovery.
- Agent capability validation.

Bind the locally hosted application to localhost by default.

Do not expose unrestricted local shell execution through the application API.

Respect native agent permission and approval mechanisms.

Do not log authentication credentials, tokens or other secrets.

## 23. Initial development milestones

### Milestone 1 — Application foundation

Implement the application layout, persistence, project management, repository access and document workspace.

### Milestone 2 — Environment and onboarding

Implement dependency detection, the project onboarding wizard, framework installation, framework initialization and Git integration.

### Milestone 3 — Coding agent integration

Implement functional Codex, Claude Code and Devin CLI adapters, streaming chat, session management and model configuration.

### Milestone 4 — Framework integration

Implement functional support for GitHub Spec Kit, Spec Kit Lean and SpecDD, including command discovery, artifact detection and feature management.

### Milestone 5 — Guided workflows

Implement workflow state evaluation, contextual chat suggestions, interactive workflow buttons and feature-specific workflow selection.

### Milestone 6 — Custom workflows

Implement the visual workflow editor, custom commands, reusable prompts, stage dependencies, validation rules and workflow versioning.

### Milestone 7 — Formal document review

Implement inline comments, document revisions, approval states, feedback submission and revision comparison.

### Milestone 8 — Reliability and integration testing

Validate cross-platform execution, persistence, framework compatibility, agent capabilities, error handling and external repository changes.

## 24. Acceptance criteria

The completed initial application must allow a user to:

1. Initialize, clone or register a project.
2. Detect installed system dependencies.
3. Select a supported coding agent.
4. Select a supported specification framework.
5. Install missing framework components through guided setup.
6. Initialize or reuse framework configuration.
7. Discover or create features.
8. Configure feature-level models and reasoning effort.
9. Select a built-in or custom workflow for each feature.
10. Maintain multiple conversations per feature.
11. Execute framework actions through the chat interface.
12. Receive contextual next-step recommendations.
13. Explicitly initiate each subsequent workflow stage.
14. View and edit native repository specifications.
15. Perform formal document reviews.
16. Submit collected review feedback to the coding agent.
17. Review resulting document revisions.
18. Approve specification documents.
19. Perform Git management when Git is available.
20. Resume projects and conversations after restarting the application.
21. Change the coding agent at the project level without losing specifications or historical conversations.

Validate all nine agent-and-framework combinations where supported by their native integration capabilities.

Clearly identify unsupported combinations and missing capabilities.

Do not present simulated integrations, fabricated agent responses or nonfunctional controls as completed features.

## 25. Development instructions

Before implementation:

- Inspect the existing repository and preserve existing functionality.
- Study the referenced projects.
- Review official documentation for all supported frameworks and agents.
- Verify current installation and initialization procedures.
- Verify available programmatic agent integration mechanisms.
- Identify compatibility limitations.
- Identify architectural risks.
- Ask targeted clarification questions for unresolved decisions that materially affect implementation.
- Produce a concise implementation plan.

Build incrementally, prioritizing working vertical slices over mock interfaces.

Implement and test real integrations early to identify limitations before investing heavily in the frontend.

Avoid excessive documentation, unnecessary abstractions and administrative complexity.

Do not introduce autonomous workflow progression, cloud agent execution or multi-agent task delegation.

The purpose of Spec Manager is to make spec-driven development significantly easier, more accessible and more efficient without replacing the existing frameworks or coding agents.