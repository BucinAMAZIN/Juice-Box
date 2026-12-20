/**
 * NHL unders: a separate, tracked list of under bets on the higher lines (under 2.5+ shots on goal,
 * under 1.5 points, under 1.5 assists), priced at Hard Rock. It never feeds the Daily 3: it is kept
 * on its own until its graded record shows whether it holds up.
 * Why: in graded streak history (Nov 21 to Dec 11) the over on 3+ shots lost 16 of 26 times while
 * its price said it would lose about 44% of the time. Lines above a player's season average are
 * flagged and listed first, because the user wants that idea tracked; in the same history those
 * unders won about as often as their price said, so the flag is not yet an edge.
 * NBA unders are added on the user's yes (Dec 12): only lines above the player's season average, in
 * every NBA prop market. In the same history those unders won 105 of 169 times (62%) when about 49%
 * would break even, nearly all of them on players riding an over streak.
 */
import { easternDate } from "../data/autograde";
import { normalizeTeam, type Offer, type Rung } from "../data/linemate";
import { hardRockUrl } from "../data/hardrock";
import { lookupByName } from "../data/names";
import { impliedProb } from "../core/odds";
import { STREAK_MARKETS_LM, type GameRef } from "./streaks";

export type UnderSport = "nhl" | "nba" | "nfl";
export type NhlUnderMarket = "sog" | "points" | "assists";
export type NbaUnderMarket = "points" | "rebounds" | "assists" | "threes" | "pr" | "pa" | "ra" | "pra";
export type NflUnderMarket = "passYds" | "rushYds" | "recYds" | "receptions" | "rushRecYds";
export type UnderMarket = NhlUnderMarket | NbaUnderMarket | NflUnderMarket;
const NBA_UNDER_OK: Record<NbaUnderMarket, true> = { points: true, rebounds: true, assists: true, threes: true, pr: true, pa: true, ra: true, pra: true };
/** Linemate market names per sport, mapped to ours. */
export const UNDER_MARKETS: Record<UnderSport, Record<string, UnderMarket>> = {
  nhl: { SHOTS_ON_GOAL: "sog", POINTS: "points", ASSISTS: "assists" },
  // Unders keep their own prop types: the added ones (Dec 20) have no season average yet, and an under here needs one.
  nba: Object.fromEntries(Object.entries(STREAK_MARKETS_LM.nba).filter(([, m]) => m in NBA_UNDER_OK)) as Record<string, NbaUnderMarket>,
  nfl: Object.fromEntries(Object.entries(STREAK_MARKETS_LM.nfl).filter(([, m]) => ["passYds", "rushYds", "recYds", "receptions", "rushRecYds", "passTds", "tds"].includes(m))) as Record<string, NflUnderMarket>,
};
export const UNDER_MARKETS_LM = UNDER_MARKETS.nhl;
/** NHL: lowest line an under is listed at, per market: 2.5 is "under 3 shots", 1.5 is "under 2 points or assists". */
export const UNDER_MIN_LINE: Record<NhlUnderMarket, number> = { sog: 2.5, points: 1.5, assists: 1.5 };
/** NBA combined markets, added up from the season averages of their parts. */
const NBA_PARTS: Record<NbaUnderMarket, Array<"points" | "rebounds" | "assists" | "threes">> = {
  points: ["points"], rebounds: ["rebounds"], assists: ["assists"], threes: ["threes"],
  pr: ["points", "rebounds"], pa: ["points", "assists"], ra: ["rebounds", "assists"], pra: ["points", "rebounds", "assists"],
};
export function seasonAvgFor(sport: UnderSport, market: UnderMarket, rec: Partial<Record<string, number>> | undefined): number | undefined {
  if (!rec) return undefined;
  if (sport === "nhl") return rec[market] ?? undefined;
  if (sport === "nfl") {
    if (market === "rushRecYds") return rec.rushYds != null && rec.recYds != null ? rec.rushYds + rec.recYds : undefined;
    return rec[market] ?? undefined;
  }
  // The steals props (Dec 20) read their own averages; a double-double has none.
  if ((market as string) === "steals") return rec.steals ?? undefined;
  if ((market as string) === "stocks") return rec.steals != null && rec.blocks != null ? rec.steals + rec.blocks : undefined;
  if (!NBA_PARTS[market as NbaUnderMarket]) return undefined;
  const parts = NBA_PARTS[market as NbaUnderMarket].map((m) => rec[m]);
  return parts.some((v) => v == null) ? undefined : parts.reduce<number>((a, v) => a + v!, 0);
}
/** Hard Rock under prices outside this window are left off: too steep to be worth it, or too long to be a real lean. */
export const UNDER_PRICE_MIN = -400;
export const UNDER_PRICE_MAX = 250;
/** Fewest straight games over a line that counts as an over streak, the same as the streaks list. */
export const OVER_STREAK = 5;
const LEAD_MINUTES = 10;

