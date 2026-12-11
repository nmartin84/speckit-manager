# Spec Manager — UI Review and Task Generation

## Objective

Review the interactive HTML prototype located in `spec-manager-mockup.html` and translate its design, functionality, components and user interactions into structured development task files.

The prototype represents the intended design and user experience of Spec Manager, a locally hosted, chat-driven web application for managing spec-driven software development workflows.

Use the HTML prototype as the primary reference for the application's visual design, layout, navigation and interactions.

The prototype contains simulated functionality. Do not mistake simulated responses, hardcoded data, demonstration states or placeholder controls for actual implementation.

## 1. Main application workspace

The primary application interface consists of three panels and a feature workflow navigation bar.

### Left sidebar — Project navigation

- Project selection and switching.
- Add new projects.
- Display the project's configured specification framework.
- List existing features and their development status.
- Create new features.
- Display multiple conversations associated with the selected feature.
- Create and switch between conversations.
- Display coding agent connection status.
- Access framework and dependency management.
- Access project settings.

Project, feature and conversation selection should update the surrounding workspace with the appropriate context.

### Center panel — Chat interface

The chat interface is the primary mechanism for interacting with the project's coding agent and progressing through development workflows.

Support:

- Persistent conversation history.
- Natural-language prompts.
- Streaming agent responses.
- Framework-specific commands.
- Command selection and autocomplete.
- Context-aware workflow suggestions.
- Interactive next-step buttons.
- File creation and modification notifications.
- Links to generated or modified documents.
- Agent execution status.
- Native agent approval requests.
- Interactive clarification questions.
- Execution cancellation.
- Model and reasoning configuration.

Suggested commands should populate the chat input, allowing users to modify the command or provide additional instructions before submitting it.

The application must not automatically execute the next workflow stage.

### Right panel — Document workspace

Display specification documents associated with the currently selected feature.

Support:

- Specification documents.
- Implementation plans.
- Development tasks.
- Supporting framework artifacts.
- File changes and diffs.
- Rendered document views.
- Raw document editing.
- Structured user stories.
- Functional requirements.
- Acceptance criteria.
- Interactive task checklists.
- Inline review comments.
- Document revision history.
- Document approval status.

Documents should be loaded directly from the project's repository and automatically refreshed when modified externally.

The document workspace must adapt to the selected framework rather than assume every framework uses identical Markdown files.

### Feature workflow navigation bar

Display a horizontal representation of the selected feature's workflow.

Support:

- Completed stages.
- Current stage.
- Outstanding stages.
- Optional stages.
- Blocked stages.
- Review checkpoints.
- Stage selection.
- Feature workflow selection.
- Access to the workflow editor.

Workflow stage availability should be determined by dependencies, execution results, document approvals and configured completion conditions.

## 2. Project onboarding and framework installation

Implement a guided onboarding interface supporting three project creation methods:

- Initialize a new project.
- Clone a remote Git repository.
- Register an existing local project.

The onboarding interface should allow users to configure:

- Project name.
- Repository URL where applicable.
- Local project directory.
- Coding agent.
- Specification framework.
- Default model and reasoning effort.
- Default workflow.

Supported coding agents:

- OpenAI Codex.
- Claude Code.
- Devin local CLI.

Supported specification frameworks:

- GitHub Spec Kit.
- Spec Kit Lean.
- SpecDD.

### Environment readiness

Detect the system dependencies required by the selected framework and coding agent.

Display installed, missing, incompatible and unconfigured components.

Distinguish between:

- System dependencies.
- Installed coding agents.
- Installed framework tooling.
- Required framework presets.
- Repository initialization.
- Agent-specific framework integration.

### Guided installation

Allow users to install and configure missing framework components from within the application.

Provide:

- Dependency detection.
- Installation command previews.
- Initialization plans.
- User approval before installation.
- Live installation output.
- Installation status.
- Error reporting and retry options.
- Post-installation verification.
- Detection and reuse of existing configurations.

Use official installation mechanisms and preserve existing project files.

Do not require users to manually install Spec Kit or its supported flavors before registering a project.

## 3. Project settings

Provide a dedicated project configuration interface.

Support:

- Project identity and repository location.
- Project-level coding agent selection.
- Specification framework selection.
- Default model.
- Default reasoning effort.
- Default workflow.
- Framework installation and configuration status.
- Environment readiness.
- Git availability.
- Execution configuration.

