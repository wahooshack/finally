---
phase: 261203-wmb-audit-f-7-split-watchlist-sync-ts-by-con
plan: 01
type: execute
wave: 1
depends_on: []
files_modified:
  - frontend/lib/watchlist-store.ts
  - frontend/lib/watchlist-selection.ts
  - frontend/lib/watchlist-load.ts
  - frontend/lib/watchlist-mutations.ts
  - frontend/lib/watchlist-sync.ts
autonomous: true
requirements: [WATCH-02, WATCH-03, WATCH-06, UI-03, UI-04]

estimate:
  tokens: 45000
  raw_tokens: 45000
  tasks: 3
  confidence: low

must_haves:
  truths:
    - "Every name frontend/lib/watchlist-sync.ts exports today (watchlistStore, WatchlistState, isDisplayed, startWatchlist, refetch, restartWatchlist, onStateVersion, clearMessage, select, addTicker, removeTicker) is still importable from ./watchlist-sync, so no component, portfolio-sync.ts, stream-client.ts or watchlist-sync.test.ts changes"
    - "The five mutable variables active, retryTimer, waiting, highestSeen and inFlight are declared exactly once, in frontend/lib/watchlist-load.ts, and are never exported; other modules reach them only through hold, track and refetch"
    - "The four new modules have no import cycle: store <- selection <- load <- mutations, and none of them imports the facade"
    - "frontend/lib/watchlist-sync.ts holds only re-exports; no function, let or const is defined in it"
    - "Behavior is unchanged: the unit suite still reports 18 files and 379 tests passing, typecheck and next build pass, and the watchlist, tab-sync, restart, chart and held E2E specs pass"
  artifacts:
    - path: frontend/lib/watchlist-store.ts
      provides: "WatchlistState, INITIAL, watchlistStore, patch, isDisplayed"
      contains: "export const watchlistStore"
    - path: frontend/lib/watchlist-selection.ts
      provides: "select and reconcileSelection"
      contains: "export function reconcileSelection"
    - path: frontend/lib/watchlist-load.ts
      provides: "sole owner of the mutable state; GET, retry loop, version tracking, start/refetch/restart/onStateVersion, hold and track"
      contains: "let inFlight"
    - path: frontend/lib/watchlist-mutations.ts
      provides: "addTicker, removeTicker, clearMessage and their request plumbing"
      contains: "export async function addTicker"
    - path: frontend/lib/watchlist-sync.ts
      provides: "public facade re-exporting the 11 existing names"
  key_links:
    - from: frontend/lib/watchlist-sync.ts
      to: frontend/lib/watchlist-load.ts
      via: "re-export of startWatchlist, refetch, restartWatchlist, onStateVersion"
      pattern: "from \"./watchlist-load\""
    - from: frontend/lib/watchlist-mutations.ts
      to: frontend/lib/watchlist-load.ts
      via: "hold, track, refetch and API imported, so mutations touch the shared state only through the owner"
      pattern: "from \"./watchlist-load\""
    - from: frontend/lib/watchlist-load.ts
      to: frontend/lib/watchlist-selection.ts
      via: "startWatchlist subscribes heldStore to reconcileSelection"
      pattern: "heldStore.subscribe\\(reconcileSelection\\)"
    - from: frontend/lib/stream-client.ts
      to: frontend/lib/watchlist-sync.ts
      via: "unchanged import of isDisplayed, onStateVersion, restartWatchlist through the facade"
      pattern: "from \"./watchlist-sync\""
---

<objective>
Audit F-7: split `frontend/lib/watchlist-sync.ts` (324 lines) by concern into four short modules with NO behavior change, before Phases 4-6 add history, trades and chat sync.

Purpose: the user's "short modules" rule, and a clear home for each concern (store, selection, load/retry/version, add/remove mutations) so later sync work does not grow one file.
Output: `watchlist-store.ts`, `watchlist-selection.ts`, `watchlist-load.ts`, `watchlist-mutations.ts`, and `watchlist-sync.ts` reduced to a re-export facade.

