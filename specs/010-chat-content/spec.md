# Feature Specification: Markdown messages and image attachments

**Feature Branch** `010-chat-content` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 10](../../tasks/10-feature-navigation-and-chat.md) · [Milestone 16](../../tasks/16-chat-markdown-and-theme-colors.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Read formatted prompts and streamed replies, follow inline links to project files and send screenshots alongside or in place of text.

## User Scenarios & Testing

### User Story 1 - Read formatted conversations (Priority: P1)

As a developer, I want code, lists and tables to remain readable during streaming and after reopening.

**Why this priority** A broken preview can obscure important instructions or diffs.

**Independent Test** Stream a table and fenced code one fragment at a time. Compare the final content with the reopened transcript after switching themes.

#### Acceptance Scenarios

1. **Given** a response split within a code fence and table, **When** the final chunk arrives, **Then** the complete blocks render correctly.
2. **Given** a message containing HTML and task markers, **When** I view it in either theme, **Then** markup stays inert and checkboxes are read-only.

### User Story 2 - Send a screenshot (Priority: P2)

As a developer, I want to paste a visual example and reopen it from its original turn.

**Why this priority** Images let the agent inspect UI behavior that text may omit.

**Independent Test** Paste an image without a caption, submit by keyboard and compare the agent payload and reopened attachment with the original.

#### Acceptance Scenarios

1. **Given** two pasted screenshots and a caption, **When** I remove one preview and send, **Then** the remaining bytes and caption reach the agent.
2. **Given** an image-only turn, **When** I reopen the application, **Then** the image opens from that turn.

### User Story 3 - Follow inline links in chat history (Priority: P1)

As a developer, I want to open an HTML file from an agent reply, even when I return to an older conversation.

**Why this priority** The project’s General chat showed a raw `visualize` reference to `docs/mockups/component-picker.html` without a clickable link. The file existed, but the reference used the agent’s format instead of Markdown.

**Independent Test** In a disposable project, save a General reply with the [reported reference format](plan.md#3-follow-inline-links-in-chat-history). Reopen it and activate the filename with Enter. Compare the recorded target with the same file linked from a feature chat using `[View mockup](docs/mockups/component-picker.html)`.

#### Acceptance Scenarios

1. **Given** the saved General reply, **When** I reopen it, **Then** I see one underlined, focusable `component-picker.html` link in place of the marker and its metadata, with surrounding prose intact.
2. **Given** a reply split inside the reference, **When** the closing delimiter arrives, **Then** the incomplete text becomes one link with the same label and target after reload.
3. **Given** an agent reply containing `[View mockup](docs/mockups/component-picker.html)` and a file reference, **When** I read it, **Then** I see two distinct links labeled `View mockup` and `component-picker.html`. Surrounding punctuation stays outside the links.
4. **Given** either link to the mockup, **When** I click it or press Enter, **Then** Repository files shows the HTML source and my conversation stays in place.

### Edge Cases

Agents differ in image support. An unsupported request must produce actionable feedback instead of dropping its images.

Incomplete or malformed references, unsupported markers and examples in inline or fenced code stay literal. A broken reference must not swallow a later valid link. A missing or disallowed project file produces a visible error on activation.

## Requirements

### Functional Requirements

- **FR-001** The system MUST render CommonMark with tables, strikethrough, task lists and automatic links for prompts and replies while disabling raw HTML.
- **FR-002** The system MUST preserve source text across reloads and keep long code, links and tables readable in both themes.
- **FR-003** The system MUST support removable PNG, JPEG, WebP and GIF previews and image-only submission with at most four images, 4 MiB each and 8 MiB combined.
- **FR-004** The system MUST reject malformed or empty images and scope stored image access to the original project, chat, turn and position.
- **FR-005** Project and feature chats MUST render complete `visualize` file references in agent replies as inline links labeled with the filename. Preserve authored Markdown labels, automatic links and original message text during streaming and when reading existing history.
- **FR-006** Local links MUST use the [Repository files link rules](../023-repository-files/spec.md#user-story-5---follow-a-file-link-from-chat-or-a-document-priority-p1) on explicit activation only. Keep browser links working, reject unsafe destinations and never embed or execute the referenced HTML in chat.

### Key Entities

- **Message** — original text and speaker within a turn.
- **Attachment** — ordered image bytes and verified media type belonging to one turn.

## Success Criteria

### Measurable Outcomes

- **SC-001** The same transcript renders identical final table rows and code content before and after reload in both themes, with zero active HTML supplied by the message.
- **SC-002** A valid image-only turn round-trips its bytes. Five images, an oversized image and a combined payload above 8 MiB each start zero turns.
- **SC-003** In both themes each valid example yields exactly one link before and after reopening, with no visible marker metadata. Rendering makes zero open requests. Activating a valid local link shows the expected file in Repository files. Rejected targets show an error.
