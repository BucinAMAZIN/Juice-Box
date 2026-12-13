// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanCode, emptyBlob, mergeBlobs, newCode, setSyncCode, stamp, syncNow, TICKETS_KEY } from "../src/data/sync";

const tk = (id: string, stake = 10) => ({ id, createdAt: `2026-12-1${id.length}T00:00:00Z`, date: "2026-12-12", stake, toWin: 20, legs: [{ player: "A", market: "points", line: 10.5, side: "over" }] }) as never;

describe("sync merge", () => {
  it("keeps the newest version of a ticket and unions the rest", () => {
    const a = { ...emptyBlob(), tickets: { x: { t: tk("x", 10), at: 1 }, y: { t: tk("y"), at: 1 } } };
    const b = { ...emptyBlob(), tickets: { x: { t: tk("x", 25), at: 5 }, z: { t: tk("z"), at: 2 } } };
    const m = mergeBlobs(a, b);
    expect(Object.keys(m.tickets).sort()).toEqual(["x", "y", "z"]);
    expect((m.tickets.x!.t as { stake: number }).stake).toBe(25);
  });
  it("a delete beats an older ticket but not a newer edit", () => {
    const a = { ...emptyBlob(), gone: { x: 10 } };
    expect(Object.keys(mergeBlobs(a, { ...emptyBlob(), tickets: { x: { t: tk("x"), at: 5 } } }).tickets)).toEqual([]);
    expect(Object.keys(mergeBlobs(a, { ...emptyBlob(), tickets: { x: { t: tk("x"), at: 20 } } }).tickets)).toEqual(["x"]);
  });
  it("newest setting wins", () => {
    const m = mergeBlobs({ ...emptyBlob(), settings: { k: { v: "5", at: 1 } } }, { ...emptyBlob(), settings: { k: { v: "10", at: 2 } } });
    expect(m.settings.k!.v).toBe("10");
  });
  it("stamps changes, new tickets and deletions against the last sync", () => {
    const base = { ...emptyBlob(), tickets: { x: { t: tk("x"), at: 1 }, y: { t: tk("y"), at: 1 } }, settings: { k: { v: "a", at: 1 } } };
    const s = stamp(base, [tk("x"), tk("w")], { k: "b" }, 99);
    expect(s.tickets.x!.at).toBe(1);
    expect(s.tickets.w!.at).toBe(99);
    expect(s.gone.y).toBe(99);
    expect(s.settings.k).toEqual({ v: "b", at: 99 });
  });
  it("makes long codes and cleans typed ones", () => {
    expect(newCode()).toMatch(/^[a-z2-9]{24}$/);
    expect(cleanCode(" ABC-def 123 ")).toBe("abcdef123");
  });
});

describe("syncNow", () => {
  beforeEach(() => { localStorage.clear(); vi.restoreAllMocks(); });
  it("does nothing without a code", async () => { expect(await syncNow()).toBeNull(); });
  it("pulls another device's ticket in and pushes ours up", async () => {
    setSyncCode("abcdefghjkmnpqrstuvwxyz2");
    localStorage.setItem(TICKETS_KEY, JSON.stringify([tk("mine")]));
    let saved: { data: { tickets: Record<string, unknown> } } | null = null;
    vi.stubGlobal("fetch", vi.fn(async (_u: string, init?: { method?: string; body?: string }) => init?.method === "POST"
      ? ((saved = JSON.parse(init.body!)), { ok: true, json: async () => ({}) })
      : { ok: true, json: async () => [{ data: { tickets: { other: { t: tk("other"), at: 3 } }, gone: {}, settings: { "juicebox.chart.window": { v: "20", at: 3 } } } }] }));
    const r = await syncNow(() => 100);
    expect(r).toEqual({ changed: true, tickets: 2 });
    expect(JSON.parse(localStorage.getItem(TICKETS_KEY)!).map((t: { id: string }) => t.id).sort()).toEqual(["mine", "other"]);
    expect(localStorage.getItem("juicebox.chart.window")).toBe("20");
    expect(Object.keys(saved!.data.tickets).sort()).toEqual(["mine", "other"]);
  });
  it("leaves local data alone when the cloud cannot be read", async () => {
    setSyncCode("abcdefghjkmnpqrstuvwxyz2");
    localStorage.setItem(TICKETS_KEY, JSON.stringify([tk("mine")]));
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) })));
    await expect(syncNow()).rejects.toThrow("Cloud read failed");
    expect(JSON.parse(localStorage.getItem(TICKETS_KEY)!).length).toBe(1);
  });
});
