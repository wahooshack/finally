import { describe, expect, it } from "vitest";
import {
  chartSwitchAnnouncement,
  focusAfterRemoval,
  messageLine,
  outcomeMessage,
  reduceList,
  removedAnnouncement,
  removeTabIndex,
  resolveSelection,
  settle,
  otherTabChange,
  shouldRefetch,
  type ListState,
  type Message,
  type Outcome,
  type Pending,
} from "./watchlist-state";

const T = "AAPL";
const LONG = "ABCDEFGHIJ";
const STALE_TEXT = "Watchlist not refreshed. Retrying.";

function answer(code: number, status: "added" | "unchanged" | "removed" | null = null): Outcome {
  return { kind: "answer", code, status, version: null };
}

const NETWORK: Outcome = { kind: "network" };

/** Scalar view of a message, so a failure reads as one line. */
function view(message: Message | null) {
  return message === null ? null : `${message.tone}|${message.from}|${message.text}`;
}

describe("outcomeMessage add", () => {
  it("shows nothing after added", () => {
    expect(outcomeMessage("add", T, answer(200, "added"))).toBeNull();
  });

  it("reports unchanged as info", () => {
    expect(view(outcomeMessage("add", T, answer(200, "unchanged")))).toBe(
      "info|add|AAPL is already on the watchlist.",
    );
  });

  it("422 asks to check the ticker", () => {
    expect(view(outcomeMessage("add", T, answer(422)))).toBe("error|add|AAPL not added. Check the ticker.");
  });

  it("409 asks to reload", () => {
    expect(view(outcomeMessage("add", T, answer(409)))).toBe("error|add|AAPL not added. Reload the page.");
  });

  it("503 says busy", () => {
    expect(view(outcomeMessage("add", T, answer(503)))).toBe("error|add|AAPL not added: busy. Try again.");
  });

  it("500 and 403 show their code", () => {
    expect(outcomeMessage("add", T, answer(500))?.text).toBe("AAPL not added (500). Try again.");
    expect(outcomeMessage("add", T, answer(403))?.text).toBe("AAPL not added (403). Try again.");
  });

  it("a network failure asks to check the network", () => {
    expect(view(outcomeMessage("add", T, NETWORK))).toBe("error|add|AAPL not added. Check network.");
  });
});

describe("outcomeMessage remove", () => {
  it("shows nothing after removed", () => {
    expect(outcomeMessage("remove", T, answer(200, "removed"))).toBeNull();
  });

  it("404 is info", () => {
    expect(view(outcomeMessage("remove", T, answer(404)))).toBe("info|remove|AAPL was already removed.");
  });

  it("409 and 422 ask to reload", () => {
    expect(outcomeMessage("remove", T, answer(409))?.text).toBe("AAPL not removed. Reload the page.");
    expect(outcomeMessage("remove", T, answer(422))?.text).toBe("AAPL not removed. Reload the page.");
  });

  it("503 says busy", () => {
    expect(outcomeMessage("remove", T, answer(503))?.text).toBe("AAPL not removed: busy. Try again.");
  });

  it("500 shows its code", () => {
    expect(outcomeMessage("remove", T, answer(500))?.text).toBe("AAPL not removed (500). Try again.");
  });

  it("a network failure asks to check the network", () => {
    expect(view(outcomeMessage("remove", T, NETWORK))).toBe("error|remove|AAPL not removed. Check network.");
  });
});

describe("outcomeMessage held removal", () => {
  it("a 200 remove of a held ticker is an info message", () => {
    expect(view(outcomeMessage("remove", T, answer(200, "removed"), true))).toBe(
      "info|remove|AAPL removed. You still hold it.",
    );
  });

  it("a held ticker changes no other outcome", () => {
    expect(outcomeMessage("remove", T, answer(404), true)?.text).toBe("AAPL was already removed.");
    expect(outcomeMessage("remove", T, answer(503), true)?.text).toBe("AAPL not removed: busy. Try again.");
    expect(outcomeMessage("remove", T, NETWORK, true)?.text).toBe("AAPL not removed. Check network.");
  });

  it("held does not touch add outcomes", () => {
    expect(outcomeMessage("add", T, answer(200, "added"), true)).toBeNull();
  });

  it("the held message is at most 38 characters with a 10-letter ticker", () => {
    expect(outcomeMessage("remove", LONG, answer(200, "removed"), true)?.text.length).toBeLessThanOrEqual(38);
  });
});