Each project must have exactly one configured coding agent.

Changing the agent must occur at the project level and preserve existing specifications and conversation history.

Revalidate framework compatibility, model settings and agent sessions when changing agents.

## 4. Feature settings

Provide a feature-specific configuration interface.

Allow individual features to override:

- AI model.
- Reasoning effort.
- Development workflow.

Features must inherit the project's coding agent and specification framework.

The coding agent cannot be overridden at the feature, conversation, workflow stage or task level.

Model and reasoning options must reflect the actual capabilities of the configured agent.

## 5. Custom workflow builder

Implement a visual workflow editor and reusable workflow library.

Provide built-in workflow templates for GitHub Spec Kit, Spec Kit Lean and SpecDD.

Users should be able to:

- Create custom workflows.
- Duplicate built-in templates.
- Name and configure workflows.
- Add and remove stages.
- Reorder stages.
- Mark stages as required or optional.
- Define framework commands.
- Define reusable AI prompts.
- Add manual review checkpoints.
- Define stage dependencies.
- Configure expected output artifacts.
- Define completion and validation conditions.
- Save reusable workflow definitions.
- Assign workflows to individual features.
- Import and export workflow definitions.

Each workflow must be associated with a compatible specification framework.

All workflows must follow guided progression.

Validate workflow definitions and prevent invalid dependencies or incompatible commands.

## 6. Formal document review system

The document review system is a core application feature.

Users should be able to review generated specifications before proceeding to subsequent development stages.

Support:

- Inline comments attached to document lines, passages or sections.
- Multiple outstanding review comments.
- Requests for revisions.
- Questions about requirements.
- Comment resolution and reopening.
- Document revision history.
- Revision comparisons.
- Pending revision notifications.
- Document approval.
- Approval invalidation when approved content changes.
- Workflow checkpoints requiring document approval.

### Submit feedback to agent

Provide a prominent Submit feedback to agent button.

The user should be able to accumulate multiple review comments and submit them together.

The submitted request should include:

- Project and feature context.
- Relevant document paths.
- Document revision identifiers.
- Selected text and surrounding context.
- Outstanding review comments.
- Requested changes.

Submit the feedback to the project's configured coding agent using the feature's effective model and reasoning settings.

Stream the response into the chat interface.

When the agent modifies the documents, present the resulting revisions for review.

Do not automatically resolve comments or approve documents merely because the agent modified a file.

### Expected review lifecycle

1. The coding agent generates a specification.
2. The application indicates that the specification requires review.
3. The user adds inline comments.
4. The user submits accumulated feedback to the agent.
5. The agent modifies the repository documents.
6. The application detects and displays the revised documents.
7. The user reviews the revisions.
8. The user resolves or reopens comments.
9. The user approves the document.
10. The application makes the next eligible workflow stage available.
11. The chat interface suggests the next appropriate command.

This lifecycle is demonstrated within the HTML prototype and should be implemented as a functional end-to-end experience.

## 7. Git management

Provide integrated Git functionality when Git is available on the host system.

Support:

- Repository initialization.
- Repository cloning.
- Repository status.
- Branch creation and switching.
- Feature-to-branch associations.
- Changed, staged and untracked files.
- File diffs.
- Staging and unstaging.
- Commit creation.
- Commit history.
- Fetch, pull and push.
- Branch merging.
- Merge conflict detection.

Reuse the host's existing Git authentication configuration.

Require appropriate confirmation before potentially destructive operations or remote repository modifications.

Disable unavailable Git functionality gracefully when Git is not installed.

## 8. Conversation management

Support multiple independent conversations per feature, as well as project-level conversations.

Provide:

- Conversation creation.
- Conversation selection.
- Conversation renaming.
- Conversation archiving.
- Persistent message history.
- Native agent session resumption.
- Project and feature context association.

Conversations must remain isolated from one another while sharing access to relevant repository artifacts.

Preserve historical conversations when the project's coding agent changes.

## 9. Repository-native document management

All specification documents must be stored directly inside the project's repository using the selected framework's native directory conventions and file formats.

Repository documents are the authoritative source of specification content.

Do not maintain separate authoritative copies in the application database.

The application may persist metadata, conversation history, workflow state, review comments and historical revision snapshots.

