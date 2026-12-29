# Tasks: Open repository links on the desktop

[Specification](spec.md) · [Plan](plan.md) · [Tasks](tasks.md) · [Catalog](../README.md)

Checked items describe existing implementation or regression coverage. Source notes include [Milestone 17](../../tasks/17-open-repository-file-links.md).

## Phase 1: Foundation

- [x] T001 Classify repository references separately from web, email and fragment links — `shared/repository-link.ts`

## Phase 2: User Story 1 - Resolve the intended file (Priority: P1)

**Goal** As a reader, I want relative links to work from chat and nested documents.

**Checkpoint** A root link and a nested relative link reach their respective files while web, email and fragment links make zero desktop requests. (FR-001, FR-002, SC-001)

- [x] T002 [US1] Handle explicit local link activation using the Markdown policy in `src/repository-links.ts` — `src/main.tsx`
- [x] T003 [US1] Resolve href and source against the registered root with consistent containment checks — `server/repository.ts`

## Phase 3: User Story 2 - Use a safe desktop association (Priority: P2)

**Goal** As a developer, I want to open a source file without launching an arbitrary program from a link.

**Checkpoint** Each accepted link makes one desktop handoff. All rejected target classes make zero handoffs. (FR-003, FR-004, SC-002)

- [x] T004 [US2] Implement platform dispatch and handle dangerous associations and launch errors — `server/open-file.ts`
- [x] T005 [US2] Accept project-bound open requests and propagate validated errors — `server/main.ts`

## Phase 4: Regression coverage

- [x] T006 Exercise nested links and host association dispatch with spaces, blocked targets and a missing file — `tests/repository-links.test.mjs`

## Dependencies & Execution Order

Complete the foundation before US1. Use US1 as the first working slice. Verify US2 against its own acceptance scenarios before running the combined regression checks. [Plan and upstream dependencies](plan.md#technical-context).
