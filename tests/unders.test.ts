// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { parseOffer, type Offer } from "../src/data/linemate";
import { appendUnders, buildUnders, type UnderPick } from "../src/engine/unders";
import { renderUnders, underRecord } from "../src/ui/unders";

const odds = (american: number) => ({ american });
const now = new Date("2026-12-12T15:00:00Z");
const date = "2026-12-12";
const games = [{ id: 7, startUtc: "2026-12-13T00:00:00Z", away: "TBL", home: "PIT", state: "FUT" }];

const raw = (name: [string, string], market: string, under: Record<string, number>, over: object = {}) => ({
  type: "player",
  gameId: "20261212-TBL-PIT",
  timestamp: "2026-12-13T00:00:00.000+00:00",
  player: { firstName: name[0], lastName: name[1], fullName: name.join(" ") },
  team: { code: "TBL", name: "Lightning" },
  opposingTeam: { code: "PIT" },
  outcome: "over",
  line: 1.5,
  market: {
    name: market,
    books: {
      hardrock: {
        over: { current: { value: 1.5, odds: odds(-400), operatorData: { selectionId: "o1" } } },
        under: { alternates: Object.fromEntries(Object.entries(under).map(([v, a], i) => [v, { value: Number(v), odds: odds(a), operatorData: { selectionId: `u${i}` } }])) },
      },
    },
  },
  signals: [{ type: "RECENT_FORM", hitRecord: { games: 7, hits: 7, average: 3.1 } }],
  ...over,
});
const offer = (...a: Parameters<typeof raw>): Offer => parseOffer(raw(...a), "nhl")!;
const avgs = new Map([["jake guentzel", { sog: 2.73, points: 1.1 }], ["sam low", { sog: 3.4 }]]);

describe("NHL unders", () => {
  it("reads Hard Rock's under prices from a row", () => {
    expect(offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "1.5": 300, "2.5": -150 }).hrUnder!.map((r) => [r.value, r.american])).toEqual([[1.5, 300], [2.5, -150]]);
    expect(parseOffer({ ...raw(["Jake", "Guentzel"], "SHOTS_ON_GOAL", {}), market: { name: "SHOTS_ON_GOAL", books: { hardrock: { over: { current: { value: 1.5, odds: odds(-400) } } } } } }, "nhl")!.hrUnder).toBeUndefined();
  });

  it("lists the lowest higher line per player and market, and leaves out the lower lines", () => {
    const { picks } = buildUnders([offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "1.5": 300, "2.5": -150, "3.5": -300 }), offer(["Jake", "Guentzel"], "POINTS", { "0.5": 120 })], games, avgs, now, date);
    expect(picks.map((p) => [p.market, p.line, p.price, p.sid])).toEqual([["sog", 2.5, -150, "u1"]]);
    expect(picks[0]).toMatchObject({ side: "under", limitOdds: -150, seasonAvg: 2.73, aboveAvg: false, gameId: 7, recentAvg: 3.1 });
  });

  it("flags lines above the season average and lists them first, then over streaks at that line", () => {
    const lineAbove = offer(["Jake", "Guentzel"], "POINTS", { "1.5": -250 });
    const streak = offer(["Sam", "Low"], "SHOTS_ON_GOAL", { "2.5": 130 }, { line: 2.5 });
    const plain = offer(["Al", "Plain"], "ASSISTS", { "1.5": -300 }, { signals: [{ type: "RECENT_FORM", hitRecord: { games: 10, hits: 6 } }] });
    const { picks } = buildUnders([plain, streak, lineAbove], games, avgs, now, date);
    expect(picks.map((p) => p.player)).toEqual(["Jake Guentzel", "Sam Low", "Al Plain"]);
    expect(picks[0]!.aboveAvg).toBe(true);
    expect(picks[1]!.overStreak).toBe(7);
    expect(picks[2]).toMatchObject({ aboveAvg: false });
    expect(picks[2]!.seasonAvg).toBeUndefined();
    expect(picks[2]!.overStreak).toBeUndefined();
  });

  it("marks Linemate under streaks and lists them ahead of over streaks", () => {
    const overRun = offer(["Sam", "Low"], "SHOTS_ON_GOAL", { "2.5": 130 }, { line: 2.5 });
    const underRun = offer(["Al", "Plain"], "SHOTS_ON_GOAL", { "2.5": -200 }, { outcome: "under", line: 2.5, signals: [{ type: "RECENT_FORM", hitRecord: { games: 6, hits: 6 } }] });
    const { picks } = buildUnders([overRun, underRun], games, avgs, now, date);
    expect(picks.map((p) => [p.player, p.underStreak, p.overStreak])).toEqual([["Al Plain", 6, undefined], ["Sam Low", undefined, 7]]);
  });

  it("leaves out prices outside the window and games that have started or are not on the slate", () => {
    const steep = offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "2.5": -450 });
    const long = offer(["Sam", "Low"], "SHOTS_ON_GOAL", { "2.5": 300 });
    expect(buildUnders([steep, long], games, avgs, now, date).picks).toEqual([]);
    const ok = offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "2.5": -150 });
    expect(buildUnders([ok], [{ ...games[0]!, state: "LIVE" }], avgs, now, date).picks).toEqual([]);
    expect(buildUnders([ok], [], avgs, now, date).picks).toEqual([]);
  });

  it("keeps the first price listed and adds only new unders", () => {
    const first = buildUnders([offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "2.5": -150 })], games, avgs, now, date).picks;
    const { day } = appendUnders(null, date, first, now);
    const later = buildUnders([offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "2.5": -190 }), offer(["Sam", "Low"], "SHOTS_ON_GOAL", { "2.5": 110 })], games, avgs, now, date).picks;
    const { day: next, added } = appendUnders(day, date, later, now);
    expect(added).toBe(1);
    expect(next.picks.find((p) => p.player === "Jake Guentzel")!.price).toBe(-150);
  });

  it("keeps a record, and shows the list with its above-average record", async () => {
    const pick = (id: string, aboveAvg: boolean): UnderPick => ({ ...buildUnders([offer(["Jake", "Guentzel"], "SHOTS_ON_GOAL", { "2.5": -150 })], games, avgs, now, date).picks[0]!, id, aboveAvg });
    const picks = [pick("a", true), pick("b", false)];
    const grades = [{ pickId: "a", actual: 1, outcome: "win" as const, profitAtLimit: 0.67 }, { pickId: "b", actual: 4, outcome: "loss" as const, profitAtLimit: -1 }];
    expect(underRecord(picks.map((p) => ({ pick: p, grade: grades.find((g) => g.pickId === p.id) })))).toMatchObject({ won: 1, lost: 1, push: 0 });
    const view = document.createElement("main");
    await renderUnders(view, undefined, { index: async () => ({ dates: [date] }), day: async () => ({ date, generatedAt: "", picks }), grades: async () => ({ date, gradedAt: "", grades }) }, now);
    expect(view.textContent).toContain("All: 1-1, -0.33 units");
    expect(view.textContent).toContain("NHL above season average: 1-0, +0.67 units");
    expect(view.textContent).toContain("NHL · Jake Guentzel under 2.5 shots on goal");
    const empty = document.createElement("main");
    await renderUnders(empty, undefined, { index: async () => null, day: async () => null, grades: async () => null }, now);
    expect(empty.textContent).toContain("No unders listed yet.");
  });
});

