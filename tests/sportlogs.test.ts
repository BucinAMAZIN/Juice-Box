// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildRecentSport, seriesOf } from "../src/engine/gamelog";
import { parseNflLog, parseNhlLog } from "../src/data/gamelogs";
import { detailPanel } from "../src/ui/detail";
import { setRecent } from "../src/ui/recent";

const nhl = { header: { competitions: [{ status: { type: { completed: true } } }] }, boxscore: { players: [{ statistics: [{ name: "forwards", keys: ["goals", "assists", "shotsTotal", "timeOnIce"], athletes: [{ athlete: { displayName: "Connor McDavid" }, stats: ["1", "2", "5", "21:30"] }] }, { name: "goalies", keys: ["saves"], athletes: [{ athlete: { displayName: "G Tender" }, stats: ["20"] }] }] }] } };

describe("hockey and football game logs", () => {
  it("reads skater shots, points and ice time, and skips goalies", () => {
    const r = parseNhlLog(nhl)!;
    expect(r.final).toBe(true);
    expect(r.rows).toEqual([{ name: "Connor McDavid", minutes: 21.5, sog: 5, goals: 1, assists: 2, points: 3 }]);
    expect(parseNhlLog({})).toBeNull();
    expect(parseNflLog({})).toBeNull();
  });
  it("builds a last-games file and the series for each market", () => {
    const logs = { "2026-12-01": { games: { a: [{ name: "Connor McDavid", minutes: 20, sog: 4, points: 1, goals: 0, assists: 1 }] } }, "2026-12-03": { games: { b: [{ name: "Connor McDavid", minutes: 22, sog: 6, points: 2, goals: 1, assists: 1 }] } } };
    const f = buildRecentSport(logs, "t");
    const g = f.players["connor mcdavid"]!;
    expect(seriesOf(g, "sog")).toEqual([4, 6]);
    expect(seriesOf(g, "points")).toEqual([1, 2]);
    const fb = buildRecentSport({ "2026-12-01": { games: { a: [{ name: "A B", rushYds: 50, recYds: 30, receptions: 4 }] } } }, "t").players["a b"]!;
    expect(seriesOf(fb, "rushRecYds")).toEqual([80]);
  });
  it("shows the chart and an ice-time strip on an NHL pick, and no strip for football", () => {
    const logs = { "2026-12-01": { games: { a: [{ name: "Connor McDavid", minutes: 20, sog: 4, points: 1, goals: 0, assists: 1 }] } } };
    setRecent(buildRecentSport(logs, "t"), "nhl");
    const d = detailPanel({ sport: "nhl", market: "sog", player: "Connor McDavid", line: 2.5, side: "over" } as never)!;
    expect(d.panel.querySelector(".gc")).not.toBeNull();
    expect(d.panel.textContent).toContain("TIME ON ICE");
    setRecent(buildRecentSport({ "2026-12-01": { games: { a: [{ name: "Some Back", rushYds: 50 }] } } }, "t"), "nfl");
    const n = detailPanel({ sport: "nfl", market: "rushYds", player: "Some Back", line: 40.5, side: "over" } as never)!;
    expect(n.panel.querySelector(".gc")).not.toBeNull();
    expect(n.panel.querySelector(".mstrip")!.hasAttribute("hidden")).toBe(true);
  });
});
