// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { buildRecent, lastN, seriesOf } from "../src/engine/gamelog";
import { gapIndex, gapOf, gapStats } from "../src/engine/gap";
import { detailPanel, miniBars } from "../src/ui/detail";
import { setGaps, setRecent } from "../src/ui/recent";
import { setSeasonAvgs } from "../src/ui/seasonavg";

const box = (name: string, minutes: number, points: number, rebounds = 0, assists = 0) => ({ name, minutes, points, rebounds, assists, threes: 0 });
const logs = {
  "2026-12-01": { games: { g1: [box("Tyrese Maxey", 35, 20, 4, 6), box("Bench Guy", 0, 0)] } },
  "2026-12-03": { games: { g2: [box("Tyrese Maxey", 33, 25, 3, 4)] } },
  "2026-12-05": { games: { g3: [box("Tyrese Maxey", 36, 30, 5, 8)] } },
};

describe("game logs", () => {
  it("keeps each player's games oldest first and skips players who did not play", () => {
    const r = buildRecent(logs, "t");
    expect(r.players["tyrese maxey"]!.map((g) => g.d)).toEqual(["2026-12-01", "2026-12-03", "2026-12-05"]);
    expect(r.players["bench guy"]).toBeUndefined();
  });
  it("keeps only the most recent games", () => {
    expect(buildRecent(logs, "t", 2).players["tyrese maxey"]!.map((g) => g.d)).toEqual(["2026-12-03", "2026-12-05"]);
  });
  it("turns a market into one number per game", () => {
    const g = buildRecent(logs, "t").players["tyrese maxey"]!;
    expect(seriesOf(g, "points")).toEqual([20, 25, 30]);
    expect(seriesOf(g, "ra")).toEqual([10, 7, 13]);
    expect(seriesOf(g, "sog")).toBeNull();
  });
  it("asking for more games than were played returns what exists", () => {
    expect(lastN([1, 2, 3, 4, 5, 6], 10)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(lastN([1, 2, 3, 4, 5, 6], 3)).toEqual([4, 5, 6]);
  });
});

describe("gap to line", () => {
  it("measures the season average against what the over needs", () => {
    expect(gapOf(3.5, 5.6)).toBeCloseTo(0.4, 5); // needs 4
    expect([0.1, 0.2, 0.4, 0.8].map(gapIndex)).toEqual([0, 1, 2, 3]);
  });
  it("counts hits and the price's break-even per tier", () => {
    const rows = [
      { sport: "nba", line: 3.5, seasonAvg: 5.6, price: -300, won: true },
      { sport: "nba", line: 3.5, seasonAvg: 5.6, price: -300, won: false },
    ];
    const s = gapStats(rows).get("nba")![2]!;
    expect(s.n).toBe(2);
    expect(s.hits).toBe(1);
    expect(s.need).toBeCloseTo(0.75, 5);
  });
});

describe("pick detail panel", () => {
  const pick = { sport: "nba", market: "points", player: "Tyrese Maxey", line: 22.5, side: "over" } as never;
  it("shows the gap and a chart with a game switch, and the switch changes the bar count", () => {
    setSeasonAvgs({ nba: { "tyrese maxey": { points: 27.5, rebounds: 4, assists: 6, threes: 1 } } });
    setRecent(buildRecent(logs, "t"));
    setGaps(new Map());
    const d = detailPanel(pick)!;
    document.body.append(d.toggle, d.panel);
    expect(d.panel.hidden).toBe(true);
    d.toggle.click();
    expect(d.panel.hidden).toBe(false);
    expect(d.panel.textContent).toContain("Gap +20%");
    expect(d.panel.querySelectorAll(".gc-bar").length).toBe(3); // only 3 games on file, so asking for 10 gives 3
    d.panel.querySelector<HTMLButtonElement>('button[data-n="3"]')!.click();
    expect(d.panel.querySelectorAll(".gc-bar").length).toBe(3);
    expect(d.panel.textContent).not.toContain("Only 3 games on file");
    expect(miniBars(pick)).not.toBeNull();
  });
  it("shows nothing for a player we have no numbers on", () => {
    setSeasonAvgs({});
    setRecent(null);
    expect(detailPanel({ ...(pick as object), player: "Nobody Known" } as never)).toBeNull();
  });
});
