import { describe, expect, it } from "vitest";
import { contextFor, daysSince } from "../src/engine/context";
import { earned, type Call } from "../src/engine/leans";
import type { LineGame } from "../src/engine/lines";

const g = (id: string, date: string, fav: string, dog: string): LineGame => ({ id, start: `${date}T23:00:00Z`, date, fav, dog, favHome: true, spread: 3, total: 220, status: "post" });
const call = (o: Partial<Call>): Call => ({ side: "over", pct: 0.55, n: 80, grade: "lean", breakEven: 0.524, ...o });

describe("earned", () => {
  it("needs 3.5 points over break-even across 60+ games", () => {
    expect(earned(call({ pct: 0.56 }), "nfl", "total")).toBe(true);
    expect(earned(call({ pct: 0.54 }), "nfl", "total")).toBe(false);
    expect(earned(call({ pct: 0.6, n: 40 }), "nfl", "total")).toBe(false);
    expect(earned(null)).toBe(false);
  });
  it("asks for 5 points outside NFL totals", () => {
    expect(earned(call({ pct: 0.56 }), "nfl", "total")).toBe(true);
    expect(earned(call({ pct: 0.56 }), "nba", "total")).toBe(false);
    expect(earned(call({ pct: 0.58 }), "nba", "total")).toBe(true);
    expect(earned(call({ pct: 0.56 }), "nfl", "spread")).toBe(false);
    expect(earned(call({ pct: 0.55 }), "nba", "total")).toBe(false);
    expect(earned(call({ pct: 0.55 }), "nfl", "spread")).toBe(false);
    expect(earned(call({ pct: 0.55 }), "nfl", "total")).toBe(false);
  });
  it("always shows sweet spots and Buy 3 lines", () => {
    expect(earned(call({ grade: "sweet spot", pct: 0.5, n: 20 }))).toBe(true);
    expect(earned(call({ pct: 0.5, n: 20, buy: { dir: "up", was: "x" } }))).toBe(true);
  });
});

describe("rest context", () => {
  const games = [g("1", "2026-12-10", "BOS", "NYK"), g("2", "2026-12-12", "LAL", "BOS"), g("3", "2026-12-13", "BOS", "MIA")];
  it("counts days since the previous game", () => {
    expect(daysSince("BOS", games[2]!, games)).toBe(1);
    expect(daysSince("MIA", games[2]!, games)).toBeNull();
  });
  it("flags a back-to-back", () => {
    expect(contextFor("nba", games[2]!, games).join(" ")).toContain("BOS on the second night");
  });
  it("shows nothing for leagues without rest notes", () => {
    expect(contextFor("nfl", games[2]!, games)).toEqual([]);
  });
});

import { filterScore, type LoggedLean } from "../src/engine/leanlog";
describe("filterScore", () => {
  it("splits shown from hidden calls", () => {
    const mk = (league: string, pct: number): LoggedLean => ({ league, date: "2026-12-13", fav: "A", dog: "B", spread: 3, total: 40, lean: { total: { side: "over", grade: "lean", pct, n: 100 }, spread: null } });
    const logged = { a: mk("nfl", 0.58), b: mk("nba", 0.55) };
    const finals = new Map([["a", { ...g("a", "2026-12-13", "A", "B"), favScore: 30, dogScore: 20 }], ["b", { ...g("b", "2026-12-13", "A", "B"), favScore: 10, dogScore: 20 }]]);
    const r = filterScore(logged, finals);
    expect(r.shown).toEqual({ wins: 1, losses: 0, pushes: 0 });
    expect(r.hidden).toEqual({ wins: 0, losses: 1, pushes: 0 });
  });
});

import { parseSlip } from "../src/engine/tickets";
describe("slip combo order", () => {
  it("reads Points + Assists + Rebounds as PRA", () => {
    for (const stat of ["POINTS + ASSISTS + REBOUNDS", "PTS + REB + AST", "REBOUNDS + POINTS + ASSISTS"]) {
      const d = parseSlip(`Over 20.5 -325\nRJ BARRETT - TO RECORD 21+ ${stat}`);
      expect(d.legs[0]?.market).toBe("pra");
    }
    expect(parseSlip("Over 20.5 -325\nRJ BARRETT - TO RECORD 21+ POINTS + ASSISTS").legs[0]?.market).toBe("pa");
    expect(parseSlip("Over 5.5 -200\nJA MORANT - TO RECORD 6+ ASSISTS").legs[0]?.market).toBe("assists");
  });
});

import { matchesSearch } from "../src/ui/streaks";
import type { HandedPick } from "../src/engine/types";
describe("prop search", () => {
  const p = { sport: "nfl", player: "Michael Pittman", team: "PIT", teamName: "Steelers", opponent: "JAX", market: "receivingYards", line: 4.5, gameStart: "2026-12-15T01:15:00Z", url: "x" } as unknown as HandedPick;
  it("matches any word in the prop, any order, any case", () => {
    for (const q of ["pittman", "STEELERS", "jax", "pit receiving", "5+", "nfl yards", "8:15", "hard rock", ""]) expect(matchesSearch(p, q), q).toBe(true);
  });
  it("needs every word to match", () => {
    expect(matchesSearch(p, "pittman rebounds")).toBe(false);
    expect(matchesSearch(p, "lakers")).toBe(false);
  });
});

describe("football touchdown markets", () => {
  it("count touchdowns thrown, and rushing plus receiving for anytime TD", async () => {
    const { statOf } = await import("../src/engine/nfl");
    const l = { passYds: 250, rushYds: 40, recYds: 0, receptions: 0, passTds: 2, rushTds: 1, recTds: 1 };
    expect(statOf(l, "passTds")).toBe(2);
    expect(statOf(l, "tds")).toBe(2);
    expect(statOf({ passYds: 0, rushYds: 10, recYds: 30, receptions: 3 }, "tds")).toBe(0);
  });
  it("read touchdowns from an ESPN box score", async () => {
    const { parseNflBox } = await import("../src/data/espn");
    const json = {
      header: { competitions: [{ status: { type: { completed: true } } }] },
      boxscore: { players: [
        { team: { abbreviation: "SF" }, statistics: [
          { name: "passing", keys: ["passingYards", "passingTouchdowns"], athletes: [{ athlete: { displayName: "Brock Purdy" }, stats: ["260", "2"] }] },
          { name: "rushing", keys: ["rushingYards", "rushingTouchdowns"], athletes: [{ athlete: { displayName: "Christian McCaffrey" }, stats: ["70", "1"] }] },
          { name: "receiving", keys: ["receptions", "receivingYards", "receivingTouchdowns"], athletes: [{ athlete: { displayName: "Christian McCaffrey" }, stats: ["4", "30", "1"] }] },
        ] },
        { team: { abbreviation: "LAC" }, statistics: [] },
      ] },
    };
    const box = parseNflBox(json, 1)!;
    const cmc = box.players.find((p) => p.name === "Christian McCaffrey")!;
    expect(cmc).toMatchObject({ rushTds: 1, recTds: 1 });
    expect(box.players.find((p) => p.name === "Brock Purdy")).toMatchObject({ passTds: 2 });
  });
});
