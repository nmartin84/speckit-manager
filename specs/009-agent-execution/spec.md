# Feature Specification: Native agent execution and permissions

**Feature Branch** `009-agent-execution` · **Created** 2026-12-28 · **Status** Implemented with open verification

**Input** [Milestone 3](../../tasks/03-coding-agent-integration.md) · [Milestone 8](../../tasks/08-reliability-and-integration-testing.md) · [Milestone 10](../../tasks/10-feature-navigation-and-chat.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Send an explicit request to the configured local agent, follow the live turn and answer native requests without losing control of edits.

## User Scenarios & Testing

### User Story 1 - Submit and control a turn (Priority: P1)

As a developer, I want to edit an agent request before sending and decide what the agent can do.

**Why this priority** Execution can change the working tree or consume account usage.

**Independent Test** Run a controllable agent that asks a question. Try a second turn, answer the original and cancel a subsequent turn.

#### Acceptance Scenarios

1. **Given** a prepared command, **When** I edit it and press Ctrl or Command plus Enter, **Then** one turn starts in the registered root.
2. **Given** a pending native request, **When** I answer it from a different turn, **Then** the answer is refused.

### User Story 2 - Follow long-running work (Priority: P2)

As a developer, I want to see recent actions and open documents the agent actually changed.

**Why this priority** A silent turn can be working, waiting for me or already interrupted.

**Independent Test** Use a simulated clock and a tool that reports progress twice. Compare the live feed, waiting warning and reopened action history.

#### Acceptance Scenarios

1. **Given** a tool start followed by its result, **When** I inspect Agent activity, **Then** one row reflects the final status.
2. **Given** a question outstanding for over 15 minutes, **When** I return to that chat, **Then** the warning and decision remain available.

### Edge Cases

Only one run may own a project at a time. After a restart, an interrupted worker must release the workspace before a conflicting operation starts.

## Requirements

### Functional Requirements

- **FR-001** The system MUST offer installed command completion, explicit submission, streaming replies, effective settings, cancellation and clear failure or interruption outcomes.
- **FR-002** The system MUST respect project write permission and read-only actions, route decisions to the requesting turn and withdraw expired requests.
- **FR-003** The system MUST show recent actions, expandable history, live plan or waiting state and a warning after 15 minutes without imposing a turn timeout.
- **FR-004** The system MUST exclude raw commands, tool payloads and token counts from the feed and offer in-app opening only for available, validated changed documents.

### Key Entities

- **Run** — chat, turn, working directory, effective permissions, worker and outcome.
- **Decision** — native request ID, question or permission options and owning turn.
- **Activity** — action, safe target and status.

## Success Criteria

### Measurable Outcomes

- **SC-001** Two simultaneous submissions to one project yield at most one active turn, and a stale decision answers zero pending requests.
- **SC-002** One start and result produce one row. Waiting past 15 minutes neither cancels the turn nor loses its outstanding question.