export interface UnderPick {
  id: string;
  createdAt: string;
  gameStart: string;
  gameId: number;
  sport: UnderSport;
  kind: "under";
  player: string;
  team: string;
  opponent: string;
  teamName?: string;
  market: UnderMarket;
  /** Half-point line: the bet wins when the player finishes below it. */
  line: number;
  side: "under";
  /** Hard Rock's under price when the pick was listed. limitOdds repeats it so the shared grader can settle it. */
  price: number;
  limitOdds: number;
  modelProb: number;
  mean: number;
  book: "Hard Rock";
  sid?: string;
  url?: string;
  /** The player's season average in this stat, when known. */
  seasonAvg?: number;
  /** The line sits above the season average. Listed first. */
  aboveAvg: boolean;
  /** Straight games the player has stayed under this same line, from Linemate's under rows, when 5+. */
  underStreak?: number;
  /** Straight games the player has gone over this same line, when he is on an over streak of 5+. */
  overStreak?: number;
  /** Linemate's recent average in this stat. */
  recentAvg?: number;
  /** Hard Rock's over price at the same line, and whether his team is at home. Record only. */
  overPrice?: number;
  home?: boolean;
  note: string;
}

export interface UnderDay {
  date: string;
  generatedAt: string;
  picks: UnderPick[];
}

const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const round2 = (n: number): number => Math.round(n * 100) / 100;

/** Rank: lines above the season average first, then under streaks, then over streaks to fade, then the shorter price. */
export const underOrder = (a: UnderPick, b: UnderPick): number =>
  Number(b.aboveAvg) - Number(a.aboveAvg) || (b.underStreak ?? 0) - (a.underStreak ?? 0) || (b.overStreak ?? 0) - (a.overStreak ?? 0) || a.price - b.price || a.id.localeCompare(b.id);

/**
 * One under per player and market, for a game today that has not started, priced inside the window.
 * NHL: the lowest Hard Rock under line at or above that market's minimum.
 * NBA and NFL: the lowest Hard Rock under line above the player's season average; no average, no pick.
 */
