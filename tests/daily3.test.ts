// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parlayOdds, selectDaily3, settleDaily3, type Daily3Inputs } from "../src/engine/daily3";
import { renderDaily3 } from "../src/ui/daily3";
import type { HandedPick } from "../src/engine/types";

const now = new Date("2026-12-09T14:00:00Z");
const leg = (id: string, gameId: number, over: Partial<HandedPick> = {}): HandedPick => (heavyNames.set(`player ${id}`, 35), { id, createdAt: "", gameStart: "2026-12-10T00:00Z", gameId, sport: "nba", kind: "streak", player: `Player ${id}`, team: "BOS", opponent: "ATL", market: "points", line: 9.5, side: "over", modelProb: 0.75, limitOdds: -300, mean: 9.5, price: -300, sid: "1", streak: 8, note: "", ...over });
const heavyNames = new Map<string, number>();
const inputs: Daily3Inputs = { minutes: heavyNames, spreads: new Map([[3, 2.5]]), listed: (p) => p.id === "hurt", now };

describe("daily 3", () => {
  it("takes one leg per game, preferring assists and close games, then streak", () => {
    const legs = selectDaily3([leg("a", 1), leg("long", 1, { streak: 12 }), leg("b", 2), leg("ast", 2, { market: "assists", streak: 5 }), leg("close", 3, { streak: 5 })], inputs)!;
    expect(legs.map((p) => p.id).sort()).toEqual(["ast", "close", "long"]);
  });
  it("leaves out legs that do not qualify", () => {
    const bad = [leg("mid", 3), leg("bench", 3, { player: "Zuby Ejiofor" }), leg("hurt", 3), leg("short", 3, { price: -600 }), leg("nohr", 3, { sid: undefined }), leg("old", 3, { gameStart: "2026-12-09T13:00Z" }), leg("nfl", 3, { sport: "nfl" })];
    heavyNames.set("player mid", 26);
    expect(selectDaily3([leg("a", 1), leg("b", 2), ...bad], inputs)).toBeNull();
  });
  it("prefers 34+ minute players over 28-34", () => {
    const picks = [leg("a", 1), leg("b", 2), leg("c", 3), leg("mid", 3, { streak: 20 })];
    heavyNames.set("player mid", 30);
    expect(selectDaily3(picks, inputs)!.map((p) => p.id).sort()).toEqual(["a", "b", "c"]);
  });
  it("uses a second player from one game on a two-game night, but never one game alone", () => {
    const legs = selectDaily3([leg("a", 1), leg("b", 2), leg("c", 2, { team: "ATL" })], inputs)!;
    expect(legs.map((p) => p.id).sort()).toEqual(["a", "b", "c"]);
    expect(selectDaily3([leg("a", 1), leg("b", 1), leg("c", 1)], inputs)).toBeNull();
  });
  it("keeps earlier legs while they still qualify", () => {
    const picks = [leg("a", 1), leg("b", 2), leg("c", 3), leg("new", 1, { streak: 20 })];
    expect(selectDaily3(picks, inputs, new Set(["a"]))!.map((p) => p.id)).toContain("a");
    expect(selectDaily3(picks, { ...inputs, listed: (p) => p.id === "a" }, new Set(["a"]))!.map((p) => p.id)).toContain("new");
  });
  it("builds an NHL day without a minutes rule, and a Multi day from any sport", () => {
    const nhl = (id: string, gameId: number, over: Partial<HandedPick> = {}) => leg(id, gameId, { sport: "nhl", market: "sog", line: 0.5, ...over, player: `Skater ${id}` });
    const picks = [nhl("a", 1), nhl("b", 2), nhl("c", 3), leg("nba", 4)];
    expect(selectDaily3(picks, { ...inputs, sport: "nhl" })!.map((p) => p.id).sort()).toEqual(["a", "b", "c"]);
    expect(selectDaily3(picks, inputs)).toBeNull();
    expect(selectDaily3(picks, { ...inputs, sport: "multi" })!.map((p) => p.sport).includes("nba")).toBe(true);
  });
  it("NHL uses the original rules: 2+ shots allowed, legs down to -450 only, no ticket minimum", () => {
    const nhl = (id: string, gameId: number, over: Partial<HandedPick> = {}) => leg(id, gameId, { sport: "nhl", market: "sog", line: 0.5, ...over, player: `Skater ${id}` });
    const picks = [nhl("one", 1), nhl("two", 2, { line: 1.5, streak: 20 }), nhl("c", 3)];
    expect(selectDaily3(picks, { ...inputs, sport: "nhl" })!.map((p) => p.id).sort()).toEqual(["c", "one", "two"]);
    expect(selectDaily3([nhl("a", 1, { price: -450 }), nhl("b", 2, { price: -450 }), nhl("c", 3, { price: -450 })], { ...inputs, sport: "nhl" })!.length).toBe(3);
    expect(selectDaily3([nhl("a", 1, { price: -500 }), nhl("b", 2), nhl("c", 3)], { ...inputs, sport: "nhl" })).toBeNull();
  });
  it("Multi also takes NHL 2+ shots", () => {
    const nhl = (id: string, gameId: number) => leg(id, gameId, { sport: "nhl", market: "sog", line: 1.5, player: `Skater ${id}` });
    expect(selectDaily3([nhl("a", 1), nhl("b", 2), nhl("c", 3)], { ...inputs, sport: "multi" })!.length).toBe(3);
  });
  it("puts assists and rebounds from 34+ minute players first, without needing them", () => {
    const picks = [leg("pts", 1, { streak: 20 }), leg("reb", 1, { market: "rebounds", streak: 5 }), leg("b", 2, { streak: 15 }), leg("ast", 2, { market: "assists", streak: 5 }), leg("c", 3), leg("mid", 3, { market: "assists" })];
    heavyNames.set("player mid", 30);
    expect(selectDaily3(picks, inputs)!.map((p) => p.id).sort()).toEqual(["ast", "c", "reb"]);
    // A night with none of them still gets a ticket.
    expect(selectDaily3([leg("a", 1), leg("b", 2), leg("c", 3)], inputs)!.length).toBe(3);
  });
  it("lets a favored leg replace a kept one", () => {
    const picks = [leg("a", 1), leg("b", 2), leg("c", 3), leg("ast", 1, { market: "assists" })];
    expect(selectDaily3(picks, inputs, new Set(["a", "b", "c"]))!.map((p) => p.id).sort()).toEqual(["ast", "b", "c"]);
  });
  it("takes legs priced down to -550 but not past it", () => {
    const legs = selectDaily3([leg("a", 1, { price: -250 }), leg("b", 2, { price: -250 }), leg("steep", 3, { price: -550 }), leg("past", 4, { price: -560, streak: 30 })], inputs)!;
    expect(legs.map((p) => p.id).sort()).toEqual(["a", "b", "steep"]);
  });
  it("swaps out the steepest leg until the ticket pays +100", () => {
    // -550, -500 and -300 pay about +65, so the -550 leg gives way to the longer one from the same game.
    const picks = [leg("a", 1, { price: -550, streak: 20 }), leg("a2", 1, { price: -250, streak: 2 }), leg("b", 2, { price: -500 }), leg("c", 3, { price: -300 })];
    const legs = selectDaily3(picks, inputs)!;
    expect(legs.map((p) => p.id).sort()).toEqual(["a2", "b", "c"]);
    expect(parlayOdds(legs)).toBeGreaterThanOrEqual(100);
  });
  it("builds no ticket when nothing reaches +100", () => {
    expect(selectDaily3([leg("a", 1, { price: -550 }), leg("b", 2, { price: -550 }), leg("c", 3, { price: -550 })], inputs)).toBeNull();
  });
  it("settles wins, losses, voids and waiting", () => {
    const day = { date: "2026-12-09", lockedAt: "", legs: [leg("a", 1), leg("b", 2), leg("c", 3)] };
    const g = (pickId: string, outcome: "win" | "loss") => ({ pickId, outcome, actual: 1, profitAtLimit: 0 });
    expect(settleDaily3(day, [g("a", "win")], now).state).toBe("pending");
    expect(settleDaily3(day, [g("b", "loss")], now)).toEqual({ state: "loss", units: -1 });
    expect(settleDaily3(day, [g("a", "win"), g("b", "win"), g("c", "win")], now).units).toBeCloseTo((4 / 3) ** 3 - 1);
    expect(settleDaily3(day, [g("a", "win"), g("b", "win")], new Date("2026-12-13T00:00Z")).units).toBeCloseTo((4 / 3) ** 2 - 1);
    expect(parlayOdds(day.legs)).toBe(137);
  });
  it("draws the locked parlay and an empty state", async () => {
    const view = document.createElement("div");
    await renderDaily3(view, null, { load: async () => null, grades: async () => null }, now);
    expect(view.textContent).toContain("No NBA Daily 3 for today yet");
    await renderDaily3(view, null, { load: async () => ({ days: [{ date: "2026-12-08", lockedAt: "", legs: [leg("a", 1), leg("b", 2), leg("c", 3)] }] }), grades: async () => null }, now);
    expect(view.querySelectorAll("article").length).toBe(3);
    expect(view.textContent).toContain("Record 0-0");
    // Each open leg links straight to its Hard Rock bet, and there is a link for the whole slip.
    expect(view.querySelectorAll("article a.hr-leg").length).toBe(3);
    expect(view.querySelectorAll("a.hr").length).toBe(1);
    expect(view.querySelectorAll("article .s-live").length).toBe(3);
    const select = view.querySelector<HTMLSelectElement>("select.d3-sport")!;
    expect([...select.options].map((o) => o.text)).toEqual(["NBA", "NFL", "Multi", "MLB", "NHL"]);
    await renderDaily3(view, null, { load: async () => ({ days: [{ date: "2026-12-08", lockedAt: "", legs: [leg("a", 1), leg("b", 2), leg("c", 3)] }, { date: "2026-12-07", lockedAt: "", legs: [leg("d", 1), leg("e", 2), leg("f", 3)] }] }), grades: async () => null }, now, "nba", "2026-12-07");
    expect([...view.querySelectorAll<HTMLOptionElement>("select.d3-date option")].map((o) => o.text)).toEqual(["2026-12-08", "2026-12-07"]);
    expect(view.querySelector("article")!.getAttribute("data-pick-id")).toBe("d");
    await renderDaily3(view, null, { load: async () => ({ days: [{ date: "2026-12-08", lockedAt: "", legs: [leg("a", 1), leg("b", 2), leg("c", 3)] }] }), grades: async () => null }, now, "nhl");
    expect(view.querySelectorAll("article").length).toBe(0);
    expect(view.textContent).toContain("No NHL Daily 3 for today yet");
  });
});