describe("announcements", () => {
  it("a held removal says the ticker is still held", () => {
    expect(removedAnnouncement(T, true)).toBe("AAPL removed from the watchlist. You still hold it.");
  });

  it("an unheld removal keeps the Phase 2 sentence", () => {
    expect(removedAnnouncement(T, false)).toBe("AAPL removed from the watchlist.");
  });

  it("the chart switch names the ticker", () => {
    expect(chartSwitchAnnouncement(T)).toBe("Chart switched to AAPL.");
  });
});

describe("message length", () => {
  const outcomes: Outcome[] = [
    answer(200, "unchanged"),
    answer(404),
    answer(409),
    answer(422),
    answer(503),
    answer(500),
    NETWORK,
  ];

  it("every text with a 10-letter ticker is at most 40 characters", () => {
    const lengths: number[] = [];
    for (const action of ["add", "remove"] as const) {
      for (const outcome of outcomes) {
        const message = outcomeMessage(action, LONG, outcome);
        if (message) lengths.push(message.text.length);
      }
    }
    expect(Math.max(...lengths)).toBe(40);
  });

  it("the stale warning fits as well", () => {
    expect(STALE_TEXT.length).toBeLessThanOrEqual(40);
  });
});

describe("messageLine", () => {
  const message: Message = { text: "AAPL not added.", tone: "error", from: "add" };

  it("a message wins over stale", () => {
    expect(messageLine(message, true)).toEqual({ text: "AAPL not added.", tone: "error" });
  });

  it("stale alone gives the warning in error tone", () => {
    expect(messageLine(null, true)).toEqual({ text: STALE_TEXT, tone: "error" });
  });

  it("neither gives null", () => {
    expect(messageLine(null, false)).toBeNull();
  });

  it("the warning is back once the message is gone while stale holds", () => {
    expect(messageLine(message, true)?.text).toBe("AAPL not added.");
    expect(messageLine(null, true)?.text).toBe(STALE_TEXT);
  });
});

const FIRST: ListState = { tickers: null, loadFailed: false, version: null, stale: false, generation: 0 };

function list(state: ListState, version: number, tickers: string[], generation = state.generation) {
  return reduceList(state, { type: "response", generation, version, tickers });
}

/** Scalar view of a list state. */
function shape(state: ListState) {
  return `${state.tickers?.join(",") ?? "none"}|v${state.version}|stale=${state.stale}|failed=${state.loadFailed}|g${state.generation}`;
}

describe("reduceList response", () => {
  it("the first response applies whatever its version", () => {
    expect(shape(list(FIRST, 7, ["A"]))).toBe("A|v7|stale=false|failed=false|g0");
  });

  it("a lower version is discarded and returns the same object", () => {
    const applied = list(FIRST, 5, ["A", "B"]);
    expect(list(applied, 4, ["A"])).toBe(applied);
  });

  it("an equal version applies and clears stale and loadFailed", () => {
    const failed = reduceList(FIRST, { type: "failure", generation: 0 });
    const applied = list(failed, 5, ["A"]);
    const stale = reduceList(applied, { type: "failure", generation: 0 });
    expect(shape(list(stale, 5, ["A", "B"]))).toBe("A,B|v5|stale=false|failed=false|g0");
  });

  it("a higher version applies", () => {
    expect(shape(list(list(FIRST, 5, ["A"]), 6, ["A", "B"]))).toBe("A,B|v6|stale=false|failed=false|g0");
  });

  it("versions 3 then 2 keep 3", () => {
    const three = list(FIRST, 3, ["A", "B"]);
    expect(shape(list(three, 2, ["A"]))).toBe("A,B|v3|stale=false|failed=false|g0");
  });

  it("a discarded response leaves stale set", () => {
    const stale = reduceList(list(FIRST, 5, ["A"]), { type: "failure", generation: 0 });
    expect(list(stale, 4, ["A"])).toBe(stale);
    expect(stale.stale).toBe(true);
  });
});

describe("reduceList failure", () => {
  it("before the first list sets loadFailed only", () => {
    expect(shape(reduceList(FIRST, { type: "failure", generation: 0 }))).toBe("none|vnull|stale=false|failed=true|g0");
  });

  it("afterwards sets stale only and keeps tickers and version", () => {
    const applied = list(FIRST, 5, ["A"]);
    expect(shape(reduceList(applied, { type: "failure", generation: 0 }))).toBe("A|v5|stale=true|failed=false|g0");
  });
});