Two decisions, both recorded in the SUMMARY:

1. Re-export from `watchlist-sync.ts` instead of rewriting imports. Why it is the simpler option: 12 files import from it today (10 components, `portfolio-sync.ts`, `stream-client.ts`) plus the test file. A facade leaves all of them byte-identical, so the diff is only moved code plus a ten-line facade, and `git diff --color-moved` shows pure moves. Rewriting imports would edit 12 files and split the imports of `AddForm.tsx` and `WatchlistPanel.tsx` across three modules for no runtime gain. It also makes `<feature>-sync.ts` the entry point that the history, trades and chat sync modules in later phases can copy.
2. Keep `watchlist-sync.test.ts` as one file, unchanged. Splitting it is not mechanical. (a) Its harness reassigns module-level `let` bindings (`replies` and `log` in `beforeEach`, and `stop = startWatchlist()` inside tests at lines 605 and 624), and code that imports a shared harness module cannot assign to those bindings, so the harness would have to be rewritten rather than moved. (b) Its describe blocks cross the new module boundaries: "selection", "held tickers", "restart" and "changes from another tab" each drive mutations and GETs together. Because of the facade, its imports need no change either, and its 60 tests now prove the moved code through the same public surface.
</objective>

<execution_context>
@D:/projects/finally/.claude/gsd-core/workflows/execute-plan.md
@D:/projects/finally/.claude/gsd-core/templates/summary.md
</execution_context>

<context>
@.planning/STATE.md
@frontend/lib/watchlist-sync.ts
@frontend/lib/watchlist-state.ts
@frontend/lib/portfolio-sync.ts

Facts the executor can rely on (checked at planning time, HEAD 02c003f):
- Importers of watchlist-sync: AddForm (addTicker, clearMessage, watchlistStore), ChartPanel, Header, MessageLine, PositionsPanel, RestartStrip, TradePanel (watchlistStore), PositionRow and WatchlistRow (select), WatchlistPanel (removeTicker, startWatchlist, watchlistStore), `lib/portfolio-sync.ts` (isDisplayed, refetch), `lib/stream-client.ts` (isDisplayed, onStateVersion, restartWatchlist), `lib/watchlist-sync.test.ts` (addTicker, onStateVersion, refetch, removeTicker, restartWatchlist, select, startWatchlist, watchlistStore). `WatchlistState` is exported but has no importer; keep exporting it so the public names are unchanged.
- `tsconfig.json` has `isolatedModules: true`: a type re-export must carry the `type` modifier (inline `type WatchlistState` inside the export list).
- Baseline: `npm --prefix frontend test` reports `Test Files  18 passed (18)` and `Tests  379 passed (379)`; `watchlist-sync.test.ts` has 60 tests.
- Imports in this codebase are one statement per module, sorted by module path; names inside braces are sorted.
- `hold()` captures the current map (`const mine = inFlight`) and `startWatchlist()` replaces it (`inFlight = new Map()`); an ES module importer cannot assign to an imported binding. That is why every variable stays with the functions that reassign it, in `watchlist-load.ts`, and other modules call functions instead of reading the variables.
- A docs-only task is editing `planning/` and `.planning/` concurrently. Touch nothing there except this quick directory. `test/run-local.sh` rebuilds the git-ignored `backend/static/`; that is expected. Do not edit `backend/`.
</context>

<tasks>

<task type="tracer">
  <name>Task 1: Extract watchlist-store.ts and watchlist-selection.ts behind the watchlist-sync facade</name>
  <files>frontend/lib/watchlist-store.ts, frontend/lib/watchlist-selection.ts, frontend/lib/watchlist-sync.ts</files>
  <action>
Thinnest end-to-end slice of the facade approach: move two concerns out, keep every importer unchanged, and prove the unit suite, typecheck and Next bundling all resolve the re-exports. Move code verbatim, with its docstrings and comments. Do not rename, reorder statements inside a function or change any logic.

