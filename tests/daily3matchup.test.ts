import { describe, expect, it } from "vitest";
import { MATCHUP_RULE_NBA_MINUS_115, cushion, refreshMatchupDays, selectMatchupDaily3, type MatchupInputs } from "../src/engine/daily3matchup";
import { breakEven, buildCells, categoryKeys, hitRateFor, type HitRow } from "../src/engine/hitrate";
import type { HandedPick } from "../src/engine/types";

const now = new Date("2026-12-12T14:00:00Z");
const mins = new Map<string, number>();
const leg = (id: string, gameId: number, over: Partial<HandedPick> = {}): HandedPick => (mins.set(`player ${id}`, 35), { id, createdAt: "", gameStart: "2026-12-13T00:00Z", gameId, sport: "nba", kind: "streak", player: `Player ${id}`, team: `T${gameId}`, opponent: `O${gameId}`, market: "points", line: 9.5, side: "over", modelProb: 0.75, limitOdds: -300, mean: 9.5, price: -300, sid: "1", streak: 8, note: "", ...over });
const avg = new Map<string, number>();
const rank = new Map<string, number>();
const x: MatchupInputs = { minutes: mins, spreads: new Map(), listed: () => false, now, seasonAvg: (p) => avg.get(p.id), oppRank: (p) => rank.get(p.id) };

describe("test daily 3 by the numbers", () => {
  it("needs the season average 35% above what the leg needs, and ranks the biggest cushion first", () => {
    expect(cushion(leg("a", 1), 13.5)).toBeCloseTo(0.35);
    avg.set("a", 20).set("b", 15).set("c", 14).set("d", 13).set("e", 30);
    const legs = selectMatchupDaily3([leg("a", 1), leg("b", 2), leg("c", 3), leg("d", 4), leg("e", 1)], x)!;
    // d is under 35%; e beats a in game 1.
    expect(legs.map((p) => p.id)).toEqual(["e", "b", "c"]);
  });
  it("breaks a tie on cushion with the opponent that allows the most", () => {
    avg.set("p", 15).set("q", 15).set("r", 15).set("s", 15);
    rank.set("p", 20).set("q", 2).set("r", 5).set("s", 9);
    const legs = selectMatchupDaily3([leg("p", 1), leg("q", 2), leg("r", 3), leg("s", 4)], x)!;
    expect(legs.map((p) => p.id)).toEqual(["q", "r", "s"]);
  });
  it("keeps the live limits: price window, Hard Rock, minutes, NHL 1+ shot only", () => {
    for (const id of ["oka", "okb", "steep", "nohr", "bench", "sogtwo"]) avg.set(id, 20);
    mins.set("player bench", 20);
    const picks = [leg("oka", 1), leg("okb", 2), leg("steep", 3, { price: -600 }), leg("nohr", 4, { sid: undefined }), leg("bench", 5), leg("sogtwo", 6, { sport: "nhl", market: "sog", line: 1.5 })];
    mins.set("player bench", 20);
    expect(selectMatchupDaily3(picks, x)).toBeNull();
    expect(selectMatchupDaily3(picks, { ...x, sport: "multi" })).toBeNull();
  });
  it("swaps out the steepest leg until the ticket pays +100", () => {
    for (const id of ["ha", "hb", "hc", "hd"]) avg.set(id, 20);
    avg.set("ha", 40);
    const legs = selectMatchupDaily3([leg("ha", 1, { price: -550 }), leg("hb", 2, { price: -450 }), leg("hc", 3, { price: -450 }), leg("hd", 4, { price: -260 })], x)!;
    expect(legs.map((p) => p.id)).not.toContain("ha");
  });
  it("lets the NBA test ticket pay as little as -115, while Multi keeps +100 (Dec 20)", () => {
    for (const id of ["ma", "mb", "mc"]) avg.set(id, 20);
    // -500, -450, -300 pays about -105: short of +100, but better than -115.
    const picks = [leg("ma", 1, { price: -500 }), leg("mb", 2, { price: -450 }), leg("mc", 3, { price: -300 })];
    const nba = refreshMatchupDays([], "2026-12-12", picks, ["nba"], x).days;
    expect(nba[0]!.legs.map((p) => p.id).sort()).toEqual(["ma", "mb", "mc"]);
    expect(nba[0]!.rule).toBe(MATCHUP_RULE_NBA_MINUS_115);
    expect(refreshMatchupDays([], "2026-12-12", picks, ["multi"], x).days).toHaveLength(0);
    // -550, -550, -400 pays about -137: short of -115, so no NBA ticket.
    const steep = [leg("ma", 1, { price: -550 }), leg("mb", 2, { price: -550 }), leg("mc", 3, { price: -400 })];
    expect(refreshMatchupDays([], "2026-12-12", steep, ["nba"], x).days).toHaveLength(0);
  });
  it("builds a late ticket from games already started, flags it, and skips games that began over 3 hours ago", () => {
    for (const id of ["la", "lb", "lc", "old"]) avg.set(id, 20);
    const live = (id: string, g: number, start = "2026-12-12T13:00Z") => leg(id, g, { gameStart: start });
    const rows = [live("la", 1), live("lb", 2), live("lc", 3), live("old", 4, "2026-12-12T08:00Z")];
    const { days } = refreshMatchupDays([], "2026-12-12", [], ["nba"], x, rows);
    expect(days[0]!.late).toBe(true);
    expect(days[0]!.legs.map((p) => p.id).sort()).toEqual(["la", "lb", "lc"]);
    expect(refreshMatchupDays([], "2026-12-12", [], ["nba"], x, [live("la", 1), live("old", 4, "2026-12-12T08:00Z")]).days).toHaveLength(0);
    expect(refreshMatchupDays([], "2026-12-12", [leg("la", 1), leg("lb", 2), leg("lc", 3)], ["nba"], x, rows).days[0]!.late).toBeUndefined();
  });
  it("writes its own days and leaves a started ticket alone", () => {
    for (const id of ["a", "b", "c"]) avg.set(id, 20);
    const { days } = refreshMatchupDays([], "2026-12-12", [leg("a", 1), leg("b", 2), leg("c", 3)], ["nba"], x);
    expect(days).toHaveLength(1);
    expect(days[0]!.legs).toHaveLength(3);
    const started = { ...days[0]!, legs: days[0]!.legs.map((p) => ({ ...p, gameStart: "2026-12-12T13:00Z" })) };
    expect(refreshMatchupDays([started], "2026-12-12", [leg("z", 9)], ["nba"], x).days[0]).toBe(started);
  });
});