describe("reduceList restart", () => {
  it("adds one generation, clears the version and keeps tickers and stale", () => {
    const stale = reduceList(list(FIRST, 5, ["A"]), { type: "failure", generation: 0 });
    expect(shape(reduceList(stale, { type: "restart" }))).toBe("A|vnull|stale=true|failed=false|g1");
  });

  it("the first response of the new generation applies even with a lower version", () => {
    const restarted = reduceList(list(FIRST, 9, ["A"]), { type: "restart" });
    expect(shape(list(restarted, 1, ["B"]))).toBe("B|v1|stale=false|failed=false|g1");
  });
});

describe("generation guard", () => {
  const restarted = reduceList(list(FIRST, 2, ["A"]), { type: "restart" });

  it("an older response is discarded even with a higher version", () => {
    expect(reduceList(restarted, { type: "response", generation: 0, version: 99, tickers: ["Z"] })).toBe(restarted);
  });

  it("an older failure is discarded and sets no stale", () => {
    const result = reduceList(restarted, { type: "failure", generation: 0 });
    expect(result).toBe(restarted);
    expect(result.stale).toBe(false);
  });
});

describe("settle", () => {
  const pending: Pending[] = [
    { ticker: "A", version: 3, announce: "A added to the watchlist.", reveal: "scroll" },
    { ticker: "B", version: 5, announce: null, reveal: "select" },
    { ticker: "C", version: 4, announce: null, reveal: null },
  ];

  it("entries up to the applied version are done, in order, and the rest stay", () => {
    const { done, rest } = settle(pending, 4);
    expect(done.map((p) => p.ticker).join()).toBe("A,C");
    expect(rest.map((p) => p.ticker).join()).toBe("B");
  });

  it("nothing is done below every version", () => {
    expect(settle(pending, 2).done.length).toBe(0);
  });

  it("an entry with version 0 is done by any applied list", () => {
    const zero: Pending = { ticker: "Z", version: 0, announce: null, reveal: null };
    expect(settle([zero], 0).done.length).toBe(1);
    expect(settle([zero], 7).done.length).toBe(1);
  });
});

describe("resolveSelection", () => {
  const list = ["AAPL", "MSFT", "TSLA"];

  it("keeps a selection that is still listed", () => {
    expect(resolveSelection("MSFT", list, [])).toBe("MSFT");
  });

  it("falls back to the first listed ticker when the selection is gone", () => {
    expect(resolveSelection("NVDA", list, [])).toBe("AAPL");
  });

  it("selects the first ticker when nothing is selected", () => {
    expect(resolveSelection(null, list, [])).toBe("AAPL");
  });

  it("gives null for an empty list and no holdings", () => {
    expect(resolveSelection("AAPL", [], [])).toBeNull();
    expect(resolveSelection(null, [], [])).toBeNull();
  });

  it("a re-added ticker is not auto-selected", () => {
    expect(resolveSelection("AAPL", ["AAPL", "MSFT", "PYPL"], [])).toBe("AAPL");
    expect(resolveSelection("MSFT", ["AAPL", "PYPL"], [])).toBe("AAPL");
  });

  it("keeps a held selection that is not listed", () => {
    expect(resolveSelection("NFLX", list, ["NFLX"])).toBe("NFLX");
  });

  it("a held ticker never falls back while the watchlist has rows", () => {
    expect(resolveSelection("NVDA", list, ["NFLX"])).toBe("AAPL");
  });

  it("falls back to the first holding when the watchlist is empty", () => {
    expect(resolveSelection("NVDA", [], ["MSFT", "NFLX"])).toBe("MSFT");
    expect(resolveSelection(null, [], ["MSFT", "NFLX"])).toBe("MSFT");
  });

  it("an unlisted, unheld selection falls back to the first listed ticker, then none", () => {
    expect(resolveSelection("NFLX", list, ["MSFT"])).toBe("AAPL");
    expect(resolveSelection("NFLX", [], [])).toBeNull();
  });
});

describe("focusAfterRemoval", () => {
  const before = ["AAPL", "MSFT", "TSLA", "NVDA"];

  it("does not move focus that was not in a removed row", () => {
    expect(focusAfterRemoval(before, ["AAPL", "TSLA", "NVDA"], "AAPL")).toEqual({ move: false, target: null });
    expect(focusAfterRemoval(before, ["AAPL", "TSLA", "NVDA"], null)).toEqual({ move: false, target: null });
  });

  it("moves to the next surviving row", () => {
    expect(focusAfterRemoval(before, ["AAPL", "TSLA", "NVDA"], "MSFT")).toEqual({ move: true, target: "TSLA" });
  });

  it("moves to the previous row when the last row was removed", () => {
    expect(focusAfterRemoval(before, ["AAPL", "MSFT", "TSLA"], "NVDA")).toEqual({ move: true, target: "TSLA" });
  });

  it("targets the Add input (null) when the list is emptied", () => {
    expect(focusAfterRemoval(["AAPL"], [], "AAPL")).toEqual({ move: true, target: null });
  });

  it("several rows removed at once work the same", () => {
    expect(focusAfterRemoval(before, ["AAPL", "NVDA"], "MSFT")).toEqual({ move: true, target: "NVDA" });
    expect(focusAfterRemoval(before, ["AAPL"], "TSLA")).toEqual({ move: true, target: "AAPL" });
  });

  it("the focused row's own removal skips other removed rows after it", () => {
    expect(focusAfterRemoval(before, ["AAPL"], "MSFT")).toEqual({ move: true, target: "AAPL" });
  });
});

