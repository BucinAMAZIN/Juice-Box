// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { allowedValue, opponentAllowed, summarize, totalsFromPlayers, type GameTotals } from "../src/engine/allowed";
import { matchupText, setAllowed } from "../src/ui/matchup";

const nhl = ["sog", "points", "goals", "assists"] as const;
const game = (date: string, a: [string, number], b: [string, number]): GameTotals => ({ date, teams: { [a[0]]: { sog: a[1], points: 2, goals: 1, assists: 1 }, [b[0]]: { sog: b[1], points: 4, goals: 2, assists: 2 } } });

describe("opponent allowed stats", () => {
  it("adds up a box score by team, with Linemate's team codes", () => {
    const t = totalsFromPlayers("2026-12-01", [
      { team: "WSH", sog: 3, points: 1, goals: 0, assists: 1 },
      { team: "WSH", sog: 2, points: 0, goals: 0, assists: 0 },
      { team: "TOR", sog: 4, points: 2, goals: 1, assists: 1 },
    ], nhl);
    expect(t).toEqual({ date: "2026-12-01", teams: { WAS: { sog: 5, points: 1, goals: 0, assists: 1 }, TOR: { sog: 4, points: 2, goals: 1, assists: 1 } } });
    expect(totalsFromPlayers("2026-12-01", [{ team: "TOR", sog: 1 }], nhl)).toBeNull();
  });

  it("counts what each team's opponents put up, per game", () => {
    const table = summarize([game("d1", ["TOR", 30], ["BOS", 20]), game("d2", ["TOR", 26], ["MTL", 34])], nhl);
    expect(table.TOR).toEqual({ games: 2, perGame: { sog: 27, points: 4, goals: 2, assists: 2 } });
    expect(table.BOS!.perGame.sog).toBe(30);
  });

  it("adds combined NBA and NFL markets from their parts", () => {
    expect(allowedValue("nba", "pra", { points: 115.2, rebounds: 44.1, assists: 26.3, threes: 13 })).toBe(185.6);
    expect(allowedValue("nfl", "rushRecYds", { passYds: 230, rushYds: 110, recYds: 225, receptions: 21 })).toBe(335);
    expect(allowedValue("nba", "steals", { points: 1, rebounds: 1, assists: 1, threes: 1 })).toBeNull();
  });

  it("ranks the opponent, 1st being the team that allows the most, and waits for 3 games", () => {
    const games = [1, 2, 3].flatMap((d) => [game(`a${d}`, ["TOR", 25], ["BOS", 35]), game(`b${d}`, ["MTL", 28], ["NYR", 31])]);
    const table = summarize(games, nhl);
    expect(opponentAllowed(table, "nhl", "sog", "TOR")).toEqual({ value: 35, rank: 1, of: 4, games: 3 });
    expect(opponentAllowed(table, "nhl", "sog", "BOS")).toMatchObject({ value: 25, rank: 4 });
    expect(opponentAllowed(summarize(games.slice(0, 2), nhl), "nhl", "sog", "TOR")).toBeNull();
  });

  it("writes the matchup line: averages, line, and what the opponent allows", () => {
    const games = [1, 2, 3].flatMap((d) => [game(`a${d}`, ["TOR", 25], ["WAS", 35]), game(`b${d}`, ["MTL", 28], ["NYR", 31])]);
    setAllowed({ updatedAt: "", nhl: summarize(games, nhl) });
    expect(matchupText({ sport: "nhl", market: "sog", player: "Nobody Known", opponent: "WSH", line: 2.5, side: "under", seasonAvg: 2.4, recentAvg: 3.12 }))
      .toBe("season avg 2.4 · recent avg 3.1 · line under 2.5 · WSH allow 25 shots a game (4th most of 4)");
    expect(matchupText({ sport: "nhl", market: "sog", player: "Nobody Known", opponent: "TOR", line: 1.5, avg: 3 })).toBe("recent avg 3 · line 2+ · TOR allow 35 shots a game (1st most of 4)");
    expect(matchupText({ sport: "nhl", market: "sog", player: "Nobody Known", opponent: "XXX", line: 1.5 })).toBeNull();
    setAllowed(null);
  });
});
