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

describe("injury voids (Dec 20: Herro out with back spasms)", () => {
  it("drops a void leg and reprices on the legs left", async () => {
    const { repriceVoid } = await import("../src/engine/tickets");
    const legs = [
      { player: "Tyler Herro", market: "threes", line: 1.5, side: "over" as const, price: -250 },
      { player: "Brandon Ingram", market: "rebounds", line: 3.5, side: "over" as const, price: -400 },
      { player: "Lauri Markkanen", market: "rebounds", line: 3.5, side: "over" as const, price: -450 },
    ];
    const t = { stake: 10, toWin: 9.35, legs };
    const rp = repriceVoid(t, (l) => l.player === "Tyler Herro");
    expect(rp?.toWin).toBe(5.28);
    expect(rp?.odds).toBeLessThan(-185);
    expect(rp?.odds).toBeGreaterThan(-195);
    expect(rp?.left.map((l) => l.player)).toEqual(["Brandon Ingram", "Lauri Markkanen"]);
    expect(repriceVoid(t, () => false)).toBeNull();
    expect(repriceVoid(t, () => true)?.left).toEqual([]);
    expect(repriceVoid({ ...t, legs: [legs[0]!, { ...legs[1]!, price: undefined }, legs[2]!] }, (l) => l.player === "Tyler Herro")?.toWin).toBeUndefined();
  });
  it("finds a player on a game's injury report and places a bench player by team", async () => {
    const { injuryInDay } = await import("../src/data/boxleg");
    const status = { state: "pre", detail: "", score: "" } as never;
    const games = [{ gameId: "9", sport: "nba" as const, status, players: [], teams: ["MIA", "GS"], injuries: new Map([["tyler herro", { name: "Tyler Herro", status: "Out", reason: "Back" }]]) }];
    expect(injuryInDay(games, "Tyler Herro")?.injury.status).toBe("Out");
    expect(injuryInDay(games, "Bam Adebayo")).toBeNull();
    expect(findInDay(games, "Bam Adebayo", "rebounds", "MIA", "nba")).toMatchObject({ gameId: "9", played: false, actual: 0 });
    expect(findInDay(games, "Steph Curry", "points", "GSW", "nba")).toMatchObject({ gameId: "9" });
    expect(findInDay(games, "Bam Adebayo", "rebounds", "MIA")).toBeNull();
  });
});