describe("hit rates", () => {
  const row = (over: Partial<HitRow>): HitRow => ({ sport: "nba", market: "rebounds", line: 7.5, seasonAvg: 13, minutes: 35, oppRank: 3, oppOf: 30, wentOver: true, ...over });
  it("uses the most specific category with enough picks, else a broader one", () => {
    const rows = [...Array.from({ length: 20 }, (_, i) => row({ wentOver: i < 18 })), ...Array.from({ length: 10 }, () => row({ oppRank: 25, wentOver: false }))];
    const cells = buildCells(rows);
    const top = hitRateFor(cells, row({}))!;
    expect(top).toMatchObject({ n: 20, hits: 18 });
    expect(top.label).toBe("NBA rebounds overs · avg 50%+ over the line · 34+ min · opponent allows the most (top third)");
    // Only 10 against bottom-third defenses, so it falls back to the stat, cushion and minutes: 18 of 30.
    expect(hitRateFor(cells, row({ oppRank: 25 }))).toMatchObject({ n: 30, hits: 18 });
    expect(hitRateFor(cells, row({ oppRank: 25 }), "under")).toMatchObject({ n: 30, hits: 12 });
  });
  it("splits NHL 1+ and 2+ shots and needs a season average", () => {
    expect(categoryKeys({ sport: "nhl", market: "sog", line: 1.5, seasonAvg: 3 })[0]).toBe("nhl:sog:1.5|g50");
    expect(categoryKeys({ sport: "nhl", market: "sog", line: 1.5 })).toEqual([]);
  });
  it("gives the break-even rate a price needs", () => {
    expect(breakEven(-350)).toBeCloseTo(0.778, 3);
    expect(breakEven(150)).toBeCloseTo(0.4, 3);
  });
});
