// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildHrGames } from "../src/data/hrlines";
import { betFor, findHrGame } from "../src/engine/hrlines";
import { renderBuy3 } from "../src/ui/lines";
import type { LineGame } from "../src/engine/lines";

const books = (side: string, rungs: Array<[number, number, string]>) => ({
  hardrock: { [side]: { current: { value: rungs[0]![0], odds: { american: rungs[0]![1] }, operatorData: { selectionId: rungs[0]![2] } }, alternates: Object.fromEntries(rungs.slice(1).map(([v, a, s], i) => [i, { value: v, odds: { american: a }, operatorData: { selectionId: s } }])) } },
});
const row = (team: string, market: string, outcome: string, b: unknown) => ({ type: "team", gameId: "20261213-LV-KC", timestamp: "2026-12-13T18:00:00Z", team: { code: team }, market: { name: market, books: b }, outcome });
const rows = [
  row("KC", "SPREAD", "cover", books("cover", [[-7.5, -110, "1"], [-4.5, 140, "2"]])),
  row("LV", "SPREAD", "cover", books("cover", [[7.5, -110, "3"], [10.5, -150, "4"]])),
  row("KC", "GAME_TOTAL", "over", books("over", [[45.5, -110, "5"], [42.5, -150, "6"]])),
  row("KC", "GAME_TOTAL", "under", books("under", [[45.5, -110, "7"], [48.5, -140, "8"]])),
];
const game = (): LineGame => ({ id: "g1", date: "2026-12-13", start: "2026-12-13T18:00:00Z", status: "pre", fav: "KC", dog: "LV", favHome: true, spread: 7.5, total: 45.5 } as LineGame);

describe("Hard Rock lines for Buy 3", () => {
  const hr = buildHrGames(rows);
  it("builds one ladder per game", () => {
    expect(hr).toHaveLength(1);
    expect(hr[0]!.spread.KC!.map((r) => r.line)).toEqual([-7.5, -4.5]);
    expect(hr[0]!.total.under.map((r) => r.sid)).toEqual(["7", "8"]);
  });
  it("fills both total sides from one row", () => {
    const both = { hardrock: { over: { current: { value: 44.5, odds: { american: -110 }, operatorData: { selectionId: "9" } } }, under: { current: { value: 44.5, odds: { american: -110 }, operatorData: { selectionId: "10" } } } } };
    const g = buildHrGames([row("KC", "GAME_TOTAL", "over", both)])[0]!;
    expect(g.total.under[0]!.sid).toBe("10");
    expect(g.total.over[0]!.sid).toBe("9");
  });
  it("finds the exact bought line for each side", () => {
    const g = game(), h = findHrGame(hr, g, "nfl");
    expect(h).not.toBeNull();
    expect(betFor(h, g, "spread", { side: "favorite", to: 4.5, pct: 0.6, n: 100 })).toMatchObject({ sid: "2", text: "KC -4.5" });
    expect(betFor(h, g, "spread", { side: "underdog", to: 10.5, pct: 0.6, n: 100 })).toMatchObject({ sid: "4", text: "LV +10.5" });
    expect(betFor(h, g, "total", { side: "over", to: 42.5, pct: 0.6, n: 100 })).toMatchObject({ sid: "6", text: "Over 42.5" });
    expect(betFor(h, g, "total", { side: "under", to: 48.5, pct: 0.6, n: 100 })).toMatchObject({ sid: "8", text: "Under 48.5" });
    expect(betFor(h, g, "total", { side: "under", to: 49.5, pct: 0.6, n: 100 })).toBeNull();
  });
  it("puts a Hard Rock link on the Buy 3 card", () => {
    const g = game(), box = document.createElement("div");
    document.body.append(box);
    const buys = { g1: { league: "nfl", date: "d", fav: "KC", dog: "LV", spread: 7.5, total: 45.5, buy: { spread: { side: "favorite" as const, to: 4.5, pct: 0.6, n: 100 }, total: { side: "under" as const, to: 48.5, pct: 0.6, n: 100 } } } };
    renderBuy3(box, [], [g], buys, new Map(), hr);
    const links = [...box.querySelectorAll<HTMLAnchorElement>(".cb-bet a.hr")];
    expect(links.map((a) => a.textContent)).toEqual(["Bet KC -4.5 (+140)", "Bet Under 48.5 (-140)"]);
    expect(links[0]!.href).toContain("betslip/2");
    const boxes = [...box.querySelectorAll<HTMLInputElement>(".cb-bet input")];
    boxes[0]!.click();
    boxes[1]!.click();
    const slip = box.querySelector<HTMLElement>(".slipbar")!;
    expect(slip.hidden).toBe(false);
    expect(slip.textContent).toContain("2-leg ticket");
    expect(slip.querySelector<HTMLAnchorElement>("a.hr")!.href).toContain("betslip/2,8");
    expect(box.querySelectorAll(".cb-nobet")).toHaveLength(0);
  });
});
