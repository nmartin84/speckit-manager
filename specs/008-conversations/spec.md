# Feature Specification: Project and feature conversations

**Feature Branch** `008-conversations` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Organize independent discussions for a project and its features, resume the correct conversation after switching context and send corrections while the agent works.

## User Scenarios & Testing

### User Story 1 - Organize discussions (Priority: P1)

As a developer, I want separate conversations for project decisions and individual features.

**Why this priority** Scope determines which documents and history reach the agent.

**Independent Test** Create and label two feature chats, archive one, change features and restore the original from its history.

#### Acceptance Scenarios

1. **Given** a project and two features, **When** I create a conversation under each, **Then** the sidebar and document selection follow their respective scopes.
2. **Given** an archived chat, **When** I open its history, **Then** I can read it and restore it before continuing.

### User Story 2 - Continue a native session (Priority: P2)

As a returning developer, I want the next prompt to continue the right discussion.

**Why this priority** Restoring visible text alone cannot establish native session continuity.

**Independent Test** Give two chats distinct facts, restart the server and request recall separately from each.

#### Acceptance Scenarios

1. **Given** two chats with distinct histories, **When** I reopen the server, **Then** each shows its own ordered turns.
2. **Given** a resumable chat, **When** I send another prompt, **Then** the native agent receives that conversation's session identity.

### User Story 3 - Send and adjust a request while the agent works (Priority: P1)

As a developer, I want to send a message with Enter and correct or expand my request while the agent is working.

**Why this priority** An early correction can prevent unnecessary work without losing progress.

**Independent Test** Start a long request with Enter, send a correction before it finishes, then reopen the chat and check the order of messages.

#### Acceptance Scenarios

1. **Given** a valid draft, **When** I press Enter alone, **Then** it sends once. Shift+Enter inserts a line break.
2. **Given** a running turn that accepts input, **When** I press Enter or click Send, **Then** the same agent receives my follow-up immediately and Cancel turn stays available.
3. **Given** a pending question or approval, **When** I send a follow-up, **Then** the question or approval remains a separate decision.
4. **Given** a turn that has ended or cannot accept input, **When** I try to send a follow-up, **Then** I see an explanation and keep my draft for an explicit retry.

### User Story 4 - Spot a running feature chat in the sidebar (Priority: P2)

As a developer, I want a spinning circle in place of the feature's status dot so I can see where the agent is working while I browse other conversations.

**Why this priority** The sidebar stays visible when the active conversation is out of view.

**Independent Test** Start a turn in one of two features, switch to the other feature and return. Check that only the original feature shows a spinner until its turn ends.

#### Acceptance Scenarios

1. **Given** a feature with a running chat, **When** I switch conversations, open another feature or reload, **Then** every visible row for the original feature shows a spinner in place of its dot, including while the agent awaits a decision.
2. **Given** a spinning indicator, **When** the turn completes, fails, is cancelled or is interrupted, **Then** the row shows the current review dot again.
3. **Given** a project-level chat or a turn in another project, **When** I view this project's features, **Then** their dots are unaffected.

### Edge Cases

A late response for the previous selection must never bind its transcript or composer to the newly selected feature.
Repeated keydown events and IME composition must never submit a message. A late follow-up must never start a new turn or reach a replacement turn.

## Requirements

### Functional Requirements

- **FR-001** The system MUST create, select, rename, label by workflow stage, archive and restore conversations within the selected scope.
- **FR-002** The system MUST show titles and historical agents, prevent submissions to archived or previous-agent chats and validate project ownership.
- **FR-003** The system MUST persist prompts, replies, outcomes, effective model, effort, mode, stage and reported native session identity.
- **FR-004** The system MUST resume only the matching agent session and retain older conversations through storage migrations.
- **FR-005** The composer MUST use unmodified Enter to send and Shift+Enter for a newline. This replaces Ctrl/Cmd+Enter for chat messages and prepared commands. Keyboard and button submissions MUST share validation and duplicate prevention.
- **FR-006** During a turn, the composer MUST offer Send alongside Cancel turn and immediately forward follow-ups to the matching native run when supported. It MUST preserve the current settings, permissions and workflow, without queuing, restarting or launching another run.
- **FR-007** The system MUST retain follow-ups in transcript order across reloads, explain unavailable or rejected sends, and keep unsent drafts. Prepared stages, commands and skill selections require their own turn.
- **FR-008** The sidebar MUST replace the review dot with a spinning circle for each visible row of the feature that owns a running turn, independently of the current selection. It MUST restore the dot when the turn ends and preserve the underlying review status.
- **FR-009** The indicator MUST identify the running chat to assistive technology, retain review information in the tooltip and use a static ring when reduced motion is requested.

### Key Entities

- **Conversation** — project, scope, agent, title, stage label, archive flag and native session ID.
- **Turn history** — ordered prompts, replies, outcomes, effective settings and events.
- **Follow-up** — user input associated with the running turn and its position in the streamed reply.

## Success Criteria

### Measurable Outcomes

- **SC-001** With two projects and two features, switching during a delayed load sends zero prompts to the previous selection.
- **SC-002** Two conversations retain distinct histories and session identities through restart, and a follow-up recalls only its own earlier prompt.
- **SC-003** In a controlled running turn, two follow-ups reach the same process before completion, in order, with one turn in storage and no implicit cancellation. Reopening the chat preserves both messages.
- **SC-004** Keyboard tests produce one send per plain Enter on a valid draft and zero sends for modified Enter, key repeats, composition or empty drafts. Stale sends reach zero other turns.
- **SC-005** By the next successful workspace refresh, all visible rows of the running feature and zero unrelated rows show the activity indicator. After the turn ends, zero rows show that turn as active.
