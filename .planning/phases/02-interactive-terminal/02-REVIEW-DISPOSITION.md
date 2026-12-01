---
phase: 02
review: 02-REVIEW.md
titles: json
findings:
  - id: WR-01
    severity: warning
    disposition: open
    title: "Tickers `.` and `..` can be added but never removed"
  - id: WR-02
    severity: warning
    disposition: open
    title: "DELETE ignores unknown query parameters (PLAN §8 requires 422)"
  - id: WR-03
    severity: warning
    disposition: open
    title: "`PriceChart` series grows past the 1,000-point buffer cap"
  - id: WR-04
    severity: warning
    disposition: open
    title: "`LocalOnly` does not validate the port part of `Host`"
  - id: WR-05
    severity: warning
    disposition: open
    title: "`header`, `rows`, `session-change` and `watchlist-add` specs race a running fake clock (the known flake is a real defect)"
  - id: WR-06
    severity: warning
    disposition: open
    title: "Retry loop can start after unmount (`active === null` matches itself)"
  - id: WR-07
    severity: warning
    disposition: open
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
open: 14
total: 14
recorded: 2026-12-01T15:24:23.082Z
---

WR-01, WR-02 and WR-04 were reproduced by the orchestrator (TestClient probe). All findings are open.
