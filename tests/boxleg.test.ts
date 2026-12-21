import { describe, expect, it } from "vitest";
import { parseNflBox } from "../src/data/espn";
import { findInDay, NFL_BOX_MARKETS, boxSportsFor } from "../src/data/boxleg";
import { statOf } from "../src/engine/nfl";
import { parseSlip } from "../src/engine/tickets";
import { fixLegs } from "../src/ui/myplays";

const box = parseNflBox({
  header: { competitions: [{ status: { type: { completed: true } } }] },
  boxscore: { players: [{ team: { abbreviation: "NYJ" }, statistics: [{ name: "rushing", keys: ["rushingAttempts", "rushingYards", "rushingTouchdowns"], athletes: [{ athlete: { displayName: "Breece Hall" }, stats: ["14", "61", "0"] }] }] }] },
}, 1)!;

describe("football slip legs graded from the box score (Dec 20)", () => {
  it("reads rushing attempts from the box score", () => {
    expect(statOf(box.players[0]!, "rushAtt")).toBe(14);
    expect(NFL_BOX_MARKETS.has("rushAtt")).toBe(true);
  });
  it("finds the player in the day's games", () => {
    const status = { state: "post" as const, detail: "Final", frac: 1 };
    const rows = box.players.map((l) => ({ name: l.name, team: l.team, stat: (m: string) => statOf(l, m as never) }));
    expect(findInDay([{ gameId: "1", sport: "nfl", status, players: rows }], "Breece Hall", "rushAtt")).toMatchObject({ sport: "nfl", actual: 14 });
    expect(findInDay([{ gameId: "1", sport: "nfl", status, players: rows }], "Garrett Wilson", "rushAtt")).toBeNull();
    expect(boxSportsFor("points")).toEqual(["nba", "nhl"]);
    expect(boxSportsFor("rushAtt")).toEqual(["nfl"]);
    expect(boxSportsFor("ppp")).toEqual([]);
  });
  it("reads rushing attempts off a Hard Rock slip", () => {
    expect(parseSlip("Over 8.5 -350\nBREECE HALL - TO RECORD 9+ RUSHING ATTEMPTS").legs[0]).toMatchObject({ player: "Breece Hall", market: "rushAtt", line: 8.5 });
  });
  it("fixes the Dec 20 Breece Hall leg the reader saved as Points, once", () => {
    const t = { id: "t", date: "2026-12-20", createdAt: "", stake: 5, toWin: 5.05, legs: [{ player: "Breece Hall", market: "points", line: 8.5, side: "over" as const, price: -350 }, { player: "Pat Bryant", market: "recYds", line: 24.5, side: "over" as const }] };
    expect(fixLegs([t as never])).toBe(true);
    expect(t.legs[0]!.market).toBe("rushAtt");
    expect(t.legs[1]!.market).toBe("recYds");
    expect(fixLegs([t as never])).toBe(false);
  });
  it("corrects the Dec 20 $20 SGP's to win to $17.47, once, and nothing else", () => {
    const t = { id: "s", date: "2026-12-20", createdAt: "", stake: 20, toWin: 17.54, legs: [{ player: "Sam Laporta", market: "recYds", line: 19.5, side: "over" as const }, { player: "T.j. Hockenson", market: "recYds", line: 24.5, side: "over" as const }] };
    expect(fixLegs([t as never])).toBe(true);
    expect(t).toMatchObject({ stake: 20, toWin: 17.47 });
    expect(t.legs[0]).toEqual({ player: "Sam Laporta", market: "recYds", line: 19.5, side: "over" });
    expect(fixLegs([t as never])).toBe(false);
  });
});

describe("box-score legs before a player has a line (Dec 20)", () => {
  it("places a football player by his team at zero, and reads pace without a stray decimal", async () => {
    const { paceNumber } = await import("../src/engine/live");
    const status = { state: "in" as const, detail: "8:27 - 1st", frac: 0.11, score: "DET 3 - MIN 0" };
    const games = [{ gameId: "9", sport: "nfl" as const, status, players: [], teams: ["DET", "MIN"] }];
    expect(findInDay(games, "Kirk Cousins", "passYds", "MIN")).toMatchObject({ sport: "nfl", actual: 0 });
    expect(findInDay(games, "Kirk Cousins", "passYds")).toBeNull();
    expect([paceNumber(0), paceNumber(2.5), paceNumber(37.2), paceNumber(4)]).toEqual(["0", "2.5", "37", "4"]);
  });
});
