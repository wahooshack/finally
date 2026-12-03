---
status: testing
phase: 03-trading
source: [03-VERIFICATION.md]
started: 2026-12-03T16:45:00Z
updated: 2026-12-03T16:45:00Z
---

## Current Test

number: 1
name: Walk through trading on the review container at 1440 x 900 and 1024 x 768, including a 70 second stop and start
expected: |
  Trade panel, message region, Positions table, Profit and header values look as in 03-UI-SPEC.md; nothing overlaps, wraps or jumps; stale holdings say so and pause trading while the stream is down; after the restart holdings show Unavailable until prices return, then everything is current again.
awaiting: user response

## Tests

### 1. Walk through trading on the review container at 1440 x 900 and 1024 x 768, including a 70 second stop and start
expected: Open http://localhost:8004 (container finally-review-03). Buy and sell fractional shares by mouse and by keyboard only, use Sell all, remove a held ticker from the watchlist and buy it again, then stop the container for 70 seconds and start it again. Trade panel, message region, Positions table, Profit and header values look as in 03-UI-SPEC.md; nothing overlaps, wraps or jumps; stale holdings say so and pause trading while the stream is down; after the restart holdings show Unavailable until prices return, then everything is current again.
result: [pending]

### 2. Positions table is reachable and usable at 1024 x 768 with three or more holdings
expected: Positions is reachable by scrolling the center column, and its rows, Sell all buttons and sticky header are usable there.
result: [pending]

## Summary

total: 2
passed: 0
issues: 0
pending: 2
skipped: 0
blocked: 0

## Gaps
