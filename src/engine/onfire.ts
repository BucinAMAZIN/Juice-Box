/**
 * On Fire: every over that has cleared its line in 80% or more of a player's recent games, whether or not it is an unbroken
 * streak. Counted from our own game logs over the last 3, 5, 10 and 20 games; the screen picks which window to show.
 * Built and graded like the streak list, and kept apart from it so the two records never mix.
 */
import { easternDate } from "../data/autograde";
import { hardRockUrl } from "../data/hardrock";
import { hrRungAt, normalizeTeam, rungAt, type LmSport, type Offer } from "../data/linemate";
import { fullNameKey } from "../data/names";
import { impliedProb } from "../core/odds";
import { seriesOf, type RecentGame } from "./gamelog";
import { LEAD_MINUTES, PRICE_MAX, STREAK_MARKETS_LM, type GameRef } from "./streaks";
import type { HandedPick } from "./types";

export const HOT_WINDOWS = [3, 5, 10, 20] as const;
/** Lowest hit rate listed. The screen can raise it to 90% or 100%. */
/** On Fire lists nothing priced shorter than this (-500 is the most you pay to win 100). */
export const HOT_PRICE_MIN = -500;
export const HOT_MIN_RATE = 0.8;
/** Most rows saved per sport per day, best hit rate first, so a day's file stays small enough for a phone. */
export const HOT_PER_SPORT = 500;
export type RecentLogs = Record<string, RecentGame[]>;
export type HotCounts = Record<string, { games: number; hits: number }>;

const bookName = (b: string): string => (b ? b.charAt(0).toUpperCase() + b.slice(1) : "Other book");
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Hits in each window the player has logged enough games for, and the run of straight hits ending at his newest game. Null when the stat has no log. */
export function hotCounts(games: RecentGame[] | undefined, market: string, line: number): { counts: HotCounts; run: number } | null {
  if (!games) return null;
  const series = seriesOf(games, market);
  if (!series || series.length < 5) return null;
  const counts: HotCounts = {};
  for (const n of HOT_WINDOWS) if (series.length >= n) counts[String(n)] = { games: n, hits: series.slice(-n).filter((v) => v > line).length };
  let run = 0;
  for (let i = series.length - 1; i >= 0 && series[i]! > line; i--) run++;
  return { counts, run };
}

/** The window an On Fire pick is listed for when no window is chosen: its best rate over 10 or more games. */
export function bestWindow(hot: HotCounts): { games: number; hits: number } | null {
  let best: { games: number; hits: number } | null = null;
  for (const n of [10, 20, 5]) {
    const c = hot[String(n)];
    if (c && (!best || c.hits / c.games > best.hits / best.games + 1e-9)) best = c;
  }
  return best;
}

/** Does any window reach the minimum rate? Windows of 10 or more count first; 5 games only counts when all five hit; the 3-game window is for viewing only. */
export const qualifies = (hot: HotCounts, min = HOT_MIN_RATE): boolean =>
  Object.values(hot).some((c) => c.games >= 5 && (c.games >= 10 ? c.hits / c.games >= min - 1e-9 : c.hits === c.games));

