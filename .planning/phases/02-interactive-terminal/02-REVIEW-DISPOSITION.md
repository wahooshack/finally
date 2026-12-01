---
phase: 02
review: 02-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: fixed
    title: "Tickers `.` and `..` can be added but never removed"
  - id: WR-02
    severity: warning
    disposition: fixed
    title: "DELETE ignores unknown query parameters (PLAN §8 requires 422)"
  - id: WR-03
    severity: warning
    disposition: deferred
    title: "`PriceChart` series grows past the 1,000-point buffer cap"
  - id: WR-04
    severity: warning
    disposition: fixed
    title: "`LocalOnly` does not validate the port part of `Host`"
  - id: WR-05
    severity: warning
    disposition: fixed
    title: "`header`, `rows`, `session-change` and `watchlist-add` specs race a running fake clock (the known flake is a real defect)"
  - id: WR-06
    severity: warning
    disposition: fixed
    title: "Retry loop can start after unmount (`active === null` matches itself)"
  - id: WR-07
    severity: warning
    disposition: fixed
    title: "`startWatchlist` resets `generation` to 0, so a mutation from an older mount passes the `track` guard"
  - id: IN-01
    severity: info
    disposition: open
    title: "Identical consecutive other-tab announcements are not re-announced"
  - id: IN-02
    severity: info
    disposition: open
    title: "Other-tab message can overwrite this tab's own error message"
  - id: IN-03
    severity: info
    disposition: open
    title: "Non-ASCII letters fold into valid tickers"
  - id: IN-04
    severity: info
    disposition: open
    title: "503 text and the \"never the input\" claim are slightly off"
  - id: IN-05
    severity: info
    disposition: open
    title: "Reconcile calls have no timeout"
  - id: IN-06
    severity: info
    disposition: open
    title: "Sparkline does a full redraw once per second per row at the cap"
  - id: IN-07
    severity: info
    disposition: open
    title: "Small accessibility inaccuracies"
open: 7
total: 14
recorded: 2026-12-01T15:24:23.082Z
---

WR-01, WR-02 and WR-04 were reproduced by the orchestrator (TestClient probe). 

Fixed: WR-01 dd3210d, WR-02 dfd49a2, WR-04 7174c13, WR-05 8e6f644, WR-06 5008fce, WR-07 bcc07ad. WR-01 follows the user decision of 2026-12-01 (require a letter, PLAN.md section 8 amended). Deferred: WR-03 to UI-07 (Phase 6); fix 60f49ae reverted in 1f6260f, it reset the user's pan every second (02-10-PLAN.md decision). IN-01 to IN-07 stay open.
