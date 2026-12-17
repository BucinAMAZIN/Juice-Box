import { easternDate } from "../data/autograde";
import { hrRungAt, normalizeTeam, rungAt, type LmSport, type Offer } from "../data/linemate";
import { impliedProb } from "../core/odds";
import { hardRockUrl } from "../data/hardrock";
import { fullNameKey } from "../data/names";
import { seriesOf, type RecentGame } from "./gamelog";
import type { DayFile, HandedPick, PickMarket } from "./types";

/** Fewest straight games that count as a streak. */
export const MIN_STREAK = 5;
/** Hard Rock price window for the list: shorter than this is too expensive to be worth listing. */
export const PRICE_MIN = -1000;
export const PRICE_MAX = 500;
/** Safety cap on streaks listed per sport per run. It is far above what a day produces, so in practice every 5+ streak is listed. */
export const PER_SPORT = 400;
/** The "last 10" list: a pick with at least this many hits in the player's last 10 games on the line, even without a 5-game streak. */
export const L10_GAMES = 10;
export const L10_MIN_HITS = 8;
/** Players' last games by lowercase full name, as our game logs keep them (oldest first). */
export type RecentLogs = Record<string, RecentGame[]>;

/** A pick listed only for its last-10 record: no 5-game streak behind it. Daily 3 and its tests never use these. */
export const isLast10Only = (p: HandedPick): boolean => p.last10 != null && (p.streak ?? 0) < MIN_STREAK && /of the last/.test(p.note ?? "");

/** Hits over the last 10 games on this line, and the run of straight hits ending at the newest game. Null with fewer than 10 games logged or no log for the stat. */
export function lastTen(games: RecentGame[] | undefined, market: string, line: number): { games: number; hits: number; run: number } | null {
  if (!games) return null;
  const series = seriesOf(games, market);
  if (!series || series.length < L10_GAMES) return null;
  const last = series.slice(-L10_GAMES);
  let run = 0;
  for (let i = series.length - 1; i >= 0 && series[i]! > line; i--) run++;
  return { games: L10_GAMES, hits: last.filter((v) => v > line).length, run };
}
/** Skip games that start within this many minutes: the list is for bets you can still place. */
export const LEAD_MINUTES = 10;

export const STREAK_MARKETS_LM: Record<"nba" | "nfl" | "nhl", Record<string, PickMarket>> = {
  nba: {
    POINTS: "points",
    REBOUNDS: "rebounds",
    ASSISTS: "assists",
    THREE_POINTS_MADE: "threes",
    POINTS_PLUS_REBOUNDS: "pr",
    POINTS_PLUS_ASSISTS: "pa",
    ASSISTS_PLUS_REBOUNDS: "ra",
    POINTS_PLUS_ASSISTS_PLUS_REBOUNDS: "pra",
  },
  nfl: {
    RECEIVING_YARDS: "recYds",
    RUSHING_YARDS: "rushYds",
    PASSING_YARDS: "passYds",
    RECEPTIONS: "receptions",
    RUSHING_PLUS_RECEIVING_YARDS: "rushRecYds",
    // Touchdown markets. Linemate's exact names are not confirmed, so the likely spellings all point at the same bet; a name it does not use just returns nothing.
    PASSING_TOUCHDOWNS: "passTds",
    PASSING_TDS: "passTds",
    ANYTIME_TOUCHDOWN_SCORER: "tds",
    ANYTIME_TOUCHDOWN: "tds",
    ANYTIME_TD_SCORER: "tds",
    ANYTIME_TD: "tds",
  },
  nhl: { SHOTS_ON_GOAL: "sog", POINTS: "points", ASSISTS: "assists", ANYTIME_GOAL_SCORER: "goals" },
};

export interface GameRef {
  id: number;
  startUtc: string;
  away: string;
  home: string;
  state: string;
}

