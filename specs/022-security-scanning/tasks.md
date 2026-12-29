# Tasks: Application security scanning

[Specification](spec.md) · [Plan](plan.md) · [Catalog](../README.md)

## User Story 1 - Check a revision

- [x] T001 Add `npm run security` in `package.json` and a Node runner that verifies lockfile consistency and audits all direct and transitive runtime and development dependencies.
- [x] T002 Configure a pinned static analyzer for `src/`, `server/` and `shared/`. Verify source coverage and document the severity mapping.
- [x] T003 Combine both results, implement the three exit statuses in the plan and emit sanitized summaries and reports with revision, time, tool versions, counts and remediation details.
- [x] T004 Add `tests/security.test.mjs` with clean, lower-severity, High, Critical, mixed and no-fix fixtures. Test missing, skipped, malformed, unknown-severity and unavailable-scanner cases. Verify report redaction and preservation of partial findings.

## User Story 2 - Resolve findings and verify a release

- [ ] T005 Run the command in CI for pull requests, default-branch updates, daily scans and release candidates. Require passing checks before merge and publication. Surface scheduled failures to maintainers.
- [x] T006 Document local setup, CI requirements, report interpretation, remediation and rescan steps in `README.md`. Include the procedure for an incomplete scan or an advisory without a patch.
- [ ] T007 Verify local and CI results agree. Exercise blocked, incomplete and passing runs on a disposable pull request and release dry run. Confirm an earlier pass cannot authorize a different revision and a scheduled failure reaches maintainers.
- [x] T008 Scan Spec Manager, resolve every High and Critical finding, run `npm run build` and `npm test`, then rescan. Attach the complete report showing zero High and zero Critical findings for the candidate commit before checking off this task.

## Verification

- **T005** — The [workflow](../../.github/workflows/security.yml) passed actionlint 1.7.12. Enabling the required check, tag rules and release environment in GitHub remains open. See [release verification](../../README.md#release-verification).
- **T007** — A disposable local checkout passed on the candidate, blocked an intentional Critical code finding and returned incomplete for a different required SHA. An unreachable advisory service preserved the code finding. Local shell tests with a stubbed GitHub CLI rejected a skipped scan, missing evidence, a stale attempt and a changed tag target. The alert included the report link. A hosted PR, release dry run and notification delivery still need verification.
- **T008** — The original scan blocked Vite 7.3.6 (Critical) and source-map-js 1.2.1 (High). Updated them to 7.3.8 and 1.3.0 respectively. Clean local candidate `a8f6518c42961ecab9f5aaf2e5a694a115bd58f4` built successfully and passed 91 tests with 21 skipped using the installed Chromium headless shell. The [complete post-test report](candidate-report.json) covers 179 locked packages and 78 source files. It records 0 Critical, 0 High, 19 Moderate and 170 Low findings. Any subsequent revision requires its own fresh scan.