export function buildUnders(
  offers: Offer[],
  games: GameRef[],
  seasonAvgs: Map<string, Partial<Record<string, number>>>,
  now: Date,
  date: string,
  sport: UnderSport = "nhl",
): { picks: UnderPick[]; log: string[] } {
  const markets = UNDER_MARKETS[sport];
  const cutoff = now.getTime() + LEAD_MINUTES * 60_000;
  const open = games.filter((g) => /^(pre|fut)$/i.test(g.state) && Date.parse(g.startUtc) > cutoff && easternDate(g.startUtc) === date);
  const gameFor = (team: string, opp: string): GameRef | undefined =>
    open.find((g) => {
      const a = normalizeTeam(g.away);
      const h = normalizeTeam(g.home);
      return (a === team && h === opp) || (a === opp && h === team);
    });

  // Gather every row for a player and market: the under ladder, over streaks by line, and the row details.
  const groups = new Map<string, { first: Offer; market: UnderMarket; under: Map<number, Rung>; streakAt: Map<number, number>; underAt: Map<number, number> }>();
  for (const o of offers) {
    const market = markets[o.marketName];
    if (!market) continue;
    const key = `${o.key}|${o.team}|${market}`;
    const g = groups.get(key) ?? { first: o, market, under: new Map(), streakAt: new Map(), underAt: new Map() };
    groups.set(key, g);
    for (const r of o.hrUnder ?? []) if (!g.under.has(r.value)) g.under.set(r.value, r);
    if (o.line != null && o.recent && o.recent.games >= OVER_STREAK && o.recent.hits === o.recent.games) {
      const at = o.side === "over" ? g.streakAt : g.underAt;
      at.set(o.line, Math.max(at.get(o.line) ?? 0, o.recent.games));
    }
  }

  let noGame = 0;
  let noLine = 0;
  let outOfRange = 0;
  const out: UnderPick[] = [];
  let noAvg = 0;
  for (const { first: o, market, under, streakAt, underAt } of groups.values()) {
    const avg = seasonAvgFor(sport, market, lookupByName(seasonAvgs, o.fullName));
    if (sport !== "nhl" && avg == null) {
      noAvg++;
      continue;
    }
    const floor = (r: Rung): boolean => (sport === "nhl" ? r.value >= UNDER_MIN_LINE[market as NhlUnderMarket] - 1e-9 : r.value > avg!);
    const rung = [...under.values()].filter(floor).sort((a, b) => a.value - b.value)[0];
    if (!rung) {
      noLine++;
      continue;
    }
    const game = gameFor(o.team, o.opponent);
    if (!game) {
      noGame++;
      continue;
    }
    if (rung.american < UNDER_PRICE_MIN || rung.american > UNDER_PRICE_MAX) {
      outOfRange++;
      continue;
    }
    const overRung = o.hr.find((r) => Math.abs(r.value - rung.value) < 1e-9);
    const overStreak = streakAt.get(rung.value);
    const underStreak = underAt.get(rung.value);
    const aboveAvg = avg != null && rung.value > avg;
    const why = [aboveAvg ? `line is above his season average of ${round2(avg!)}` : "", underStreak ? `under ${rung.value} in ${underStreak} straight` : "", overStreak ? `over ${rung.value} in ${overStreak} straight` : ""].filter(Boolean).join("; ");
    out.push({
      id: `${date}-u-${sport}-${game.id}-${slug(o.key)}-${market}-${rung.value}`,
      createdAt: now.toISOString(),
      gameStart: game.startUtc,
      gameId: game.id,
      sport,
      kind: "under",
      player: o.fullName,
      team: o.team,
      opponent: o.opponent,
      ...(o.teamName ? { teamName: o.teamName } : {}),
      market,
      line: rung.value,
      side: "under",
      price: rung.american,
      limitOdds: rung.american,
      modelProb: impliedProb(rung.american),
      mean: rung.value,
      book: "Hard Rock",
      ...(rung.sid ? { sid: rung.sid, url: hardRockUrl([rung.sid]) } : {}),
      ...(avg != null ? { seasonAvg: round2(avg) } : {}),
      aboveAvg,
      ...(underStreak ? { underStreak } : {}),
      ...(overStreak ? { overStreak } : {}),
      ...(o.avg != null ? { recentAvg: round2(o.avg) } : {}),
      ...(overRung ? { overPrice: overRung.american } : {}),
      home: normalizeTeam(game.home) === o.team,
      note: `Under ${rung.value}${why ? `: ${why}` : ""}.`,
    });
  }
  out.sort(underOrder);
  const log = [`${sport.toUpperCase()} unders: ${groups.size} player markets, ${sport !== "nhl" ? `${noAvg} without a season average, ${noLine} without a Hard Rock under above the season average` : `${noLine} without a Hard Rock under at the higher lines`}, ${noGame} without an open game, ${outOfRange} priced outside ${UNDER_PRICE_MIN} to +${UNDER_PRICE_MAX}, ${out.length} listed (${out.filter((p) => p.aboveAvg).length} above the season average, ${out.filter((p) => p.underStreak).length} on an under streak)`];
  return { picks: out, log };
}

/** Add new unders to the saved day. Saved rows are never changed, so the first price listed is the one graded. */
export function appendUnders(saved: UnderDay | null, date: string, fresh: UnderPick[], now: Date): { day: UnderDay; added: number } {
  const have = new Set((saved?.picks ?? []).map((p) => p.id));
  const add = fresh.filter((p) => !have.has(p.id));
  const picks = [...(saved?.picks ?? []), ...add].sort(underOrder);
  return { day: { date, generatedAt: add.length > 0 || !saved ? now.toISOString() : saved.generatedAt, picks }, added: add.length };
}
