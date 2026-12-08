import { describe, expect, it } from "vitest";
import { lookupByName, matchPlayer } from "../src/data/names";
import { gradeDay } from "../src/engine/grade";
import { tagBreakWatch } from "../src/engine/breakwatch";
import type { DayFile, HandedPick } from "../src/engine/types";

const mitchells = [{ name: "Davion Mitchell", team: "MIA" }, { name: "Donovan Mitchell", team: "CLE" }];
const pick = (over: Partial<HandedPick>): HandedPick => ({ id: "a", createdAt: "", gameStart: "", gameId: 1, sport: "nba", kind: "streak", player: "Donovan Mitchell", team: "CLE", opponent: "MIA", market: "points", line: 19.5, side: "over", modelProb: 0.7, limitOdds: -200, mean: 19.5, note: "", ...over });

describe("player names", () => {
  it("tells apart players who share an initial and last name", () => {
    expect(matchPlayer(mitchells, "Donovan Mitchell", "CLE")).toBe(mitchells[1]);
    expect(matchPlayer(mitchells.slice(0, 1), "Donovan Mitchell", "CLE")).toBe("unsure");
  });
  it("still matches short forms, nicknames and suffixes", () => {
    for (const [saved, asked] of [["S. Rinzel", "Sam Rinzel"], ["Nicolas Claxton", "Nic Claxton"], ["Michael Pittman Jr.", "Mike Pittman"], ["P.J. Washington", "PJ Washington"]] as const)
      expect(matchPlayer([{ name: saved }], asked)).toEqual({ name: saved });
    expect(matchPlayer([{ name: "Jaylin Williams" }], "Jalen Williams")).toBe("unsure");
  });
  it("gives no number rather than a namesake's, and still reads old initial-only files", () => {
    expect(lookupByName(new Map([["keyonte george", 1]]), "Kyshawn George")).toBeUndefined();
    expect(lookupByName(new Map([["d mitchell", 2]]), "Donovan Mitchell")).toBe(2);
  });
  it("grades each Mitchell from his own line", () => {
    const line = (name: string, team: string, points: number) => ({ name, key: "d mitchell", team, opponent: "", minutes: 30, points, rebounds: 0, assists: 0, threes: 0 });
    const day: DayFile = { date: "2026-11-29", generatedAt: "", modelVersion: "streaks-v1", picks: [pick({})], tickets: [], notes: [] };
    const box = { gameId: 1, final: true, players: [line("Davion Mitchell", "MIA", 14), line("Donovan Mitchell", "CLE", 27)] };
    expect(gradeDay(day, new Map(), new Set(), new Map([[1, box]])).grades[0]).toMatchObject({ actual: 27, outcome: "win" });
  });
});

describe("break watch", () => {
  const season = { "donovan mitchell": { points: 20, rebounds: 4, assists: 5, threes: 3 } };
  it("tags NHL streaks and NBA players 25% above their season average", () => {
    const [hot, normal, nhl] = tagBreakWatch([pick({ avg: 25 }), pick({ avg: 24 }), pick({ sport: "nhl", market: "sog" })], season);
    expect(hot).toMatchObject({ watch: "hot", seasonAvg: 20 });
    expect(normal!.watch).toBeUndefined();
    expect(nhl!.watch).toBe("nhl");
  });
  it("ignores old initial-only averages", () => {
    expect(tagBreakWatch([pick({ avg: 40 })], { "d mitchell": season["donovan mitchell"] })[0]!.watch).toBeUndefined();
  });
});
