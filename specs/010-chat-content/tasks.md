# Tasks: Markdown messages and image attachments

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 10](../../tasks/10-feature-navigation-and-chat.md) · [Milestone 16](../../tasks/16-chat-markdown-and-theme-colors.md).

## Phase 1: Foundation

- [x] T001 Keep composer input separate from rendered transcript content and submit the selected chat's payload — `src/AgentChat.tsx`

## Phase 2: User Story 1 - Read formatted conversations (Priority: P1)

**Goal** As a developer, I want code, lists and tables to remain readable during streaming and after reopening.

**Checkpoint** The same transcript renders identical final table rows and code content before and after reload in both themes, with zero active HTML supplied by the message. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Parse safe Markdown, disabled task markers and scrollable tables — `src/ChatMessage.tsx`
- [x] T003 [US1] Apply the active palette to prompt and response prose, code, quotes and links — `src/style.css`

## Phase 3: User Story 2 - Send a screenshot (Priority: P2)

**Goal** As a developer, I want to paste a visual example and reopen it from its original turn.

**Checkpoint** A valid image-only turn round-trips its bytes. Five images, an oversized image and a combined payload above 8 MiB each start zero turns. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Handle clipboard extraction, removable previews, encoding and transcript viewing — `src/ChatImages.tsx`
- [x] T005 [US2] Validate image data and enforce `shared/chat-images.ts` limits before dispatch — `server/chat-images.ts`
- [x] T006 [US2] Associate image bytes with ordered turn positions and enforce ownership on retrieval — `server/store.ts`

## Phase 4: Regression coverage

- [x] T007 Stream incomplete Markdown blocks in both themes and round-trip a pasted image through its originating chat — `tests/foundation.test.mjs`, `tests/integrations.test.mjs`

## Phase 5: User Story 3 - Follow inline links in chat history (Priority: P1)

**Goal** Open the HTML mockup directly from the original General reply and from newly streamed replies.

**Checkpoint** Each complete reference renders once with the expected accessible label and target. Rendering opens nothing. Click and Enter each open a valid file once without navigating away from chat. (FR-005, FR-006, SC-003)

- [x] T008 [US3] Reproduce the General bug in a temporary project with `docs/mockups/component-picker.html` and the [saved marker format](plan.md#3-follow-inline-links-in-chat-history). Assert that reopening the stored reply shows one `component-picker.html` link and no marker or JSON — `tests/repository-links.test.mjs`
- [x] T009 [US3] Parse complete `visualize` references in agent prose into escaped filename links using the existing repository link policy. Preserve the source, Markdown labels, surrounding punctuation, code examples and inert previews — `src/ChatMessage.tsx`, `src/repository-links.ts`
- [x] T010 [US3] Stream a reference split inside the path and before the closing delimiter. Check the incomplete state, final link, unchanged stored text and reopened history in both themes. Cover adjacent Markdown links, malformed markers followed by valid links, code and unsafe schemes — `tests/foundation.test.mjs`
- [x] T011 [US3] Verify click and Enter with a recording opener in General and feature chat. Compare absolute and project-relative targets, including spaces and `#`. Assert one correct handoff per activation, visible errors for missing or outside files and zero desktop opens for rejected targets or web links — `tests/repository-links.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).

US3 builds on US1 and the [repository link handler](../012-repository-links/plan.md). T008 reproduced the missing link before T009. T010 and T011 cover streaming and activation in the [combined checks](plan.md#verification).
