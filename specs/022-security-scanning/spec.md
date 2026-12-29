# Feature Specification: Application security scanning

**Feature Branch** `022-security-scanning` · **Created** 2026-12-29 · **Status** Draft

[Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Overview

Require a complete security scan of Spec Manager before merge or release. The exact revision under review must have **zero High and zero Critical findings** across application code and dependencies. This check covers Spec Manager itself. Projects opened in the app and local profile data stay outside the scan.

## User Scenarios & Testing

### User Story 1 - Check a revision (Priority: P1)

As a maintainer, I want to run the same security checks locally and in continuous integration (CI) so I can reproduce a failure before merging.

1. **Given** complete scans with only lower-severity findings, **when** I review the result, **then** the check passes and lists those findings by severity.
2. **Given** a High finding in a transitive development dependency or a Critical finding in server code, **when** the check runs, **then** either finding alone blocks the revision, even if it predates the change.
3. **Given** a missing report, unavailable advisory service or failed scanner, **when** the check finishes, **then** it reports incomplete coverage, identifies the failed step and blocks approval.

### User Story 2 - Resolve findings and verify a release (Priority: P1)

As a release owner, I want evidence that fixes cleared all blocking findings on the revision I plan to ship.

1. **Given** a new advisory affecting an unchanged dependency, **when** the scheduled scan detects it, **then** maintainers receive a failing result with the affected package, version and advisory.
2. **Given** a fix for one of two blocking findings, **when** I rerun the scans, **then** the remaining finding still blocks release, even if no patch is available.
3. **Given** an earlier passing run, **when** I prepare a release, **then** a fresh scan of the release revision must pass before publication.

## Functional Requirements

- **FR-001** Scan the full client, server and shared application source and all direct and transitive runtime and development dependencies resolved by the root lockfile.
- **FR-002** Provide one local command. Run the same checks on every pull request, on updates to the default branch, daily on that branch and before each release.
- **FR-003** Require complete results from both scans. Block merge and release for any High or Critical finding, including existing findings and those without a fix. Never exclude findings through a baseline or silent suppression.
- **FR-004** Treat failed, skipped, missing, malformed or unclassifiable results as incomplete. Both blocked and incomplete runs must return a nonzero exit status. Keep any available findings visible.
- **FR-005** Report the revision, scan time, tool versions, completion status and counts by severity. Include a rule or advisory ID, affected file and line or package and version, and remediation guidance when available. Exclude credentials, source excerpts and local profile data from reports.
- **FR-006** Require a full rescan after remediation. A prior passing report cannot replace a new required run.

## Success Criteria

- **SC-001** Local and CI checks agree on test cases for clean, lower-severity only, High only, Critical only, mixed and incomplete results.
- **SC-002** A failed or skipped required check prevents merge and release. A scheduled run reports newly disclosed issues without requiring a code change.
- **SC-003** The first release candidate and every subsequent candidate have a fresh, complete report for their exact commit showing High = 0 and Critical = 0 before publication.
