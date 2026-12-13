// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { backfillGames } from "../src/data/backfill";
import { buildRecent, buildRecentSport, gameMarks, seasonStart, type RecentGame } from "../src/engine/gamelog";
import { parseNhlLog } from "../src/data/gamelogs";
import { chartEl, teamLogo } from "../src/ui/detail";

const ev = (id: string, date: string, completed = true) => ({ id, date, competitions: [{ status: { type: { completed } } }] });

describe("backfill list", () => {
  it("keeps only finished games and uses the Eastern day", () => {
    const got = backfillGames({ events: [ev("1", "2026-12-02T00:30Z"), ev("2", "2026-12-20T00:30Z", false), { id: "3" }, ev("4", "bad")] });
    expect(got).toEqual([{ id: "1", date: "2026-12-01" }]);
    expect(backfillGames(null)).toEqual([]);
  });
  it("merges teams, takes each team's latest games and drops duplicates, newest first", () => {
    const a = [{ id: "1", date: "2026-01-01" }, { id: "2", date: "2026-01-03" }, { id: "3", date: "2026-01-05" }];
    const b = [{ id: "3", date: "2026-01-05" }, { id: "4", date: "2026-01-04" }];
    const out = backfillGames.merge([a, b], 2);
    expect(out.map((g) => g.id)).toEqual(["3", "4", "2"]);
  });
});

describe("season marks", () => {
  it("finds the season start per sport", () => {
    expect(seasonStart("nba", "2026-12-13")).toBe("2026-10-01");
    expect(seasonStart("nba", "2027-02-01")).toBe("2026-10-01");
    expect(seasonStart("nfl", "2027-01-05")).toBe("2026-08-01");
    expect(seasonStart("nfl", "2026-12-13")).toBe("2026-08-01");
  });
  const g = (d: string, tm?: string): RecentGame => ({ d, ...(tm ? { tm } : {}), min: 30, points: 10, rebounds: 1, assists: 1, threes: 1 });
  it("marks last season and games for another team", () => {
    const m = gameMarks([g("2026-03-01", "LAL"), g("2026-11-01", "LAL"), g("2026-12-01", "DAL")], "nba");
    expect(m).toEqual([{ old: true, other: "LAL" }, { old: false, other: "LAL" }, { old: false }]);
    expect(gameMarks([], "nba")).toEqual([]);
    expect(gameMarks([g("2026-12-01")], "nba")).toEqual([{ old: false }]);
  });
  it("carries the team into the recent-games files", () => {
    const r = buildRecent({ "2026-12-01": { games: { a: [{ name: "A B", team: "DAL", minutes: 30, points: 1, rebounds: 1, assists: 1, threes: 1 }] } } }, "t");
    expect(r.players["a b"]?.[0]?.tm).toBe("DAL");
    const s = buildRecentSport({ "2026-12-01": { games: { a: [{ name: "A B", team: "TB", minutes: 20, sog: 3 }] } } }, "t");
    expect(s.players["a b"]?.[0]?.tm).toBe("TB");
  });
  it("reads the team from an ESPN hockey box score", () => {
    const json = { boxscore: { players: [{ team: { abbreviation: "TB" }, statistics: [{ name: "forwards", keys: ["goals", "assists", "shotsTotal"], labels: [], athletes: [{ athlete: { displayName: "A B" }, stats: ["1", "0", "4"] }] }] }] }, header: { competitions: [{ status: { type: { completed: true } } }] } };
    expect(parseNhlLog(json)?.rows[0]?.team).toBe("TB");
  });
});

describe("chart marks", () => {
  it("colors last season's bars and adds a logo for another team", () => {
    const el = chartEl([10, 20], 15, null, false, false, [{ old: true, other: "LAL", sport: "nba" }, { old: false }]);
    const bars = el.querySelectorAll(".gc-bar");
    expect(bars[0]!.classList.contains("old")).toBe(true);
    expect(bars[1]!.classList.contains("old")).toBe(false);
    expect(el.querySelectorAll("img.gc-logo")).toHaveLength(1);
    expect(el.classList.contains("logos")).toBe(true);
    expect(teamLogo("nba", "LAL")).toBe("https://a.espncdn.com/i/teamlogos/nba/500/lal.png");
  });
});
