import { describe, expect, it } from "vitest";
import { withOneRetry } from "./request";

describe("withOneRetry", () => {
  it("calls once on success and passes a UUID", async () => {
    const ids: string[] = [];
    const result = await withOneRetry(async (id) => {
      ids.push(id);
      return "done";
    });
    expect(result).toBe("done");
    expect(ids).toHaveLength(1);
    expect(ids[0]).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
  });

  it("resends once with the same ID after a rejection", async () => {
    const ids: string[] = [];
    const result = await withOneRetry(async (id) => {
      ids.push(id);
      if (ids.length === 1) throw new TypeError("network");
      return "second";
    });
    expect(result).toBe("second");
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it("gives the network outcome after exactly two rejections with one ID", async () => {
    const ids: string[] = [];
    const result = await withOneRetry(async (id) => {
      ids.push(id);
      throw new TypeError("network");
    });
    expect(result).toEqual({ kind: "network" });
    expect(ids).toHaveLength(2);
    expect(ids[1]).toBe(ids[0]);
  });

  it("uses a new ID for each call", async () => {
    const ids: string[] = [];
    const run = () => withOneRetry(async (id) => void ids.push(id));
    await run();
    await run();
    expect(ids[0]).not.toBe(ids[1]);
  });
});
