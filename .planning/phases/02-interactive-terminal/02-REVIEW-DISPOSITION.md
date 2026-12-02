---
phase: 02
review: 02-REVIEW.md
titles: json
findings:
  - id: IN-01
    severity: info
    disposition: open
    title: "A mutation answer from an older mount can still write its error message into the new mount"
  - id: IN-02
    severity: info
    disposition: open
    title: "Rows added before the WR-01 fix are still unremovable"
open: 2
total: 2
recorded: 2026-12-01T22:50:00.000Z
---

Ledger for the incremental re-review of 2026-12-01T22:45Z (base 3ed8f91), which confirmed WR-01, WR-02 and WR-04 to WR-07 fixed and WR-03 deferred to UI-07 (Phase 6). The re-review reuses the IDs IN-01 and IN-02 for new findings, so this ledger was rewritten rather than merged by ID. The prior ledger (WR-01 to WR-07, IN-01 to IN-07 of the first review) is at commit 84d41d4.

IN-01 and IN-02 stay open. Both are info only: IN-01 needs a second mount (dev, HMR, tests), and IN-02 needs a database persisted by a pre-WR-01 build that holds a dots-only row.
