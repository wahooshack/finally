import { describe, expect, it } from "vitest";
import {
  backoffMs,
  DISCONNECT_AFTER_MS,
  onError,
  onOpen,
  onTick,
  shownFeed,
  START,
  type Connection,
} from "./connection";

const connected: Connection = { state: "connected", firstErrorAt: null };

/** Scalar assertions, so a failure report stays one line per value. */
function expectConn(c: Connection, state: string, firstErrorAt: number | null) {
  expect(c.state).toBe(state);
  expect(c.firstErrorAt).toBe(firstErrorAt);
}

describe("connection state machine", () => {
  it("starts connecting with no error time", () => {
    expectConn(START, "connecting", null);
  });

  it("an open gives connected with no error time", () => {
    expectConn(onOpen(), "connected", null);
  });

  it("an error after connected gives reconnecting and records the first error time", () => {
    expectConn(onError(connected, 1000, false), "reconnecting", 1000);
  });

  it("a second and a tenth error keep the first error time", () => {
    let c = onError(connected, 1000, false);
    c = onError(c, 2000, false);
    for (let t = 3000; t <= 10000; t += 1000) c = onError(c, t, false);
    expectConn(c, "reconnecting", 1000);
  });

  it("an error while connecting stays connecting and records the first error time", () => {
    const c = onError(START, 500, false);
    expectConn(c, "connecting", 500);
    expect(onError(c, 900, false).firstErrorAt).toBe(500);
  });

  it("a tick before 15 s changes nothing and at 15 s gives disconnected", () => {
    const c = onError(connected, 1000, false);
    expectConn(onTick(c, 1000 + DISCONNECT_AFTER_MS - 1), "reconnecting", 1000);
    expectConn(onTick(c, 1000 + DISCONNECT_AFTER_MS), "disconnected", 1000);
  });

  it("a tick at 15 s also disconnects from connecting", () => {
    const c = onError(START, 0, false);
    expect(onTick(c, DISCONNECT_AFTER_MS - 1).state).toBe("connecting");
    expect(onTick(c, DISCONNECT_AFTER_MS).state).toBe("disconnected");
  });

  it("a tick without an error time never changes state", () => {
    expectConn(onTick(START, 10_000_000), "connecting", null);
    expectConn(onTick(connected, 10_000_000), "connected", null);
  });

  it("an error while disconnected stays disconnected and an open then connects", () => {
    const d = onTick(onError(connected, 0, false), DISCONNECT_AFTER_MS);
    expect(onError(d, 16000, false).state).toBe("disconnected");
    expectConn(onOpen(), "connected", null);
  });

  it("an error with closed true gives disconnected at once", () => {
    expect(onError(connected, 1000, true).state).toBe("disconnected");
    expect(onError(START, 1000, true).state).toBe("disconnected");
  });
});

describe("backoffMs", () => {
  it("doubles from 1 s and caps at 10 s", () => {
    expect([0, 1, 2, 3, 4, 5].map(backoffMs).join(" ")).toBe("1000 2000 4000 8000 10000 10000");
  });
});

describe("shownFeed", () => {
  it("is the held feed only while connected", () => {
    expect(shownFeed("connected", "degraded")).toBe("degraded");
    expect(shownFeed("connected", "healthy")).toBe("healthy");
  });

  it("is unknown for every other state even with a held feed", () => {
    for (const state of ["connecting", "reconnecting", "disconnected"] as const) {
      expect(shownFeed(state, "healthy")).toBe("unknown");
    }
  });

  it("is unknown when no feed event has arrived", () => {
    expect(shownFeed("connected", null)).toBe("unknown");
  });
});
