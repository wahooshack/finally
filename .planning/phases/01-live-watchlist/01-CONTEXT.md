# Phase 1: Live Watchlist - Context

**Gathered:** 2026-11-29
**Status:** Ready for planning

<domain>
## Phase Boundary

One container starts, creates and seeds the database, and streams simulated prices for the 10 default tickers into the dark terminal. Each row shows source time and quote status; the header shows connection, feed condition and source age separately. Requirements: MKT-01, MKT-03, MKT-04, PLAT-01, PLAT-03, WATCH-01, WATCH-04, UI-02, DEL-01, DEL-03. "Also builds" items are in the ROADMAP entry.

Not in this phase: watchlist editing, sparklines, charts, trading, portfolio API, chat, start/stop scripts.

</domain>

<decisions>
## Implementation Decisions

### Unbuilt panels
- **D-01:** Phase 1 renders the full final grid. The areas for later phases (chart, heatmap, P&L, positions, trade history, trade bar, chat) are framed panels with their titles. Later phases fill panels in place, so the layout does not shift. The mockup the user chose: header on top; watchlist on the left; chart above heatmap + P&L above positions + trades in the middle; AI chat on the right. The mockup did not place the trade bar; the UI contract does. — **Reversibility:** costly — every later UI phase builds into this grid
- **D-02:** Every empty panel shows the same muted line, "Not available yet", from one shared component. Each phase removes its own placeholders.
- **D-03:** The header keeps the total value and cash slots in their final places, as "Total --" and "Cash --", until Phase 3 provides the portfolio API. No hardcoded amount.
- **D-04:** At 1440 x 900 and larger everything fits without page scroll. Below that the chat column starts collapsed and the lower panels scroll, while header and watchlist stay in view. It must work at 1024 x 768.
- **D-05:** The interactive chat collapse control comes with chat in Phase 5. In Phase 1 the collapsed state depends on size only.

### Claude's Discretion
The user was offered these areas and chose not to discuss them:
- Watchlist row (density, source time as clock or age, non-color flash cue, waiting and stale appearance): `/gsd-ui-phase 1`, within PLAN 2, 6 and 10.
- Header status (wording, when reconnecting becomes disconnected, what source age means across 10 tickers, rows while disconnected): `/gsd-ui-phase 1`, within PLAN 2, 6 and 10. Connection, feed and source age stay separate.
- Running it (start commands before Phase 7 scripts, missing `.env`, dev loop, E2E build target C1): research and planning, within PLAN 5, 11 and 12. C3, C4 and C6 likewise.

</decisions>

<canonical_refs>
## Canonical References

**Downstream agents MUST read these before planning or implementing.**

### Contract
- `planning/PLAN.md` — the contract, wins over all other documents; for this phase sections 2, 4, 5, 6, 7, 8, 10, 11, 12
- `.planning/PROJECT.md` — project constraints and key decisions
- `.planning/ROADMAP.md` — Phase 1 entry: success criteria, "Also builds", planning notes; rules for every phase
- `.planning/REQUIREMENTS.md` — the 10 requirements of this phase

### Market data
- `planning/MARKET_DATA_SUMMARY.md` — what the existing core does and what remains
- `planning/MARKET_DATA_DESIGN.md` — implementation guidance with code for clock, quotes, freshness, cache, service, stream and app wiring (sections 3 to 15), tests (18), open questions (20)

### Research
- `.planning/research/SUMMARY.md` — open items C1, C3, C4, C6, A2, A3, A6, A8 for this phase
- `.planning/research/STACK.md` — versions and idioms (SSE, SQLite, Next.js export, Tailwind, Docker)
- `.planning/research/PITFALLS.md` — known traps
- `.planning/research/ARCHITECTURE.md` — backend structure

</canonical_refs>

<code_context>
## Existing Code Insights

### Reusable Assets
- `backend/app/market/`: simulator, Massive client, `PriceCache`, factory and SSE router, with tests in `backend/tests/market/` (101 passed when last run during initialization on 2026-11-29)
- `create_stream_router()` in `backend/app/market/stream.py` already builds its router per call

### Established Patterns
- Frozen dataclass `PriceUpdate`; `PriceCache` guarded by a `Lock` with a version counter; prices stored unrounded
- `PriceUpdate.change` and `change_percent` still round to 4 places, and `PriceCache.update` reads `time.time()` directly; PLAN 6 changes both

### Integration Points
- No FastAPI app, database, frontend, Dockerfile, `.dockerignore` or `.env.example` exists yet
- `.gitignore:17` ignores every `lib/` folder, so `frontend/lib/` would not be committed (verified with `git check-ignore`)
- `.gitignore` does not ignore `db/finally.db`, `frontend/node_modules/` or `frontend/out/` (verified)
- `backend/pyproject.toml` still says `requires-python >=3.12` and ruff `py312`; PLAN requires 3.13

</code_context>

<specifics>
## Specific Ideas

Chosen mockup for wide screens (layout only; sizes belong to the UI contract):

```
+--------------------------------------------+
| FinAlly        * Connected  Feed: healthy  |
+-----------+----------------------+---------+
| WATCHLIST | CHART                | AI CHAT |
| AAPL 190. |  Not available yet   |         |
| GOOGL 175 +----------------------+  Not    |
| MSFT 420. | HEATMAP   | P&L      |  avail- |
| ...       +-----------+----------+  able   |
|           | POSITIONS | TRADES   |  yet    |
+-----------+-----------+----------+---------+
```

</specifics>

<deferred>
## Deferred Ideas

None — discussion stayed within phase scope.

</deferred>

---

*Phase: 1-Live Watchlist*
*Context gathered: 2026-11-29*