const bookName = (b: string): string => (b ? b.charAt(0).toUpperCase() + b.slice(1) : "Other book");
const slug = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/** Over streaks with a Hard Rock price, best streak first, matched to a real game that has not started. */
export function buildStreakPicks(sport: LmSport, offers: Offer[], games: GameRef[], now: Date, date: string, limit = PER_SPORT, logs: RecentLogs = {}): { picks: HandedPick[]; log: string[] } {
  const markets = STREAK_MARKETS_LM[sport as "nba" | "nfl" | "nhl"];
  const log: string[] = [];
  if (!markets) return { picks: [], log };
  const cutoff = now.getTime() + LEAD_MINUTES * 60_000;
  const open = games.filter((g) => /^(pre|fut)$/i.test(g.state) && Date.parse(g.startUtc) > cutoff && easternDate(g.startUtc) === date);
  const gameFor = (team: string, opp: string): GameRef | undefined =>
    open.find((g) => {
      const a = normalizeTeam(g.away);
      const h = normalizeTeam(g.home);
      return (a === team && h === opp) || (a === opp && h === team);
    });

  let streaks = 0;
  let l10Rows = 0;
  let unmatched = 0;
  let noPrice = 0;
  let outOfRange = 0;
  let otherBook = 0;
  const out: HandedPick[] = [];
  const seen = new Set<string>();
  for (const o of offers) {
    const market = markets[o.marketName];
    if (!market || o.side !== "over" || o.line == null) continue;
    // The row's own line, then every other rung on its ladder: a row is one line, but the 8-of-10 list should reach the neighbouring lines too.
    const lines = [o.line, ...[...(o.hr.length ? o.hr : o.ladder)].map((r) => r.value).filter((v) => Math.abs(v - o.line!) > 1e-9)];
    for (const line of lines) {
      const featured = line === o.line;
      const l10 = lastTen(logs[fullNameKey(o.fullName)], market, line);
      const isStreak = featured && !!o.recent && o.recent.games >= MIN_STREAK && o.recent.hits === o.recent.games;
      const isL10 = !isStreak && l10 != null && l10.hits >= L10_MIN_HITS;
      if (!isStreak && !isL10) continue;
      const game = gameFor(o.team, o.opponent);
      if (!game) {
        unmatched++;
        continue;
      }
      const id = `${date}-s-${sport}-${game.id}-${slug(o.key)}-${market}-${line}`;
      if (seen.has(id)) continue;
      const hr = hrRungAt(o, line);
      // Hard Rock does not list every alternate line. Those streaks still show, with the best other book's price and no Hard Rock link.
      const rung = hr ?? rungAt(o, line);
      if (!rung) {
        noPrice++;
        continue;
      }
      if (rung.american < PRICE_MIN || rung.american > PRICE_MAX) {
        outOfRange++;
        continue;
      }
      seen.add(id);
      if (isStreak) streaks++; else l10Rows++;
      if (!hr) otherBook++;
      const gameId = game.id;
      const under = o.hrUnder?.find((r) => Math.abs(r.value - line) < 1e-9);
      out.push({
        id,
        createdAt: now.toISOString(),
        gameStart: game.startUtc,
        gameId,
        sport,
        kind: "streak",
        player: o.fullName,
        team: o.team,
        opponent: o.opponent,
        market,
        line,
        side: "over",
        // No model here: the price's own implied chance stands in so old screens still read.
        modelProb: impliedProb(rung.american),
        limitOdds: rung.american,
        mean: line,
        price: rung.american,
        book: hr ? "Hard Rock" : bookName(rung.book),
        streak: isStreak ? o.recent!.games : l10!.run,
        ...(l10 ? { last10: { games: l10.games, hits: l10.hits } } : {}),
        ...(o.home != null ? { home: o.home } : {}),
        ...(featured ? (o.alternate != null ? { alt: o.alternate } : {}) : { alt: true }),
        ...(featured && o.h2h ? { h2h: o.h2h } : {}),
        ...(featured && o.split ? { split: o.split } : {}),
        ...(featured && o.avg != null ? { avg: Math.round(o.avg * 100) / 100 } : {}),
        ...(o.teamName ? { teamName: o.teamName } : {}),
        ...(under ? { underPrice: under.american } : {}),
        ...(hr?.sid ? { sid: hr.sid, url: hardRockUrl([hr.sid]) } : {}),
        note: isStreak ? `Over ${line} in ${o.recent!.games} straight games.` : `Over ${line} in ${l10!.hits} of the last ${l10!.games} games.`,
      });
    }
  }
  out.sort((a, b) => (b.streak ?? 0) - (a.streak ?? 0) || (b.price ?? 0) - (a.price ?? 0));
  log.push(`${sport.toUpperCase()}: ${offers.length} rows, ${streaks} streaks of ${MIN_STREAK}+, ${l10Rows} more with ${L10_MIN_HITS}+ of the last ${L10_GAMES}, ${unmatched} without an open game, ${otherBook} shown with another book's price (not at Hard Rock), ${noPrice} with no price anywhere, ${outOfRange} priced outside ${PRICE_MIN} to +${PRICE_MAX}, ${Math.min(limit, out.length)} listed`);
  return { picks: out.slice(0, limit), log };
}

/** Add today's new streaks to the saved file. Saved rows are never changed or removed. */
export function appendStreaks(saved: DayFile | null, date: string, fresh: HandedPick[], notes: string[], now: Date): { day: DayFile; added: number } {
  const base: DayFile = saved ?? { date, generatedAt: now.toISOString(), modelVersion: "streaks-v1", picks: [], tickets: [], notes: [] };
  const have = new Set(base.picks.map((p) => p.id));
  const add = fresh.filter((p) => !have.has(p.id));
  // A saved row keeps its line, price and link for good. Only context fields it lacks (signals) may be filled in.
  const freshById = new Map(fresh.map((p) => [p.id, p]));
  const filled = base.picks.map((p) => {
    const f = freshById.get(p.id);
    if (!f) return p;
    const extra: Partial<HandedPick> = {};
    for (const k of ["home", "alt", "h2h", "split", "avg", "underPrice"] as const) if (p[k] === undefined && f[k] !== undefined) Object.assign(extra, { [k]: f[k] });
    return Object.keys(extra).length ? { ...p, ...extra } : p;
  });
  return { day: { ...base, picks: [...filled, ...add], notes: saved ? base.notes : notes }, added: add.length };
}
