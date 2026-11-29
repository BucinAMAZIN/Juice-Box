// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { BUY, boughtLine, buyBoard, buyDir, buyResult, buyView, fairOdds, freezeBuy, planBuy, type LoggedBuy } from "../src/engine/buy3";
import type { LoggedLean } from "../src/engine/leanlog";
import { callText } from "../src/engine/leans";
import type { LineGame } from "../src/engine/lines";
import { renderLines } from "../src/ui/lines";

const game = (id: string, spread: number, total: number, fav: number | null = null, dog: number | null = null, status: LineGame["status"] = "post"): LineGame => ({ id, start: "2026-11-29T18:00:00Z", date: "2026-11-29", fav: "KC", dog: "LV", favHome: true, spread, total, status, favScore: fav, dogScore: dog } as LineGame);

describe("Buy 3", () => {
  it("moves the line 3 points toward the safe side for each lean", () => {
    const g = { spread: 7.5, total: 45.5 };
    expect(boughtLine("favorite", g)).toBe(4.5);
    expect(boughtLine("underdog", g)).toBe(10.5);
    expect(boughtLine("over", g)).toBe(42.5);
    expect(boughtLine("under", g)).toBe(48.5);
    expect([buyDir("favorite"), buyDir("underdog"), buyDir("over"), buyDir("under")]).toEqual(["down", "up", "down", "up"]);
    expect(BUY).toBe(3);
  });

  it("grades at the bought line, with pushes", () => {
    // favorite -7.5 bought to -4.5, wins by 5: win. Listed line would have lost.
    expect(buyResult("favorite", 4.5, { favScore: 25, dogScore: 20 })).toBe("win");
    expect(buyResult("favorite", 5, { favScore: 25, dogScore: 20 })).toBe("push");
    expect(buyResult("favorite", 6, { favScore: 25, dogScore: 20 })).toBe("loss");
    expect(buyResult("underdog", 10.5, { favScore: 30, dogScore: 20 })).toBe("win");
    expect(buyResult("underdog", 9.5, { favScore: 30, dogScore: 20 })).toBe("loss");
    expect(buyResult("over", 42.5, { favScore: 25, dogScore: 20 })).toBe("win");
    expect(buyResult("under", 48.5, { favScore: 25, dogScore: 20 })).toBe("win");
    expect(buyResult("under", 45, { favScore: 25, dogScore: 20 })).toBe("push");
    expect(buyResult("favorite", 0, { favScore: null, dogScore: null })).toBeNull();
  });

  it("lets a bought favorite cross zero and reads that as the favorite getting points", () => {
    const g = game("a", 1.5, 40);
    const to = boughtLine("favorite", g);
    expect(to).toBe(-1.5);
    expect(callText({ side: "favorite" } as never, { ...g, spread: to }, "spread")).toBe("KC +1.5");
    expect(callText({ side: "underdog" } as never, { ...g, spread: to }, "spread")).toBe("LV -1.5");
    expect(buyResult("favorite", to, { favScore: 19, dogScore: 20 })).toBe("win");
    expect(buyResult("favorite", to, { favScore: 17, dogScore: 20 })).toBe("loss");
  });

  it("freezes from a lean logged before the game and keeps the logged line", () => {
    const hist = Array.from({ length: 400 }, (_, i) => game(`h${i}`, 3 + (i % 9), 38 + (i % 12), 20 + (i % 14), 14 + (i % 10)));
    const lean: LoggedLean = { league: "nfl", date: "2026-11-29", fav: "KC", dog: "LV", spread: 7, total: 44.5, lean: { total: { side: "under", grade: "slight", pct: 0.53, n: 100 }, spread: { side: "underdog", grade: "slight", pct: 0.52, n: 100 } } };
    const live = game("g1", 6.5, 43.5, null, null, "in");
    const b = freezeBuy(live, "nfl", lean, hist);
    expect(b.spread).toBe(7);
    expect(b.buy.spread).toMatchObject({ side: "underdog", to: 10 });
    expect(b.buy.total).toMatchObject({ side: "under", to: 47.5 });
    expect(b.buy.spread!.pct).toBeGreaterThan(0.5);
    const view = buyView({ ...live, spread: 7, total: 44.5 }, b.buy, hist);
    expect(view.game.spread).toBe(10);
    expect(view.lean.total).toMatchObject({ side: "under", buy: { dir: "up", was: "Under 44.5" } });
    expect(fairOdds(0.6)).toBe("-150");
    expect(fairOdds(0.4)).toBe("+150");
  });

  it("tallies the record at the bought lines next to what the history said", () => {
    const buys: Record<string, LoggedBuy> = {
      a: { league: "nfl", date: "d", fav: "KC", dog: "LV", spread: 7.5, total: 45.5, buy: { spread: { side: "favorite", to: 4.5, pct: 0.6, n: 150 }, total: { side: "over", to: 42.5, pct: 0.6, n: 150 } } },
      b: { league: "nfl", date: "d", fav: "KC", dog: "LV", spread: 7.5, total: 45.5, buy: { spread: { side: "underdog", to: 10.5, pct: 0.6, n: 150 }, total: null } },
    };
    const finals = new Map([["a", game("a", 7.5, 45.5, 25, 20)], ["b", game("b", 7.5, 45.5, 25, 20)]]);
    const r = buyBoard(buys, finals);
    expect(r.spread).toMatchObject({ wins: 2, losses: 0, expected: 0.6 });
    expect(r.total).toMatchObject({ wins: 1, losses: 0 });
  });

  it("draws the Buy 3 tab after Lean record, with bought lines and the listed line crossed out", async () => {
    const hist = Array.from({ length: 400 }, (_, i) => game(`h${i}`, 3 + (i % 9), 38 + (i % 12), 20 + (i % 14), 14 + (i % 10)));
    const rows = hist.map((x) => [x.id, x.start, x.fav, x.dog, 1, x.spread, x.total, x.favScore, x.dogScore]);
    const board = game("live1", 7.5, 45.5, null, null, "pre");
    const root = document.createElement("div");
    const plan = planBuy(board, { spread: { side: "favorite" }, total: { side: "under" } }, hist);
    await renderLines(root, undefined, { history: async (l) => (l === "nfl" ? (rows as never) : null), tracked: async (l) => (l === "nfl" ? [board] : null), buys: async () => ({ live1: { league: "nfl", date: "2026-11-29", fav: "KC", dog: "LV", spread: 7.5, total: 45.5, buy: plan } }) });
    const tabs = [...root.querySelectorAll("[data-tab]")].map((b) => (b as HTMLElement).dataset.tab);
    expect(tabs.indexOf("buy3")).toBe(tabs.indexOf("leans") + 1);
    (root.querySelector('[data-tab="buy3"]') as HTMLElement).click();
    await new Promise((r) => setTimeout(r, 20));
    const text = root.textContent ?? "";
    expect(text).toContain("Our record: Buy 3");
    expect(text).toContain("KC -4.5");
    expect(text).toContain("was KC -7.5");
    expect(text).toContain("Under 48.5");
    expect(text).toContain("Buy down 3");
    expect(text).toMatch(/fair -\d+/);
  });
});
