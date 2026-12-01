import { describe, expect, it } from "vitest";
import { decideRestart, restartText } from "./restart";

const SIMULATOR =
  "Backend restarted. Simulator prices were reset and charts cleared. Cash, holdings, trades and earlier history are kept.";
const MASSIVE =
  "Backend restarted. Quotes and charts were cleared and will refill. Cash, holdings, trades and earlier history are kept.";

describe("decideRestart", () => {
  it("the first session of the page is not a restart", () => {
    expect(decideRestart(null, "a")).toBe(false);
  });

  it("the same session after a reconnect is not a restart", () => {
    expect(decideRestart("a", "a")).toBe(false);
  });

  it("a different session is a restart", () => {
    expect(decideRestart("a", "b")).toBe(true);
  });
});

describe("restartText", () => {
  it("names the simulator reset in simulator mode", () => {
    expect(restartText("simulator")).toBe(SIMULATOR);
  });

  it("does not claim a simulator reset in massive mode", () => {
    expect(restartText("massive")).toBe(MASSIVE);
    expect(restartText("massive")).not.toMatch(/simulator/i);
  });

  it("both messages are 119 characters and say what is kept", () => {
    for (const mode of ["simulator", "massive"] as const) {
      expect(restartText(mode)).toHaveLength(119);
      expect(restartText(mode)).toContain("Cash, holdings, trades and earlier history are kept.");
    }
  });
});
