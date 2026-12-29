# Feature Specification: Skills Library and package editor

**Feature Branch** `018-skills-library` · **Created** 2026-12-28 · **Status** Implemented

**Input** [Milestone 18](../../tasks/18-skills-management.md)

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Build a searchable collection of reusable skills from complete packages and edit revisions independently of installation.

## User Scenarios & Testing

### User Story 1 - Import and browse packages (Priority: P1)

As a skill author, I want to inspect and organize packages before assigning them to projects.

**Why this priority** A usable library must work before the first project is registered.

**Independent Test** Inspect the same skill from a Git commit, directory and ZIP before any project exists. Compare file manifests and native locations.

#### Acceptance Scenarios

1. **Given** no registered projects, **When** I open Skills, **Then** I can search, filter and import a package.
2. **Given** a source with multiple skills, **When** I choose one package, **Then** only that tree and its provenance are published.

### User Story 2 - Author a revision (Priority: P2)

As a skill author, I want to edit instructions and supporting assets together.

**Why this priority** Instructions may depend on scripts, binary assets or unknown metadata that must survive edits.

**Independent Test** Edit one Markdown file while another editor holds the old revision. Compare asset bytes and attempt the older save.

#### Acceptance Scenarios

1. **Given** a package with a binary asset, **When** I change only SKILL.md, **Then** the new revision preserves the asset and old revision.
2. **Given** a second editor who already saved, **When** I submit an older draft, **Then** the stale save is rejected.

### Edge Cases

Treat imported content as inert data. Reject unsafe paths, links, conflicting entries and invalid package metadata before publishing any revision.

## Requirements

### Functional Requirements

- **FR-001** The system MUST support a local directory, ZIP, local Git repository or public GitHub HTTPS source with package selection and Git ref tracking.
- **FR-002** The system MUST show searchable entries, categories, compatibility, revision trees and source updates and preview dependencies before removing a library entry.
- **FR-003** The system MUST create and edit complete package trees with Markdown preview, frontmatter, folders, scripts and binary assets while retaining untouched bytes.
- **FR-004** The system MUST require the expected revision on edits and retain source history without automatically updating installed copies.

### Key Entities

- **Package** — identity, category, availability and optional project restriction.
- **Revision** — source provenance, manifest, metadata, directories and immutable file bytes.

## Success Criteria

### Measurable Outcomes

- **SC-001** Importing identical content from directory, ZIP and Git yields matching file bytes with zero writes to native agent roots.
- **SC-002** A single instructions edit changes exactly one file digest and a concurrent stale edit publishes zero extra revisions.
