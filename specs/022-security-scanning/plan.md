# Implementation Plan: Application security scanning

[Specification](spec.md) · [Tasks](tasks.md) · [Catalog](../README.md)

## Scan scope

Add `npm run security` to [package.json](../../package.json). Use a Node runner to collect structured results from two read-only checks. Keep scanning separate from app startup and follow the [local ownership principles](../../.specify/memory/constitution.md).

- Audit the full [npm lockfile](../../package-lock.json) against current advisories, explicitly including development dependencies. Validate the manifest and lockfile agree. Do not apply automatic fixes.
- Run a pinned static analysis tool with JavaScript and TypeScript security rules over [src](../../src), [server](../../server) and [shared](../../shared), including TSX. Verify coverage of each source directory. Document how rule severities map to the common severity levels.

## Decision and reporting

Run both checks even when one fails. Distinguish a scanner reporting findings from a tool failure by validating its output and exit status together. Record the commit and whether local changes are present. Only a clean checkout of the required commit can supply release evidence.

| Result | Condition | Exit |
| --- | --- | --- |
| Incomplete | Either check lacks valid coverage or a finding has unknown severity | 2 |
| Blocked | Both checks completed and at least one High or Critical finding remains | 1 |
| Passed | Both checks completed with zero High and zero Critical findings | 0 |

Publish a concise summary and a sanitized machine-readable report for each run. Preserve known findings when the overall result is incomplete. Link scheduled failures to the report so maintainers can investigate.

## Enforcement and verification

Require the CI check for merges and rerun it on the exact release commit before publication. Schedule a daily default-branch run with current advisory data. Document the required repository settings and recovery steps in [release verification](../../README.md#release-verification).

Use synthetic scanner reports in the [Node test suite](../../tests) to test all three outcomes, including a failed check alongside a known finding. Verify enforcement with a disposable pull request and a release dry run. For the initial real scan, fix blocking findings, run `npm run build` and `npm test`, then repeat the full scan and retain the final report.
