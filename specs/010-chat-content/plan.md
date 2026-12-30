# Implementation Plan: Markdown messages and image attachments

**Branch** `010-chat-content` · **Date** 2026-12-28 · [Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Summary

Read formatted prompts and streamed replies, follow inline file links and send screenshots alongside or in place of text. Keep composer input separate from rendered transcript content and submit the selected chat's payload.

## Technical Context

- **Runtime** TypeScript on Node.js 24.13+ with a React 19 and Vite web client.
- **Platform** Single-user local host and browser. Windows and Linux verification are tracked independently.
- **Storage** Persist original message text and image bytes in SQLite. Render Markdown and temporary previews in the browser.
- **Dependencies** [Project and feature conversations](../008-conversations/plan.md) · [Native agent execution and permissions](../009-agent-execution/plan.md) · [Repository files](../023-repository-files/plan.md#links-from-chat-and-documents)
- **Boundary** Agents differ in image support. An unsupported request must produce actionable feedback instead of dropping its images.

## Constitution Check

[Project principles IV, V](../../.specify/memory/constitution.md) apply. Keep message rendering inert and bind image access to the originating turn.

## Project Structure

[`src/AgentChat.tsx`](../../src/AgentChat.tsx) · [`src/ChatMessage.tsx`](../../src/ChatMessage.tsx) · [`src/style.css`](../../src/style.css) · [`src/ChatImages.tsx`](../../src/ChatImages.tsx) · [`server/chat-images.ts`](../../server/chat-images.ts) · [`shared/chat-images.ts`](../../shared/chat-images.ts) · [`server/store.ts`](../../server/store.ts)

## Implementation sequence

### 1. Read formatted conversations

Render accumulated text with markdown-it on the client. Recognize checklist markers before inline parsing and constrain tables and code to the message width. Use the shared repository link handler for active local links.

**Traceability** US1 · FR-001, FR-002 · SC-001

### 2. Send a screenshot

Check shared limits in the composer and validate encoded bytes on the server. Store images with the turn, use the adapter's supported representation and return image responses from the scoped images endpoint with no-store caching.

**Traceability** US2 · FR-003, FR-004 · SC-002

### 3. Follow inline links in chat history

The saved General reply contains a `visualize` marker. Before the fix, only a Markdown link to the same HTML file produced an anchor. Reproduce the wire format with this JavaScript string, substituting the disposable project's absolute path for the example path.

```js
const reference = '\uE200visualize\uE202{"path":"C:/Repo/docs/mockups/component-picker.html","mode":"wide"}\uE201'
```

In [ChatMessage](../../src/ChatMessage.tsx), recognize complete markers in agent prose during inline Markdown parsing. Parse the JSON before Markdown can alter path escapes. Use a nonempty local `path` for the destination and its basename for escaped link text. Ignore `mode`. Leave incomplete or invalid input literal, skip code and existing links, and keep the inert preview unchanged. Render from the accumulated source on every update so historical turns need no migration.

Reuse [local link validation](../../src/repository-links.ts) and the [existing activation handler](../../src/main.tsx). Preserve path separators and encode filename characters such as spaces and `#` without double encoding. Resolve chat links from the selected project, independent of the open document. Use the server’s repository file checks and show the result in Repository files.

**Traceability** US3 · FR-005, FR-006 · SC-003

## Verification

Stream incomplete Markdown blocks in both themes and round-trip a pasted image through its originating chat. Compare the streamed and stored General examples with a feature chat and verify the path and contents in Repository files.

[`tests/foundation.test.mjs`](../../tests/foundation.test.mjs) · [`tests/integrations.test.mjs`](../../tests/integrations.test.mjs) · [`tests/repository-links.test.mjs`](../../tests/repository-links.test.mjs)

Build with `npm run build` and run `node --test tests/foundation.test.mjs tests/integrations.test.mjs tests/repository-links.test.mjs`. Browser checks require Chromium. See [test setup and opt-in runs](../../README.md#testing).

## Source notes

[Milestone 10](../../tasks/10-feature-navigation-and-chat.md) · [Milestone 16](../../tasks/16-chat-markdown-and-theme-colors.md)