Create `frontend/lib/watchlist-store.ts` with a one-line module docstring ("The watchlist store: its state shape, the store itself and the display rule."). Move these into it from `watchlist-sync.ts`, in their current order: the `WatchlistState` interface (exported), `INITIAL` (now exported, because the load code resets to it), `watchlistStore` with its docstring, `isDisplayed` with its docstring, and `patch` (now exported). Imports: `createStore` and `heldStore` from `./market-store`; `keepBuffer` from `./series`; `type ListState` and `type Message` from `./watchlist-state`.

Create `frontend/lib/watchlist-selection.ts` with a one-line module docstring ("Which ticker the chart shows."). Move `reconcileSelection` (now exported, keeping its docstring) and `select` into it. Imports: `heldStore` from `./market-store`; `pruneSeries` from `./series`; `chartSwitchAnnouncement` and `resolveSelection` from `./watchlist-state`; `isDisplayed`, `patch` and `watchlistStore` from `./watchlist-store`.

In `frontend/lib/watchlist-sync.ts`: delete the moved definitions. Import what the remaining code uses (`INITIAL`, `isDisplayed`, `patch`, `watchlistStore` from `./watchlist-store`; `reconcileSelection` from `./watchlist-selection`). Add re-export statements for `isDisplayed`, `watchlistStore` and `type WatchlistState` from `./watchlist-store`, and for `select` from `./watchlist-selection`. Drop imports that are now unused (`createStore`, `keepBuffer`, `chartSwitchAnnouncement`, `type ListState`, `type Message`). Leave the five mutable variables and all other functions where they are for now.

Commit: `refactor(261203-wmb): move the watchlist store and selection out of watchlist-sync`.
  </action>
  <verify>
    <automated>npm --prefix frontend test 2>&1 | grep -cE 'Tests +379 passed \(379\)|Test Files +18 passed \(18\)' # [HEAD=2 EXPECT==2 GUARD MUTATION: skip or delete any test in frontend/lib/watchlist-sync.test.ts] invariant: the count must not change</automated>
    <automated>npm --prefix frontend run typecheck</automated>
    <automated>npm --prefix frontend run build</automated>
    <automated>grep -c 'export const watchlistStore' frontend/lib/watchlist-store.ts # [HEAD=error:2 EXPECT==1]</automated>
    <automated>grep -c 'export function reconcileSelection' frontend/lib/watchlist-selection.ts # [HEAD=error:2 EXPECT==1]</automated>
    <automated>files=$(git diff --name-only 02c003f -- frontend) && printf '%s' "$files" | grep -vcE '^frontend/lib/watchlist-(store|selection|load|mutations|sync)\.ts$' # [HEAD=0 EXPECT==0 GUARD MUTATION: edit the import line of frontend/components/AddForm.tsx] invariant: no importer or test edit</automated>
  </verify>
  <done>Both modules exist. Every importer and the test file are unchanged. The suite still reports 18 files and 379 tests passing, and typecheck and `next build` pass. The commit is made.</done>
</task>

<task type="auto">
  <name>Task 2: Move the load/retry/version part and all mutable state to watchlist-load.ts</name>
  <files>frontend/lib/watchlist-load.ts, frontend/lib/watchlist-sync.ts</files>
  <action>
Create `frontend/lib/watchlist-load.ts` with a one-line module docstring ("Loads the watchlist: one GET at a time, the retry loop, version tracking and the work that waits for a list; sole owner of this sync's mutable state."). Move these into it verbatim from `watchlist-sync.ts`, with their docstrings and comments, in this order: `RETRY_MS`; `API` (now exported, because the mutations build their URLs from it); the five variables `active`, `retryTimer`, `waiting`, `highestSeen`, `inFlight` with their comments; `hold` (now exported); `ensureRetry`; `settleWaiting`; `get`; `startWatchlist`; `refetch`; `restartWatchlist`; `onStateVersion`; and `track` (now exported, keeping its docstring). Do not export any of the five variables. Mutations reach them only through `hold`, `track` and `refetch`, so the state keeps one owner.