export function buildOnFirePicks(sport: LmSport, offers: Offer[], games: GameRef[], now: Date, date: string, logs: RecentLogs, limit = HOT_PER_SPORT): { picks: HandedPick[]; log: string[] } {
  const markets = STREAK_MARKETS_LM[sport as "nba" | "nfl" | "nhl"];
  const log: string[] = [];
  if (!markets) return { picks: [], log };
  const cutoff = now.getTime() + LEAD_MINUTES * 60_000;
  const open = games.filter((g) => /^(pre|fut)$/i.test(g.state) && Date.parse(g.startUtc) > cutoff && easternDate(g.startUtc) === date);
  const gameFor = (team: string, opp: string): GameRef | undefined =>
    open.find((g) => {
      const a = normalizeTeam(g.away), h = normalizeTeam(g.home);
      return (a === team && h === opp) || (a === opp && h === team);
    });
  const out: HandedPick[] = [];
  const seen = new Set<string>();
  let unmatched = 0, noPrice = 0, outOfRange = 0, noLog = 0;
  for (const o of offers) {
    const market = markets[o.marketName];
    if (!market || o.side !== "over" || o.line == null) continue;
    const mine = logs[fullNameKey(o.fullName)];
    // The row's own line, then every other rung on its ladder, so each line a player has been clearing is listed.
    const lines = [o.line, ...(o.hr.length ? o.hr : o.ladder).map((r) => r.value).filter((v) => Math.abs(v - o.line!) > 1e-9)];
    for (const line of lines) {
      const hot = hotCounts(mine, market, line);
      if (!hot) { noLog++; continue; }
      if (!qualifies(hot.counts)) continue;
      const game = gameFor(o.team, o.opponent);
      if (!game) { unmatched++; continue; }
      const id = `${date}-f-${sport}-${game.id}-${slug(o.key)}-${market}-${line}`;
      if (seen.has(id)) continue;
      const hr = hrRungAt(o, line);
      const rung = hr ?? rungAt(o, line);
      if (!rung) { noPrice++; continue; }
      if (rung.american < HOT_PRICE_MIN || rung.american > PRICE_MAX) { outOfRange++; continue; }
      seen.add(id);
      const featured = line === o.line;
      const best = bestWindow(hot.counts)!;
      const under = o.hrUnder?.find((r) => Math.abs(r.value - line) < 1e-9);
      out.push({
        id,
        createdAt: now.toISOString(),
        gameStart: game.startUtc,
        gameId: game.id,
        sport,
        kind: "streak",
        player: o.fullName,
        team: o.team,
        opponent: o.opponent,
        market,
        line,
        side: "over",
        modelProb: impliedProb(rung.american),
        limitOdds: rung.american,
        mean: line,
        price: rung.american,
        book: hr ? "Hard Rock" : bookName(rung.book),
        streak: hot.run,
        hot: hot.counts,
        ...(o.home != null ? { home: o.home } : {}),
        ...(featured ? (o.alternate != null ? { alt: o.alternate } : {}) : { alt: true }),
        ...(featured && o.h2h ? { h2h: o.h2h } : {}),
        ...(featured && o.split ? { split: o.split } : {}),
        ...(featured && o.avg != null ? { avg: Math.round(o.avg * 100) / 100 } : {}),
        ...(o.teamName ? { teamName: o.teamName } : {}),
        ...(under ? { underPrice: under.american } : {}),
        ...(hr?.sid ? { sid: hr.sid, url: hardRockUrl([hr.sid]) } : {}),
        note: `Over ${line} in ${best.hits} of the last ${best.games} games.`,
      });
    }
  }
  const rate = (p: HandedPick): number => { const b = bestWindow(p.hot ?? {}); return b ? b.hits / b.games : 0; };
  out.sort((a, b) => rate(b) - rate(a) || (b.price ?? 0) - (a.price ?? 0));
  log.push(`${sport.toUpperCase()} On Fire: ${out.length} lines at 80%+, ${unmatched} without an open game, ${noPrice} with no price, ${outOfRange} priced outside ${HOT_PRICE_MIN} to +${PRICE_MAX}, ${noLog} lines with no game log.`);
  return { picks: out.slice(0, limit), log };
}

/** The hit-rate bucket an On Fire pick falls in, for its record and grade: how often it cleared the line over 10 (or the most) recent games. */
export function hotBucket(p: HandedPick): string {
  const c = p.hot?.["10"] ?? p.hot?.["20"] ?? p.hot?.["15"] ?? p.hot?.["5"];
  if (!c) return "No log";
  const r = c.hits / c.games;
  return r >= 1 ? `All of the last ${c.games}` : r >= 0.9 ? `90-99% of the last ${c.games}` : `80-89% of the last ${c.games}`;
}
