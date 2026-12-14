import { describe, expect, it } from "vitest";
import { MATCHUP_RULE, MATCHUP_RULE_NHL_NO_MIN, MATCHUP_RULE_NHL_WIDE, refreshMatchupDays, type MatchupInputs } from "../src/engine/daily3matchup";
import { nhlWidePool } from "../src/engine/widepool";
import type { Offer } from "../src/data/linemate";
import type { HandedPick } from "../src/engine/types";

const now = new Date("2026-12-15T15:00:00Z");
const games = [
  { id: 101, startUtc: "2026-12-16T00:00:00Z", away: "BOS", home: "TOR", state: "FUT" },
  { id: 102, startUtc: "2026-12-16T00:30:00Z", away: "NYR", home: "PHI", state: "FUT" },
  { id: 103, startUtc: "2026-12-16T01:00:00Z", away: "EDM", home: "VAN", state: "FUT" },
  { id: 104, startUtc: "2026-12-15T14:00:00Z", away: "DAL", home: "CHI", state: "LIVE" },
];
const offer = (fullName: string, team: string, opponent: string, marketName: string, over: Partial<Offer> = {}): Offer =>
  ({ sport: "nhl", gameId: 1, startUtc: "", fullName, key: fullName, team, opponent, marketName, side: "over", ladder: [], hr: [{ value: 0.5, american: -300, book: "Hard Rock", sid: "s1" }], line: 0.5, ...over }) as Offer;

describe("wider NHL pool for the test Daily 3", () => {
  it("takes every Hard Rock 1+ shot and point line in an open game, and skips the rest", () => {
    const offers = [
      offer("Ann Alpha", "BOS", "TOR", "SHOTS_ON_GOAL", { recent: { games: 10, hits: 10 } }),
      offer("Ben Beta", "PHI", "NYR", "POINTS", { recent: { games: 10, hits: 7 } }),
      offer("Cal Gamma", "EDM", "VAN", "ASSISTS"),
      offer("Dan Delta", "DAL", "CHI", "SHOTS_ON_GOAL"),
      offer("Eve Eps", "VAN", "EDM", "SHOTS_ON_GOAL", { hr: [{ value: 0.5, american: -300, book: "Hard Rock" }] }),
      offer("Fay Phi", "TOR", "BOS", "SHOTS_ON_GOAL", { hr: [{ value: 1.5, american: 120, book: "Hard Rock", sid: "s2" }] }),
    ];
    const picks = nhlWidePool(offers, games, "2026-12-15", now);
    expect(picks.map((p) => [p.player, p.market, p.gameId])).toEqual([["Ann Alpha", "sog", 101], ["Ben Beta", "points", 102]]);
    expect(picks[0]!.streak).toBe(10);
    expect(picks[1]!.streak).toBeUndefined();
    expect(picks[0]!.id).toBe("2026-12-15-w-nhl-101-ann-alpha-sog-0.5");
    expect(picks[0]!.price).toBe(-300);
  });
  it("leaves out a line the streak list already has", () => {
    const have = [{ sport: "nhl", player: "Ann Alpha", market: "sog", line: 0.5 } as HandedPick];
    expect(nhlWidePool([offer("Ann Alpha", "BOS", "TOR", "SHOTS_ON_GOAL")], games, "2026-12-15", now, have)).toHaveLength(0);
  });
  it("lets the wider pool build an NHL test ticket by the same 35% rule, and marks the rule", () => {
    const wide = nhlWidePool([offer("Ann Alpha", "BOS", "TOR", "SHOTS_ON_GOAL"), offer("Ben Beta", "PHI", "NYR", "SHOTS_ON_GOAL"), offer("Cal Gamma", "EDM", "VAN", "POINTS", { hr: [{ value: 0.5, american: -260, book: "Hard Rock", sid: "s3" }] })], games, "2026-12-15", now);
    const avg = new Map([["Ann Alpha", 3.2], ["Ben Beta", 2.9], ["Cal Gamma", 1.5]]);
    const x: Omit<MatchupInputs, "sport"> = { minutes: new Map(), spreads: new Map(), listed: () => false, now, seasonAvg: (p) => avg.get(p.player), oppRank: () => undefined };
    expect(refreshMatchupDays([], "2026-12-15", [], ["nhl"], x).days).toHaveLength(0);
    const { days } = refreshMatchupDays([], "2026-12-15", [], ["nhl"], x, [], { nhl: wide });
    expect(days).toHaveLength(1);
    expect(days[0]!.rule).toBe(MATCHUP_RULE_NHL_NO_MIN);
    expect(days[0]!.legs.map((p) => p.player).sort()).toEqual(["Ann Alpha", "Ben Beta", "Cal Gamma"]);
    expect(MATCHUP_RULE).not.toBe(MATCHUP_RULE_NHL_WIDE);
  });
  it("builds an NHL test ticket that pays under +100, but keeps the minimum for other sports", () => {
    const steep = (n: string, t: string, o: string) => offer(n, t, o, "SHOTS_ON_GOAL", { hr: [{ value: 0.5, american: -500, book: "Hard Rock", sid: "s9" }] });
    const wide = nhlWidePool([steep("Ann Alpha", "BOS", "TOR"), steep("Ben Beta", "PHI", "NYR"), steep("Cal Gamma", "EDM", "VAN")], games, "2026-12-15", now);
    const x: Omit<MatchupInputs, "sport"> = { minutes: new Map(), spreads: new Map(), listed: () => false, now, seasonAvg: () => 3, oppRank: () => undefined };
    const { days } = refreshMatchupDays([], "2026-12-15", [], ["nhl"], x, [], { nhl: wide });
    expect(days).toHaveLength(1);
    expect(days[0]!.legs).toHaveLength(3);
    const nba = wide.map((p) => ({ ...p, sport: "nba" as const, id: p.id + "b" }));
    expect(refreshMatchupDays([], "2026-12-15", [], ["nba"], { ...x, minutes: new Map([["ann alpha", 35], ["ben beta", 35], ["cal gamma", 35]]) }, [], { nba }).days).toHaveLength(0);
  });
});
