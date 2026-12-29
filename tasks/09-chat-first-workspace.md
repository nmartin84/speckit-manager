# Milestone 9 — Chat-first workspace shell

Open a project and see its feature, workflow, conversation and document together. This file is the starting point for the visual uplift. The [live demo](../docs/mockups/mock-live-demo.html) provides the layout and interaction reference. The [review brief](../docs/mockups/mock-live-demo.md) and [product requirements](../SKILL.md) define the behavior behind it.

## Prototype review and implementation order

Open the [1440×900 workspace capture](09-workspace-reference.png) for a stable reference. At 100% zoom the sidebar ends at x=238, the rail ends at y=240, and the chat/document divider sits at x=815. Both pane headers end at y=294. The composer and document review footer end at the viewport bottom, at different heights. On secondary pages the same sidebar frames a centered, roughly 1000px-wide two-column form. The feature settings dialog is a compact 480px surface on a dimmed, blurred workspace.

The most consequential difference is the center pane. The app opens a repository file list and offers chat as an alternate view. The demo opens a conversation beside the specification it discusses, with a shared feature header and workflow above both. Keep file search, creation and project-level artifacts reachable from the document pane.

| Milestone and feature | Current implementation | Uplift and prerequisites |
| --- | --- | --- |
| 9 · Shell and navigation | Three resizable panels, keyboard dividers, narrow-screen controls and persisted themes exist. | Establish the page frame, visual tokens and chat-first layout first. |
| [10 · Features, conversations and chat](10-feature-navigation-and-chat.md) | Scoped conversations support history, native sessions, command preparation and cancellation. | Connect the sidebar to chat, show repository-backed file cards and display live agent activity with expandable history (10.6). |
| [11 · Guided workflow and builder](11-workflow-rail-and-builder.md) | Stage disclosures, evaluator, versioned editor and transition preview exist. | After 9, move these into the feature rail and Workflows page. Connect to the composer in 10. |
| [12 · Documents and review](12-document-workspace-and-review.md) | Disk reads, editing, structured outline, checklist writes, revision diffs, anchored comments and approvals exist. | After 9, build artifact tabs, inline review in the reading view and a persistent review footer. Integrate with 10 and 11. |
| [13 · Onboarding and settings](13-project-setup-and-settings.md) | Registration, environment probes, framework setup previews and agent settings exist across dialogs. Missing-CLI installation and live output are partial. | Build the pages after 9. Installer work can start independently under milestone 2. |
| [14 · Git and working-tree changes](14-git-workspace.md) | Git init, clone, branch lookup and feature branch metadata exist. Status, diffs and management operations need backend integration. | Backend work can start independently. Connect the page after 9 and the Changes tab after 12. |
| [15 · Visual and journey verification](15-visual-and-journey-verification.md) | Browser and release suites exercise behavior. Milestone 8 records platform and native integration gaps. | Capture the demo reference first. Verify each slice as it lands and the combined journey last. |

Milestones 10–13 can proceed independently against the same shell and selected project/feature contract. Cross-pane acceptance needs the corresponding slices. Use the unchecked IDs below and in the linked files to assign work. Keep milestones 1–8 as the record of existing implementation and outstanding integration checks.

## Reference decisions

- The brief names `spec-manager-mockup.html`. The supplied reference is [mock-live-demo.html](../docs/mockups/mock-live-demo.html). Its `S` object shares example transcripts, comments, documents and branch data across selections. Bind production views to scoped IDs and actual capability reports. Omit the design-preview badge and example records.
- The demo hides navigation on small screens, provides only dark colors and has fixed desktop columns. Follow the brief on accessible navigation, light mode, resizing and collapsing. Use the demo's dimensions as the initial desktop layout.
- Several demo controls update immediately or only show a toast. Use the app's explicit workflow publication/assignment, revision approval, setup confirmation and user-initiated execution paths. Treat review comparisons and Git working-tree diffs as separate data sources.
- The demo shows a repository location in Settings. Keep the registered path visible and read-only for this uplift. Relocating a registered workspace would need a separate product decision about existing sessions and file associations.

## Implementation

- [x] **09.1 · Apply the workspace visual system (UI only).** In `src/style.css` and `src/Layout.tsx`, translate the demo's `:root`, `.top`, `.sidebtn`, `.chip` and button rules into shared React styles using the existing Lucide icons. Use the 13px/1.5 Inter/system stack, 23px feature heading, 10–11px labels, monospace paths, 16px line icons, 1px separators and 6–8px corners. Dark anchors are canvas `#101216`, sidebar `#15171c`, documents `#181b21`, line `#2c303a`, text `#e7eaf0` and primary `#a5b6fa` with dark ink. Use green for success, amber for pending review and red for errors, with text or icons. Map equivalent roles into the existing light theme.
- [x] **09.2 · Compose the application shell (UI modification, after 09.1).** Rework `Layout` and `ProjectWorkspace` in `src/main.tsx`. Follow `topBar()`, `workspace()` and `featurehead()`. A 56px top bar carries Workspace, Workflows, Git and Settings with an active underline. The 238px initial sidebar spans the area beneath it. On Workspace, the breadcrumb, feature title/metadata and rail span both content panes above a roughly 48:52 chat/document split. Keep scroll areas independent and footers visible. Secondary pages reuse the top bar and sidebar. Wire destinations to existing functional views as they land, with unavailable actions explained. Use the existing workspace API and theme preference.
- [x] **09.3 · Handle narrow, collapsed and empty states (UI modification, after 09.2).** At the demo's 1120px breakpoint compact labels and spacing, at 880px stack or provide direct pane navigation, and at 600px give the sidebar a reachable trigger. Use the 260px sidebar at 1600px and above as an initial width. Keep pointer and keyboard resizing, recovery of hidden panes and focused content reachable. For an empty workspace show registration. For a registered project without features offer project chat, native files and feature creation or setup according to readiness.
- [x] **09.4 · Choose the feature header and workflow design.** The selected [Minimal stepper](../docs/mockups/minimal-stepper.png) supersedes the [initial mockups](../docs/mockups/feature-badges.html). Use the status treatment below and the connected stages in [11.4–11.5](11-workflow-rail-and-builder.md).
- [x] **09.5 · Highlight the review status.** In `src/main.tsx` and `src/style.css`, use a dot, thin outline and tinted fill around the review status. Show the agent and framework as plain text separated by a muted slash when both are present. Keep the optional branch separate.

## Acceptance checks

- [x] **09.1** Compare header, sidebar selection, primary button, status chip, focus ring and document surface side by side with the dark demo at desktop size. Toggle light mode, reopen the app and verify legible labels and selected states.
- [x] **09.2** Extend [foundation browser checks](../tests/foundation.test.mjs) to open a registered project, reach each delivered destination and return to the same context. At 1440×900 a long document scrolls independently of the conversation and its composer. Open a real document from search and return to chat without closing it.
- [x] **09.3** Exercise keyboard and pointer resizing, collapse/reopen, an empty project and a long feature name at 390, 800, 1024 and 1600px widths. Verify project switching, send and document actions remain reachable without page-wide horizontal scrolling.
- [x] **09.4** The user selected the Minimal stepper for both the header and rail.
- [x] **09.5** Check Draft, pending review and Approved as text, verify the agent and framework follow the selection, and check the layout with and without a branch at 390px and 1440px in both themes.
