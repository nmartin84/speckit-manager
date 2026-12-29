# Feature Specification: Open repository links on the desktop

**Feature Branch** `012-repository-links` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 17](../../tasks/17-open-repository-file-links.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Open files referenced in chat or a document preview with the repository host's default desktop application.

## User Scenarios & Testing

### User Story 1 - Resolve the intended file (Priority: P1)

As a reader, I want relative links to work from chat and nested documents.

**Why this priority** The same filename can exist under several directories.

**Independent Test** Link a filename containing spaces from a project chat and a nested document. Compare the targets using a recording desktop opener.

#### Acceptance Scenarios

1. **Given** a chat link with an encoded space, **When** I activate it, **Then** the filename resolves from the project root.
2. **Given** a nested document linking to a sibling, **When** I activate the link by keyboard, **Then** the sibling resolves from the document directory.

### User Story 2 - Use a safe desktop association (Priority: P2)

As a developer, I want to open a source file without launching an arbitrary program from a link.

**Why this priority** A repository can contain unsafe destinations or launchers.

**Independent Test** Use a test opener to record calls for a source file, directory, executable and redirected path.

#### Acceptance Scenarios

1. **Given** a contained regular file, **When** I follow its link, **Then** the host hands it to the default application.
2. **Given** a directory, linked escape or executable, **When** I activate the link, **Then** an error appears without opening it.

### Edge Cases

In LAN mode the file opens on the machine running Spec Manager. A missing desktop association must yield a visible error.

## Requirements

### Functional Requirements

- **FR-001** The system MUST handle repository-root, document-relative and contained absolute local paths, encoded filenames and line references.
- **FR-002** The system MUST leave web, mail and same-page navigation to the browser and require explicit activation before requesting a desktop open.
- **FR-003** The system MUST reject malformed, missing, outside, non-regular and disallowed runnable targets before launching anything.
- **FR-004** The system MUST use the host association on Windows, macOS or Linux and report unsupported platforms and launch failures.

### Key Entities

- **Link** — original destination plus optional source document.
- **Resolved target** — contained regular file on the registered project host.

## Success Criteria

### Measurable Outcomes

- **SC-001** A root link and a nested relative link reach their respective files while web, email and fragment links make zero desktop requests.
- **SC-002** Each accepted link makes one desktop handoff. All rejected target classes make zero handoffs.
