// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { loadGameLive } from "../src/data/live";

describe("NHL game lookup", () => {
  afterEach(() => vi.unstubAllGlobals());
  it("finds a Washington game even though Linemate writes WAS and ESPN writes WSH", async () => {
    const board = { events: [{ id: "401", competitions: [{ competitors: [{ team: { abbreviation: "DAL" } }, { team: { abbreviation: "WSH" } }] }] }] };
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (u: string) => { urls.push(u); return { ok: true, json: async () => (u.includes("scoreboard") ? board : {}) }; }));
    await loadGameLive("nhl", 2025020001, { team: "DAL", opponent: "WAS", start: "2026-12-16T02:30:00Z" });
    expect(urls.some((u) => u.includes("summary?event=401"))).toBe(true);
  });
});
