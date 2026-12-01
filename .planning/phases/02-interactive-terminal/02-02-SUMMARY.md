---
phase: 02-interactive-terminal
plan: 02
subsystem: frontend-dependencies
tags: [npm, lightweight-charts, fancy-canvas, supply-chain, package-gate]

requires:
  - phase: 01
    provides: frontend/ Next.js project with package.json and package-lock.json
provides:
  - "Human-approved, exactly pinned lightweight-charts 5.3.0 (and transitive fancy-canvas 2.1.0) in frontend/package.json and frontend/package-lock.json, nothing installed"
  - "02-02-APPROVAL.md: review material and the recorded answer"
affects: [02-09 sparklines (first consumer, first install), main chart plans]

actuals:
  tokens: 3500
  tasks: 3
  commits: 4
plan_head_before: cc20c0027a97c75cb155be87183f503144c45121
plan_head_after: 1ea53b83195095f02b72fe7ee1f9b6a630866c4c

tech-stack:
  added: [lightweight-charts 5.3.0 (locked, not installed), fancy-canvas 2.1.0 (locked, transitive, not installed)]
  patterns: ["lock resolved outside every checkout with --package-lock-only --ignore-scripts; manifest and lock change only after the approval is committed"]

key-files:
  created:
    - .planning/phases/02-interactive-terminal/02-02-APPROVAL.md
  modified:
    - frontend/package.json
    - frontend/package-lock.json

key-decisions:
  - "lightweight-charts pinned exactly to 5.3.0 (no range), as fixed by 02-UI-SPEC; the 5.2.1 fallback was not requested"
  - "Approval committed before any manifest or lock contained the packages, so no earlier checkout, worktree, image build or merge could install them"

patterns-established:
  - "Package gate: SUS packages are resolved in a scratch dir, reviewed by the user, and locked only after the approval commit"

requirements-completed: [WATCH-05]

duration: 15min
completed: 2026-12-01
status: complete
---

# Phase 2 Plan 02: Chart Library Approval and Lock Summary

**lightweight-charts 5.3.0 and its only dependency fancy-canvas 2.1.0 were reviewed by the user, approved, and locked with hashes (registry.npmjs.org, no install script); nothing was installed.**

## Recorded answer

The user answered the Task 2 checkpoint on 2026-12-01 with: "approved". It is recorded in `02-02-APPROVAL.md` as `Answer: approved by the user on 2026-12-01: "approved"` and covers:

- `Package: lightweight-charts 5.3.0 sha512-w16fu2/FteUkIJdgc9G2tOCKs1fwFSqnqF8+kMgHGv0uGIfcfpEJhziSaQbML1yrkbeg4nQXV3msjmhBzhLNhw==`
- `Package: fancy-canvas 2.1.0 sha512-nifxXJ95JNLFR2NgRV4/MxVP45G9909wJTEKz5fg/TZS20JJZA6hfgRVh/bC9bwl2zBtBNcYPjiBE4njQHVBwQ==`

The legitimacy check had returned `SUS` for both (lightweight-charts: `too-new`, 5.3.0 published 2026-11-10; fancy-canvas: `no-repository`).

## Performance

- **Duration:** about 15 min (Task 1 and the checkpoint stop, then Task 3 after the answer)
- **Completed:** 2026-12-01
- **Tasks:** 3 (Task 2 was the human checkpoint)
- **Files modified:** 3

## Accomplishments

- Resolved the lock in a scratch directory outside the checkout and wrote the review file (hashes, full diff, registry metadata, legitimacy verdicts).
- After the approval commit, locked exactly the approved entries: `package.json` gains `"lightweight-charts": "5.3.0"` (exact), the lock gains `node_modules/lightweight-charts` and `node_modules/fancy-canvas`, plus the root dependency line. No other entry changed (168 to 170 package keys).
- Nothing was installed: `frontend/node_modules` contains neither package, and `npm ci --dry-run --ignore-scripts` accepts the lock.

## Task Commits

1. **Task 1: Resolve outside the checkout, write the review file** - `4e38353` (docs)
2. **Task 2: Human approval checkpoint** - answered "approved"; recorded in `2df118a` (docs)
3. **Task 3: Lock exactly what was approved** - `fa797f3` (chore); the approval commit `2df118a` is older and touches no file under `frontend/`
4. **Review file wording fix** (fancy-canvas maintainers overlap, requested by the coordinator) - `1ea53b8` (docs)

`commits: 4` counts the four commits above (from `cc20c00` to `1ea53b8`); the SUMMARY commit that follows is not included.

## Verification results

All Task 3 commands exit 0:

- `git grep "^Answer: approved" HEAD -- 02-02-APPROVAL.md`: pass
- Version, integrity, host and `hasInstallScript` of both lock entries equal the approved Package lines; the pin is exact: pass
- Lock drift versus d4a6b94: only `node_modules/fancy-canvas` and `node_modules/lightweight-charts` (root dependency line aside): pass
- Linux native packages (`@next/swc-linux-x64-gnu`, `@tailwindcss/oxide-linux-x64-gnu`, `lightningcss-linux-x64-gnu`) still in the lock: pass
- `npm --prefix frontend ci --dry-run --ignore-scripts`: pass (no sync error)
- Neither package in `frontend/node_modules`: pass

Task 1 verification (before the approval): review file had `Answer: pending` and both Package lines, frontend files equal d4a6b94, nothing installed: pass.

## Files Created/Modified

- `.planning/phases/02-interactive-terminal/02-02-APPROVAL.md` - review material, approved Package lines, recorded answer
- `frontend/package.json` - exact dependency `lightweight-charts` 5.3.0
- `frontend/package-lock.json` - hash-carrying entries for lightweight-charts and fancy-canvas

## Decisions Made

- Exact pin 5.3.0, as fixed at planning; 5.2.1 stays an unused fallback.
- The lock was changed only after the approval was committed (T-02-04, T-02-SC, T-02-35 mitigations).

## Deviations from Plan

None - plan executed exactly as written. Two notes:

- The coordinator asked for a wording correction in the review file (fancy-canvas shares the maintainer `tradingview-admin` with lightweight-charts; `smakarov@tradingview.com` is listed on fancy-canvas only). It was made in its own commit `1ea53b8` and does not touch the Package lines or the answer.
- The frontend files use CRLF in the checkout; the diff in the review file was made on LF-normalised copies. Line endings were preserved by npm.

## Issues Encountered

None. A repeated `warning: unable to find all commit-graph files` from git is unrelated to this plan.

## User Setup Required

None - no external service configuration required.

## Next Phase Readiness

- Plan 02-09 (sparklines) can run the first install: `npm --prefix frontend ci --ignore-scripts` on the host.
- The TradingView attribution requirement (Apache-2.0 NOTICE and link) still has to be met by the plan that renders the charts.

## Known Stubs

None.

## Threat Flags

None.

## Self-Check: PASSED

- `02-02-APPROVAL.md`, `frontend/package.json`, `frontend/package-lock.json` exist; commits 4e38353, 2df118a, fa797f3, 1ea53b8 are on this branch.
- Acceptance criteria of Tasks 1 and 3 re-checked after the last commit; all pass.

---
*Phase: 02-interactive-terminal*
*Completed: 2026-12-01*