Support:

- Repository document discovery.
- File reading and writing.
- Framework-aware document parsing.
- External file change monitoring.
- Document revision tracking.
- Safe handling of concurrent modifications.
- Protection against overwriting unsaved edits.

## 10. Visual design requirements

Use the HTML prototype as the visual reference for implementation.

Preserve the overall design language, including:

- Desktop-oriented layout.
- Compact navigation sidebar.
- Chat-first workspace.
- Three-panel interface.
- Horizontal workflow progression bar.
- Information-dense document presentation.
- Dark theme.
- Consistent typography and spacing.
- Subtle borders and status indicators.
- Inline action buttons.
- Contextual settings dialogs.
- Minimal visual clutter.

Make the main workspace panels resizable and collapsible.

Support a light theme in addition to the demonstrated dark theme.

Use reusable UI components rather than copying the prototype's inline JavaScript and hardcoded state directly into the production application.

## 11. Architectural considerations

The initial application will run locally on Windows and Linux, with future plans to migrate to a Kubernetes-hosted web service.

Maintain appropriate separation between:

- Frontend components.
- Application API.
- Agent integrations.
- Framework integrations.
- Workflow orchestration.
- Local process execution.
- Repository and filesystem access.
- Application persistence.
- Document review services.

Design the local execution and storage layers so that they can eventually be replaced with remote execution workers and persistent workspaces.

Do not introduce unnecessary Kubernetes or distributed infrastructure dependencies into the initial implementation.

## 12. Instructions for reviewing the HTML prototype

Before generating development tasks:

1. Inspect the existing application repository and its current implementation.
2. Read the HTML prototype, including its CSS, JavaScript, application state, event handlers, dialogs and rendering functions.
3. Review the rendered interface in a browser if browser tooling is available.
4. Explore each navigation area and interactive control.
5. Identify all visible and conditionally rendered components.
6. Identify user interactions, state transitions and relationships between components.
7. Identify simulated functionality that requires actual backend implementation.
8. Compare the prototype against existing project requirements and specifications.
9. Identify missing functionality, inconsistencies and incomplete requirements.
10. Identify which components and capabilities have already been implemented.

The prototype is a design and interaction reference, not production code.

Where the prototype conflicts with established project requirements, preserve the established requirements and document the discrepancy.

Do not invent unrelated functionality or unnecessarily expand the application's scope.

## 13. Development task generation

Generate structured, actionable development tasks using the project's existing specification framework and task file conventions.

Do not begin implementing application code during this review.

Organize tasks into logical feature groups, such as:

- Application shell and navigation.
- Project management.
- Project onboarding.
- Environment and dependency detection.
- Framework installation and configuration.
- Coding agent integrations.
- Chat interface.
- Conversation management.
- Feature management.
- Workflow orchestration.
- Custom workflow builder.
- Document rendering and editing.
- Formal document review.
- Git integration.
- Project and feature settings.
- Persistence.
- Security and reliability.
- Integration testing.

Each task should include:

- Unique task identifier.
- Clear implementation objective.
- Associated feature or specification.
- Relevant frontend components.
- Required backend functionality.
- Expected behavior.
- Dependencies and prerequisites.
- Acceptance criteria.
- Required tests.

Reference relevant prototype components or functions where useful.

Distinguish between:

- New functionality.
- Existing functionality requiring modification.
- Missing backend integrations.
- UI-only changes.
- Existing completed functionality.
- Testing and validation tasks.

Identify which tasks can be completed independently and which must be executed sequentially.

Use the existing framework's native task format, numbering conventions and file locations. If the framework expects a single tasks.md file per feature, organize tasks accordingly rather than inventing an incompatible file hierarchy.

Preserve existing completed tasks and avoid creating duplicate work.

Prioritize functional end-to-end development slices over isolated UI placeholders.

## 14. Expected deliverables

Upon completion, provide:

- A concise summary of the prototype review.
- An inventory of identified application features.
- A comparison against the current implementation.
- A list of missing or incomplete functionality.
- Any discrepancies requiring clarification.
- Generated or updated task files within the appropriate specification directories.
- Recommended implementation order.
- Dependencies between major development tasks.

Ensure the resulting tasks provide sufficient detail for a coding agent to implement the complete application incrementally without requiring it to repeatedly reinterpret the HTML prototype.