describe("removeTabIndex", () => {
  it("is 0 for the selected row", () => {
    expect(removeTabIndex("AAPL", "AAPL", null)).toBe(0);
  });

  it("is 0 for the row that has focus", () => {
    expect(removeTabIndex("MSFT", "AAPL", "MSFT")).toBe(0);
  });

  it("is -1 for every other row", () => {
    expect(removeTabIndex("MSFT", "AAPL", null)).toBe(-1);
    expect(removeTabIndex("MSFT", "AAPL", "TSLA")).toBe(-1);
    expect(removeTabIndex("MSFT", null, null)).toBe(-1);
  });
});

describe("shouldRefetch", () => {
  it("a higher seen version refetches", () => {
    expect(shouldRefetch(3, 4)).toBe(true);
  });

  it("an equal or lower version does not", () => {
    expect(shouldRefetch(3, 3)).toBe(false);
    expect(shouldRefetch(3, 2)).toBe(false);
  });

  it("nothing is applied yet, so the running load covers it", () => {
    expect(shouldRefetch(null, 5)).toBe(false);
  });
});

describe("otherTabChange", () => {
  const none = new Set<string>();

  it("no difference gives null", () => {
    expect(otherTabChange(["AAPL", "MSFT"], ["AAPL", "MSFT"], none, "AAPL", none)).toBeNull();
  });

  it("a different order alone is not a change", () => {
    expect(otherTabChange(["AAPL", "MSFT"], ["MSFT", "AAPL"], none, "AAPL", none)).toBeNull();
  });

  it("differences only in own tickers give null", () => {
    expect(otherTabChange(["AAPL"], ["AAPL", "MSFT"], new Set(["MSFT"]), "AAPL", none)).toBeNull();
    expect(otherTabChange(["AAPL", "MSFT"], ["AAPL"], new Set(["MSFT"]), "AAPL", none)).toBeNull();
  });

  it("an added other ticker is announced without a message", () => {
    expect(otherTabChange(["AAPL"], ["AAPL", "MSFT"], none, "AAPL", none)).toEqual({
      announce: "Watchlist updated in another tab.",
      message: null,
    });
  });

  it("a removed unselected ticker is announced without a message", () => {
    expect(otherTabChange(["AAPL", "MSFT"], ["AAPL"], none, "AAPL", none)).toEqual({
      announce: "Watchlist updated in another tab.",
      message: null,
    });
  });

  it("the selected ticker removed elsewhere gives the info message and its own announcement", () => {
    expect(otherTabChange(["AAPL", "MSFT"], ["AAPL"], none, "MSFT", none)).toEqual({
      announce: "MSFT was removed from the watchlist in another tab.",
      message: { text: "MSFT was removed in another tab.", tone: "info", from: "sync" },
    });
  });

  it("the selected ticker removed elsewhere but still held gives the plain update and no message", () => {
    expect(otherTabChange(["AAPL", "MSFT"], ["AAPL"], none, "MSFT", new Set(["MSFT"]))).toEqual({
      announce: "Watchlist updated in another tab.",
      message: null,
    });
  });

  it("the selected ticker removed by this tab is not another tab's change", () => {
    expect(otherTabChange(["AAPL", "MSFT"], ["AAPL"], new Set(["MSFT"]), "MSFT", none)).toBeNull();
  });

  it("an own change next to another tab's change is still announced for the other one", () => {
    expect(otherTabChange(["AAPL"], ["AAPL", "MSFT", "TSLA"], new Set(["MSFT"]), "AAPL", none)?.announce).toBe(
      "Watchlist updated in another tab.",
    );
  });

  it("the message fits 40 characters with a 10-character ticker", () => {
    const change = otherTabChange([LONG, "AAPL"], ["AAPL"], none, LONG, none);
    expect(change?.message?.text.length).toBeLessThanOrEqual(40);
  });
});
