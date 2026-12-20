import { describe, expect, it } from "vitest";
import { parseNbaBox, parseNflBox } from "../src/data/espn";
import { parseBoxscore } from "../src/data/nhl";
import { statOf as nbaStat } from "../src/engine/nba";
import { statOf as nflStat } from "../src/engine/nfl";
import { gradeDay } from "../src/engine/grade";
import { STREAK_MARKETS_LM } from "../src/engine/streaks";
import { UNDER_MARKETS, seasonAvgFor } from "../src/engine/unders";
import { allowedValue } from "../src/engine/allowed";
import { parseSlip } from "../src/engine/tickets";
import type { DayFile, HandedPick } from "../src/engine/types";

describe("prop types added Dec 20", () => {
  it("lists them in the streak feed for each sport, and keeps unders to the old ones", () => {
    expect(STREAK_MARKETS_LM.nba.STEALS).toBe("steals");
    expect(STREAK_MARKETS_LM.nba.DOUBLE_DOUBLE).toBe("dd");
    expect(STREAK_MARKETS_LM.nfl.RUSHING_ATTEMPTS).toBe("rushAtt");
    expect(STREAK_MARKETS_LM.nfl.KICKING_POINTS).toBe("kickPts");
    expect(STREAK_MARKETS_LM.nhl.SAVES).toBe("saves");
    expect(STREAK_MARKETS_LM.nhl.POWERPLAY_POINTS).toBeUndefined();
    expect(Object.values(UNDER_MARKETS.nba)).not.toContain("steals");
    expect(Object.values(UNDER_MARKETS.nfl)).not.toContain("rushAtt");
  });
  it("reads steals, blocks and the double-double from an NBA box score", () => {
    const box = parseNbaBox({ header: { competitions: [{ status: { type: { completed: true } } }] }, boxscore: { players: [{ team: { abbreviation: "BOS" }, statistics: [{ keys: ["minutes", "points", "rebounds", "assists", "steals", "blocks"], athletes: [{ athlete: { displayName: "Jayson Tatum" }, stats: ["38", "24", "11", "4", "3", "1"] }] }] }] } }, 1)!;
    const t = box.players[0]!;
    expect(nbaStat(t, "steals")).toBe(3);
    expect(nbaStat(t, "stocks")).toBe(4);
    expect(nbaStat(t, "dd")).toBe(1);
    expect(nbaStat({ ...t, rebounds: 9 }, "dd")).toBe(0);
  });
  it("reads attempts, completions, interceptions and kicking from an NFL box score", () => {
    const box = parseNflBox({ header: { competitions: [{ status: { type: { completed: true } } }] }, boxscore: { players: [{ team: { abbreviation: "DET" }, statistics: [
      { name: "passing", keys: ["completions/passingAttempts", "passingYards", "passingTouchdowns", "interceptions"], athletes: [{ athlete: { displayName: "Jared Goff" }, stats: ["22/31", "260", "2", "1"] }] },
      { name: "kicking", keys: ["fieldGoalsMade/fieldGoalAttempts", "fieldGoalPct", "longFieldGoalMade", "extraPointsMade/extraPointAttempts", "totalKickingPoints"], athletes: [{ athlete: { displayName: "Jake Bates" }, stats: ["2/3", "66.7", "52", "3/3", "9"] }] },
    ] }] } }, 1)!;
    const goff = box.players.find((p) => p.name === "Jared Goff")!;
    expect([nflStat(goff, "passCmp"), nflStat(goff, "passAtt"), nflStat(goff, "ints"), goff.passYds]).toEqual([22, 31, 1, 260]);
    const k = box.players.find((p) => p.name === "Jake Bates")!;
    expect([nflStat(k, "fgm"), nflStat(k, "xpm"), nflStat(k, "kickPts")]).toEqual([2, 3, 9]);
  });
  it("grades an NHL saves pick from the goalie's line", () => {
    const box = parseBoxscore({ id: 5, gameState: "OFF", awayTeam: { abbrev: "BOS" }, homeTeam: { abbrev: "MTL" }, playerByGameStats: {
      awayTeam: { forwards: [], defense: [], goalies: [{ playerId: 1, name: { default: "J. Swayman" }, saveShotsAgainst: "31/33", toi: "60:00" }] },
      homeTeam: { forwards: [], defense: [], goalies: [] } } })!;
    expect(box.goalies?.[0]?.saves).toBe(31);
    const pick = { id: "s", createdAt: "", gameStart: "", gameId: 5, sport: "nhl", kind: "streak", player: "Jeremy Swayman", team: "BOS", opponent: "MTL", market: "saves", line: 27.5, side: "over", modelProb: 0, limitOdds: -200, mean: 0, price: -200 } as unknown as HandedPick;
    const g = gradeDay({ date: "2026-12-20", picks: [pick] } as unknown as DayFile, new Map([[5, box]]));
    expect(g.grades[0]).toMatchObject({ actual: 31, outcome: "win" });
  });
  it("uses saved averages when there are some, and nothing when there are none", () => {
    expect(seasonAvgFor("nba", "stocks" as never, { steals: 1.2, blocks: 0.8 })).toBeCloseTo(2);
    expect(seasonAvgFor("nba", "dd" as never, { points: 20 })).toBeUndefined();
    expect(allowedValue("nba", "steals", { points: 110, rebounds: 44, assists: 25, threes: 12 })).toBeNull();
  });
  it("reads each new prop off a Hard Rock slip, without mistaking kicking points for points", () => {
    const m = (t: string) => parseSlip(`Over 1.5 -200\nPLAYER NAME - TO RECORD 2+ ${t}`).legs[0]?.market;
    expect(m("STEALS")).toBe("steals");
    expect(m("STEALS + BLOCKS")).toBe("stocks");
    expect(m("KICKING POINTS")).toBe("kickPts");
    expect(m("FIELD GOALS MADE")).toBe("fgm");
    expect(m("EXTRA POINTS MADE")).toBe("xpm");
    expect(m("PASSING ATTEMPTS")).toBe("passAtt");
    expect(m("PASS COMPLETIONS")).toBe("passCmp");
    expect(m("INTERCEPTIONS")).toBe("ints");
    expect(m("SAVES")).toBe("saves");
    expect(m("POWER PLAY POINTS")).toBe("ppp");
    expect(m("POINTS")).toBe("points");
    expect(parseSlip("Over 0.5 -150\nNIKOLA JOKIC - TO RECORD A DOUBLE DOUBLE").legs[0]?.market).toBe("dd");
  });
});