Imports for `watchlist-load.ts`: `heldStore`, `quotesStore` and `seedQuotes` from `./market-store`; `pruneSeries` from `./series`; `type WatchlistResponse` from `./types`; `otherTabChange`, `reduceList`, `resolveSelection`, `settle`, `shouldRefetch` and `type Pending` from `./watchlist-state`; `reconcileSelection` from `./watchlist-selection`; `INITIAL`, `isDisplayed` and `watchlistStore` from `./watchlist-store`. It must not import the mutations or the facade.

In `frontend/lib/watchlist-sync.ts`: what remains is `clearMessage`, `attempt`, `send`, `addTicker`, `afterAdd`, `removeTicker` and `afterRemove`. Import `API`, `hold`, `refetch` and `track` from `./watchlist-load` for them. Add a re-export of `onStateVersion`, `refetch`, `restartWatchlist` and `startWatchlist` from `./watchlist-load`. Drop imports that are now unused (for example `quotesStore`, `seedQuotes`, `pruneSeries`, `WatchlistResponse`, `INITIAL`, `isDisplayed` as a local import, `reconcileSelection`, and the state helpers only `get` used). Keep the re-exports from Task 1.

Commit: `refactor(261203-wmb): move watchlist loading and its state to watchlist-load`.
  </action>
  <verify>
    <automated>npm --prefix frontend test 2>&1 | grep -cE 'Tests +379 passed \(379\)|Test Files +18 passed \(18\)' # [HEAD=2 EXPECT==2 GUARD MUTATION: skip or delete any test in frontend/lib/watchlist-sync.test.ts] invariant: the count must not change</automated>
    <automated>npm --prefix frontend run typecheck</automated>
    <automated>grep -cE '^let (active|retryTimer|waiting|highestSeen|inFlight)\b' frontend/lib/watchlist-load.ts # [HEAD=error:2 EXPECT==5]</automated>
    <automated>grep -cE '^let (active|retryTimer|waiting|highestSeen|inFlight)\b' frontend/lib/watchlist-sync.ts # [HEAD=5 EXPECT==0]</automated>
    <automated>cat frontend/lib/watchlist-*.ts | grep -cE '^(export )?let (active|retryTimer|waiting|highestSeen|inFlight)\b' # [HEAD=5 EXPECT==5 GUARD MUTATION: declare a second inFlight map in frontend/lib/watchlist-mutations.ts] invariant: one declaration each, none exported, across all watchlist modules</automated>
  </verify>
  <done>`watchlist-load.ts` declares the five variables once and exports none of them. `watchlist-sync.ts` holds only the mutations plus re-exports. The suite still reports 18 files and 379 tests passing, and typecheck passes. The commit is made.</done>
</task>

<task type="auto">
  <name>Task 3: Move the mutations to watchlist-mutations.ts, leave watchlist-sync.ts as re-exports only, run the E2E regression</name>
  <files>frontend/lib/watchlist-mutations.ts, frontend/lib/watchlist-sync.ts</files>
  <precondition>nothing listens on ports 8010 and 8011 (the local and fixture uvicorn servers of test/run-local.sh)</precondition>
  <action>
