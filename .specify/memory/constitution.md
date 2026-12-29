# Spec Manager Constitution

This document summarizes the existing project principles in [SKILL.md](../../SKILL.md) and the operating model in the [README](../../README.md). It records the baseline used by the [feature catalog](../../specs/README.md).

## Core principles

### I. Local ownership

Run against the selected project on the host. Repository files are authoritative for specifications, plans, tasks and contracts. Keep application metadata, conversations and review history in the selected local profile. Bind to loopback by default.

### II. Native integrations

Keep framework discovery and workflow logic separate from agent execution. Use installed tools, native formats and observed capabilities. Explain missing or unsupported operations and keep unaffected work available.

### III. Explicit user decisions

Preparing a workflow request must leave it editable until submission. Default agent access to read-only. Require the relevant user decision before applying setup plans, granting native permissions, changing reviewed assignments or performing risky Git actions. Tie approval to the state the user saw.

### IV. Integrity and recovery

Validate project ownership, paths and revisions at the operation boundary. Protect unsaved drafts, serialize competing project writes and retain recoverable history after interruptions. Keep credentials and raw tool payloads out of persisted activity.

### V. Usable and verifiable journeys

Keep conversation and repository evidence accessible together. Support keyboard use, narrow layouts and both themes. Verify behavior against disposable projects and distinguish protocol fixtures from live, signed-in integration results.

## Governance

Use these principles when reviewing feature plans and changes. When an established project decision changes, update this baseline and the affected specifications together. The original milestones retain historical test evidence and outstanding checks.

**Version** 1.0.0 · **Baseline recorded** 2026-12-28
