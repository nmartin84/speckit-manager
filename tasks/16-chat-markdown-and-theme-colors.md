# Milestone 16 — Markdown and theme colors in chat

Users should be able to read a formatted prompt or agent reply as it arrives and when they reopen a conversation. The [chat transcript](../src/AgentChat.tsx) uses the [message renderer](../src/ChatMessage.tsx) for both speakers in the [conversation workspace](10-feature-navigation-and-chat.md).

## Implementation

- [x] **16.1 · Render Markdown in user prompts and agent replies.** Use the existing `markdown-it` dependency for CommonMark and the GitHub Flavored Markdown extensions for tables, task lists, strikethrough and autolinks. Support headings, paragraphs, line breaks, emphasis, nested lists, blockquotes, thematic breaks, links, images with alt text, inline code, and indented or fenced code blocks. Escape raw HTML, validate link and image destinations, and render task checkboxes as read-only. Keep the original message source in history and apply formatting on display, including during incremental replies.
- [x] **16.2 · Apply the application palette to the transcript.** In the [workspace stylesheet](../src/style.css), use the active theme’s text, secondary text, accent, surface and border tokens for prose, quotes, links, code blocks and tables. Keep links underlined with visible keyboard focus. Preserve the user-message surface, agent speaker row and semantic status colors. Contain wide tables and code blocks within the message and wrap long prose links so the composer stays accessible in narrow panes.

## Acceptance checks

- [x] **16.1** In the [browser tests](../tests/foundation.test.mjs), submit a formatted prompt and stream a fixture reply in chunks that split a code fence and a table row. Verify the final transcript renders semantic elements, preserves code whitespace, and shows the same content after reopening the conversation. Cover a plain-text historical turn, escaped markup, inert raw HTML and a blocked unsafe link. Verify that clicking a task-list item leaves the transcript and project files intact.
- [x] **16.2** Display the same populated conversation in light and dark mode, then switch themes while it is open. Verify that computed message colors follow the active tokens and normal-size text, including code and links, has at least 4.5:1 contrast against its rendered background. At desktop width and 390px mobile width, verify that a wide table and a long code line can be read without scrolling the whole page sideways. Check keyboard focus on a message link and confirm that scrolling up during a reply keeps the reader’s place.
