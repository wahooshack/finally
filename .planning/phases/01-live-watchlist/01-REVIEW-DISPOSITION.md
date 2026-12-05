---
phase: 01
review: 01-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "Negative secret check in the smoke script can pass when it should fail"
  - id: WR-02
    severity: warning
    disposition: open
    title: "`curl | grep -qi` at line 68 repeats the defect already fixed at line 78"
  - id: WR-03
    severity: warning
    disposition: open
    title: "The EXIT trap deletes the container and volume that the pre-flight guard says it will not touch"
  - id: WR-04
    severity: warning
    disposition: open
    title: "Simulator re-add gives an unknown ticker a new random seed while the baseline is retained"
  - id: IN-01
    severity: info
    disposition: open
    title: "A wrong method on a real API path answers 404 \"not found\" instead of 405"
  - id: IN-02
    severity: info
    disposition: open
    title: "Re-exports with no consumer kept for \"importability\" (necessity: phantom requirement)"
  - id: IN-03
    severity: info
    disposition: open
    title: "E2E config needs an installed Google Chrome, which neither README nor the stack document mention"
  - id: IN-04
    severity: info
    disposition: open
    title: "`date +%s%N` in the smoke script is GNU-only"
open: 8
total: 8
recorded: 2026-11-30T06:50:34.654Z
---

# Phase 01: Code Review Disposition

| Finding | Severity | Disposition | Source |
|---------|----------|-------------|--------|
| WR-01 | warning | open | - |
| WR-02 | warning | open | - |
| WR-03 | warning | open | - |
| WR-04 | warning | open | - |
| IN-01 | info | open | - |
| IN-02 | info | open | - |
| IN-03 | info | open | - |
| IN-04 | info | open | - |

Dispositions: `open` (recorded, not yet triaged), `fixed`, `skipped`, `deferred`.
Set `deferred` by hand and put the reason in the Source cell; both are preserved. A `|` in the reason is kept as prose and escaped on the next run.
Re-running the gate keeps every row it can. A row the current review no longer reports is kept and its Source cell flagged, so a finding does not leave this record silently. ONE exception: when a finding id is REUSED by a different finding, the earlier decision cannot keep a row — the id is taken — and it is dropped. A RECORDED decision (anything but `open`) is named on the console when that happens; a row still at `open` is replaced silently, because `open` records no decision to lose.