describe("NBA unders", () => {
  const nbaGames = [{ id: 401, startUtc: "2026-12-13T00:30:00Z", away: "TBL", home: "PIT", state: "pre" }];
  const nbaOffer = (name: [string, string], market: string, under: Record<string, number>, over: object = {}): Offer => parseOffer(raw(name, market, under, over), "nba")!;
  const nbaAvgs = new Map([["bones hyland", { points: 12.0, rebounds: 1.9, assists: 3.2, threes: 2.4 }]]);

  it("lists only lines above the season average, at the lowest such line", () => {
    const pts = nbaOffer(["Bones", "Hyland"], "POINTS", { "11.5": -150, "12.5": -120, "14.5": 140 });
    const { picks, log } = buildUnders([pts], nbaGames, nbaAvgs, now, date, "nba");
    expect(picks.map((p) => [p.sport, p.market, p.line, p.price, p.aboveAvg, p.seasonAvg])).toEqual([["nba", "points", 12.5, -120, true, 12]]);
    expect(picks[0]!.id).toBe(`${date}-u-nba-401-b-hyland-points-12.5`);
    expect(log[0]).toMatch(/^NBA unders/);
  });

  it("adds up combined markets from their parts, and skips players without a season average", () => {
    const pr = nbaOffer(["Bones", "Hyland"], "POINTS_PLUS_REBOUNDS", { "13.5": -160, "14.5": -130 });
    const unknown = nbaOffer(["No", "Average"], "POINTS", { "20.5": -110 });
    const { picks } = buildUnders([pr, unknown], nbaGames, nbaAvgs, now, date, "nba");
    expect(picks.map((p) => [p.player, p.market, p.line, p.seasonAvg])).toEqual([["Bones Hyland", "pr", 14.5, 13.9]]);
  });

  it("leaves out a player whose every under line is at or below his season average", () => {
    const low = nbaOffer(["Bones", "Hyland"], "ASSISTS", { "2.5": -200, "3.0": -150 });
    expect(buildUnders([low], nbaGames, nbaAvgs, now, date, "nba").picks).toEqual([]);
  });
});

describe("NFL unders", () => {
  const nflGames = [{ id: 9, startUtc: "2026-12-13T21:25:00Z", away: "NYG", home: "SEA", state: "FUT" }];
  const nflRow = (price: Record<string, number>) => ({ ...raw(["Test", "Back"], "RUSHING_YARDS", price), gameId: "x", team: { code: "SEA", name: "Seahawks" }, opposingTeam: { code: "NYG" }, signals: [] });
  const nflAvgs = new Map([["test back", { rushYds: 60.6, recYds: 20 }]]);
  const day = "2026-12-13";
  const at = new Date("2026-12-13T14:00:00Z");
  it("lists the lowest under above the season average", () => {
    const o = parseOffer(nflRow({ "50.5": 120, "64.5": -130, "70.5": -200 }), "nfl")!;
    const { picks } = buildUnders([o], nflGames, nflAvgs, at, day, "nfl");
    expect(picks).toHaveLength(1);
    expect(picks[0]).toMatchObject({ sport: "nfl", market: "rushYds", line: 64.5, price: -130, aboveAvg: true });
  });
  it("skips a player with no season average", () => {
    const o = parseOffer(nflRow({ "64.5": -130 }), "nfl")!;
    expect(buildUnders([o], nflGames, new Map(), at, day, "nfl").picks).toEqual([]);
  });
});
