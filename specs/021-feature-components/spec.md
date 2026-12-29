# Feature Specification: Group features by component

**Feature Branch** `021-feature-components` · **Created** 2026-12-28 · **Status** Implemented

[Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Organize features by the areas of a project they affect. A skill picker, for example, can belong to both UI and Skills. A developer looking through either component can find the same feature and open its existing workspace.

## User Scenarios & Testing

### User Story 1 - Assign components (Priority: P1)

As a project maintainer, I want to add and reuse component names without changing the native specification.

1. **Given** an unassigned feature, **when** I save `UI, Skills` in Feature details, **then** it appears in both groups and remains there after a restart.
2. **Given** a project with UI, **when** I enter `ui` on another feature, **then** both features appear under UI.
3. **Given** a feature with two components, **when** I remove one and save, **then** the other remains. Clearing the field removes both assignments.
4. **Given** an open feature, **when** I use the picker beside its title to check, uncheck or create a component, **then** the title and sidebar reflect the saved change and my chat draft stays open.
5. **Given** a failed save, **when** the picker reports the error, **then** the saved assignments remain visible and I can retry without retyping my search.

### User Story 2 - Find related features (Priority: P1)

As a developer, I want to narrow the feature list while keeping my current work open.

1. **Given** two UI features and one unassigned feature, **when** I select UI, **then** the list shows the two matching features once each.
2. **When** I select Others, **then** only the unassigned feature appears. All components restores the grouped list.
3. **When** the last match loses its assignment, **then** the filter resets and the full list is visible.

## Functional Requirements

- **FR-001** Store zero or more component names per feature and project in local metadata. Treat missing assignments as empty.
- **FR-002** Trim names, ignore case when matching and reuse the spelling already in the project. Allow up to 24 names per feature and 48 characters per name. Commas separate names.
- **FR-003** Group features by component by default across the project's frameworks. Show counts and collapsible groups in alphabetical order, followed by Others for unassigned features. Keep project chat and the optional component filter available.
- **FR-004** Changing the filter must preserve the open feature, conversation, document and unsaved work.
- **FR-005** Show the compact picker beside the feature title. Display assigned names or **Add component**, support search and creation, show counts, and save each selection independently of the other feature details. Hide the picker in project chat.

## Success Criteria

- **SC-001** Saving `UI, Skills, ui` produces two assignments across a restart. No repository file changes.
- **SC-002** A feature assigned to two components appears once under each filter. Changing filters causes zero workspace switches.