Create `frontend/lib/watchlist-mutations.ts` with a one-line module docstring ("Add and remove: one request ID per action, the mutation message, and the deferred work queued through the loader."). Move these into it verbatim, with their docstrings, in their current order: `clearMessage`, `attempt`, `send`, `addTicker`, `afterAdd`, `removeTicker`, `afterRemove`. The docstrings of `afterAdd` and `afterRemove` explain why `release()` runs after them (the ticker stays this tab's own change until its pending entry exists). Keep that call order exactly. Imports: `heldStore` from `./market-store`; `withOneRetry` from `./request`; `normalizeTicker` and `tickerError` from `./ticker`; `outcomeMessage`, `removedAnnouncement` and `type Outcome` from `./watchlist-state`; `API`, `hold`, `refetch` and `track` from `./watchlist-load`; `patch` and `watchlistStore` from `./watchlist-store`.

Rewrite `frontend/lib/watchlist-sync.ts` as the facade. It has a short docstring: it is the public entry point of the watchlist sync; components and the other sync modules import from it, and the code lives in watchlist-store, watchlist-selection, watchlist-load and watchlist-mutations. Then come four re-export statements (store, selection, load, mutations) that together export exactly the 11 names it exports today: `watchlistStore`, `type WatchlistState`, `isDisplayed`, `select`, `startWatchlist`, `refetch`, `restartWatchlist`, `onStateVersion`, `addTicker`, `removeTicker`, `clearMessage`. Nothing else goes in it. None of the four modules imports the facade.

Then run the regression. Run the full unit suite, typecheck and the build. Then run the E2E specs that exercise the moved code: watchlist add, edit and remove; tab sync (`onStateVersion` through `stream-client.ts`); restart (`restartWatchlist`); chart (selection); and, in fixture mode, held (`reconcileSelection` on a holding change). Optionally review with `git diff --color-moved=zebra 02c003f -- frontend/lib` to confirm the change is moves only. If an E2E spec fails, reproduce it on a checkout of 02c003f before touching code: a failure that also happens there is pre-existing and is reported, not fixed here.

Record in the SUMMARY: the facade decision and why; the test-file decision and why (see objective); the line counts of the five files; and the E2E specs that ran with their pass counts. Also note that `get()` (about 53 lines) is still the longest function. Shortening it would change code rather than move it, so it is out of scope for this no-behavior-change split.

Commit: `refactor(261203-wmb): move watchlist mutations out; watchlist-sync is the re-export facade`.
  </action>
  <verify>
    <automated>npm --prefix frontend test 2>&1 | grep -cE 'Tests +379 passed \(379\)|Test Files +18 passed \(18\)' # [HEAD=2 EXPECT==2 GUARD MUTATION: skip or delete any test in frontend/lib/watchlist-sync.test.ts] invariant: the count must not change</automated>
    <automated>npm --prefix frontend run typecheck</automated>
    <automated>grep -v '^\s*\(//\|\*\|/\*\*\)' frontend/lib/watchlist-sync.ts | grep -cE '^(export )?(async )?function |^let |^const ' # [HEAD=28 EXPECT==0]</automated>
    <automated>wc -l < frontend/lib/watchlist-sync.ts # [HEAD=324 EXPECT<=15]</automated>
    <automated>wc -l < frontend/lib/watchlist-store.ts # [HEAD=error:1 EXPECT<=60]</automated>
    <automated>wc -l < frontend/lib/watchlist-selection.ts # [HEAD=error:1 EXPECT<=40]</automated>
    <automated>wc -l < frontend/lib/watchlist-load.ts # [HEAD=error:1 EXPECT<=200]</automated>
    <automated>wc -l < frontend/lib/watchlist-mutations.ts # [HEAD=error:1 EXPECT<=120]</automated>
    <automated>grep -cE 'from "./watchlist-(sync|selection|load|mutations)"' frontend/lib/watchlist-store.ts # [HEAD=error:2 EXPECT==0]</automated>
    <automated>grep -cE 'from "./watchlist-(sync|load|mutations)"' frontend/lib/watchlist-selection.ts # [HEAD=error:2 EXPECT==0]</automated>
    <automated>grep -cE 'from "./watchlist-(sync|mutations)"' frontend/lib/watchlist-load.ts # [HEAD=error:2 EXPECT==0]</automated>
    <automated>grep -c 'from "./watchlist-sync"' frontend/lib/watchlist-mutations.ts # [HEAD=error:2 EXPECT==0]</automated>
    <automated>grep -cE '^let (active|retryTimer|waiting|highestSeen|inFlight)\b' frontend/lib/watchlist-load.ts # [HEAD=error:2 EXPECT==5]</automated>
    <automated>cat frontend/lib/watchlist-*.ts | grep -cE '^(export )?let (active|retryTimer|waiting|highestSeen|inFlight)\b' # [HEAD=5 EXPECT==5 GUARD MUTATION: declare a second inFlight map in frontend/lib/watchlist-mutations.ts] invariant: one declaration each across all watchlist modules</automated>
    <automated>files=$(git diff --name-only 02c003f -- frontend) && printf '%s' "$files" | grep -vcE '^frontend/lib/watchlist-(store|selection|load|mutations|sync)\.ts$' # [HEAD=0 EXPECT==0 GUARD MUTATION: edit the import line of frontend/lib/stream-client.ts] invariant: only the five watchlist modules change under frontend</automated>
    <automated>bash test/run-local.sh watchlist-add.spec.ts watchlist-edit.spec.ts watchlist-remove.spec.ts tab-sync.spec.ts restart.spec.ts chart.spec.ts</automated>
    <automated>E2E_FIXTURE=1 bash test/run-local.sh held.fixture.spec.ts</automated>
  </verify>
  <done>`watchlist-sync.ts` holds only the docstring and four re-exports of the 11 existing names. The four modules are within their line bounds, have no cycle and do not import the facade. The five variables live only in `watchlist-load.ts`. Importers and the test file are unchanged since 02c003f. The suite still reports 18 files and 379 tests passing. Typecheck, `next build` (run inside `test/run-local.sh`) and the seven E2E specs pass. The SUMMARY records both decisions. The commit is made.</done>
</task>

</tasks>

<threat_model>
## Trust Boundaries

| Boundary | Description |
|----------|-------------|
| browser module state -> /api/watchlist | Request IDs, in-flight tickers and seen versions decide what is resent, refetched and announced. The refactor must not duplicate or split this state |

## STRIDE Threat Register

| Threat ID | Category | Component | Severity | Disposition | Mitigation Plan |
|-----------|----------|-----------|----------|-------------|-----------------|
| T-wmb-01 | Tampering | mutable sync state in frontend/lib/watchlist-load.ts | medium | mitigate | A second copy of `inFlight`, `waiting` or `highestSeen` would mislabel this tab's own change as another tab's, or start a GET loop. The single-owner gates (one declaration of each variable, only in watchlist-load.ts, none exported) and the 60 unchanged watchlist-sync tests (request identity, retry loop, restart, other-tab changes) prove one owner |
| T-wmb-02 | Repudiation | addTicker/removeTicker request identity in frontend/lib/watchlist-mutations.ts | low | mitigate | Code is moved verbatim. The "add request identity" and "remove request identity" tests still prove one ID per action and one same-ID resend |
| T-wmb-SC | Tampering | npm installs | high | mitigate | No new dependency. test/run-local.sh installs only from the committed locks with --ignore-scripts |
</threat_model>

<verification>
- `npm --prefix frontend test` reports `Test Files  18 passed (18)` and `Tests  379 passed (379)` after each task (unchanged count)
- `npm --prefix frontend run typecheck` and `npm --prefix frontend run build` pass
- `bash test/run-local.sh watchlist-add.spec.ts watchlist-edit.spec.ts watchlist-remove.spec.ts tab-sync.spec.ts restart.spec.ts chart.spec.ts` and `E2E_FIXTURE=1 bash test/run-local.sh held.fixture.spec.ts` pass
- `git diff 02c003f --stat -- frontend` lists only the five `frontend/lib/watchlist-{store,selection,load,mutations,sync}.ts` files
- Nothing under `backend/` (other than the git-ignored `backend/static/` build copy), `planning/` or `.planning/` (other than this quick directory) changes
</verification>

<success_criteria>
- `watchlist-sync.ts` goes from 324 lines to a re-export facade of at most 15 lines; the four concern modules are short (store at most 60, selection at most 40, load at most 200, mutations at most 120 lines)
- One owner for active, retryTimer, waiting, highestSeen and inFlight
- Zero importer edits; the test file is unchanged and passes with the same count
- No behavior change: unit, typecheck, build and E2E watchlist regression all pass
</success_criteria>

<output>
Create `.planning/quick/261203-wmb-audit-f-7-split-watchlist-sync-ts-by-con/261203-wmb-SUMMARY.md` when done
</output>
