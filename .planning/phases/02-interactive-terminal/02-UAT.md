---
status: testing
phase: 02-interactive-terminal
source: [02-VERIFICATION.md]
started: 2026-12-01T15:29:20.685Z
updated: 2026-12-01T15:29:20.685Z
---

## Current Test

number: 1
name: Open http://localhost:8003 (review container from 02-12) at 1440x900 and 1024x768. Add and remove a ticker by mouse and by keyboard, click rows to change the chart, watch sparklines and the main chart for two minutes, then `docker restart finally-review-02` and read the strip.
expected: |
  Nothing overlaps, wraps or jumps; rows do not move when the restart strip appears; chart and sparklines draw smoothly with the TradingView logo visible; the restart strip reads as the simulator wording and Dismiss works.
awaiting: user response

## Tests

### 1. Open http://localhost:8003 (review container from 02-12) at 1440x900 and 1024x768. Add and remove a ticker by mouse and by keyboard, click rows to change the chart, watch sparklines and the main chart for two minutes, then `docker restart finally-review-02` and read the strip.
expected: Nothing overlaps, wraps or jumps; rows do not move when the restart strip appears; chart and sparklines draw smoothly with the TradingView logo visible; the restart strip reads as the simulator wording and Dismiss works.
result: [pending]

### 2. (02-10 truth, verification: backstop) At 1024x768 select a 10-character ticker, let its quote go stale and drop the connection.
expected: The chart header stays on one line, only the ticker truncates, no overlap with the Reconnecting word, price and Chg % never truncate.
result: [pending]

### 3. (02-11 truth, verification: backstop) At 1024x768 trigger both restart messages (simulator and massive wording) beside Dismiss.
expected: Both fit two lines of the 48px strip, no clipping, watchlist rows do not move.
result: [pending]

### 4. (02-05 D4) With a screen reader, add a ticker.
expected: The status region speaks the added message once, after the row is on screen.
result: [pending]

### 5. (02-08 prohibition) Touch device or touch emulation: tap an unselected row, then the shown remove control.
expected: First tap selects only; the remove control is visible before it can remove anything; its placement over the sparkline end reads well.
result: [pending]

## Summary

total: 5
passed: 0
issues: 0
pending: 5
skipped: 0
blocked: 0

## Gaps
