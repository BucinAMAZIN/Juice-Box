import { EXTRA } from "./extramarkets";
/**
 * A record of each pick's numbers on the day it was listed, so later backtests use what was known then
 * rather than today's averages. Taken once, before the game starts, and never changed afterwards except to
 * add the result and to note which Daily 3 tickets used the pick. Tracking only: no pick reads this.
 */
import { lookupByName } from "../data/names";
import { normalizeTeam } from "../data/linemate";
import { opponentAllowed, type AllowedFile, type GameTotals } from "./allowed";
import { statOf as nflStatOf } from "./nfl";
import { breakEven, hitRateFor, type HitCell } from "./hitrate";
import { seasonAvgFor } from "./unders";
import type { NflMarket } from "./types";

export interface SnapshotPick {
  id: string;
  sport: string;
  market: string;
  player: string;
  team: string;
  opponent: string;
  gameId: number;
  gameStart: string;
  line: number;
  side?: "over" | "under";
  kind?: string;
  price?: number;
  underPrice?: number;
  overPrice?: number;
  avg?: number;
  recentAvg?: number;
  seasonAvg?: number;
  home?: boolean;
  streak?: number;
  overStreak?: number;
  underStreak?: number;
  h2h?: { games: number; hits: number };
  split?: { games: number; hits: number };
}

export interface Snapshot {
  takenAt: string;
  /** Which list the pick came from. */
  list: "streaks" | "unders";
  sport: string;
  player: string;
  team: string;
  opponent: string;
  market: string;
  side: "over" | "under";
  line: number;
  overPrice?: number;
  underPrice?: number;
  seasonAvg?: number;
  /** Linemate's recent average (the streak average on streak picks). */
  recentAvg?: number;
  /** NBA average minutes, or NHL average ice time in minutes. */
  minutes?: number;
  home?: boolean;
  /** His team, or the opponent, also played the day before. */
  backToBack?: boolean;
  oppBackToBack?: boolean;
  /** What the opponent allows per game in this stat, its rank (1 allows the most) and games counted. */
  oppAllowed?: { value: number; rank: number; of: number; games: number };
  streak?: number;
  overStreak?: number;
  underStreak?: number;
  h2h?: { games: number; hits: number };
  split?: { games: number; hits: number };
  /** Daily 3 tickets (by sport) that used this pick as a leg, as of the last update before the game. */
  daily3?: string[];
  /** How often graded picks like this hit for this side, and what the price needed, on the day it was listed. */
  hitRate?: { category: string; n: number; hits: number; rate: number; breakEven?: number };
  result?: { outcome: string; actual: number };
}

export interface SnapshotDay {
  date: string;
  picks: Record<string, Snapshot>;
}

export interface SnapshotContext {
  seasonAvgs: Partial<Record<"nba" | "nhl" | "nfl", Record<string, Record<string, number>>>>;
  minutes: { nba: Map<string, number>; nhl: Map<string, number> };
  allowed: AllowedFile | null;
  /** Finished games by sport, for back-to-backs. */
  games: Partial<Record<"nba" | "nhl", GameTotals[]>>;
  /** Hit-rate categories from graded history. */
  hitRates?: Record<string, HitCell>;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const dayBefore = (date: string): string => new Date(Date.parse(`${date}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

export function seasonAvgOfPick(p: SnapshotPick, ctx: SnapshotContext): number | undefined {
  if (p.seasonAvg != null) return p.seasonAvg;
  const table = ctx.seasonAvgs[p.sport as "nba" | "nhl" | "nfl"];
  if (!table) return undefined;
  const rec = lookupByName(new Map(Object.entries(table)), p.player);
  if (!rec) return undefined;
  if (p.sport === "nfl") {
    // A prop type added Dec 20 needs its own saved average (carries, attempts and so on); kicking has none.
    if (p.market in EXTRA && (rec as Record<string, unknown>)[p.market] == null) return undefined;
    const v = nflStatOf(rec as never, p.market as NflMarket);
    return Number.isFinite(v) ? round2(v) : undefined;
  }
  const v = seasonAvgFor(p.sport as "nba" | "nhl", p.market as never, rec);
  return v == null ? undefined : round2(v);
}

/** Did this team play on the given day? Only known for sports with saved games. */
function played(ctx: SnapshotContext, sport: string, team: string, date: string): boolean | undefined {
  const list = ctx.games[sport as "nba" | "nhl"];
  if (!list) return undefined;
  const t = normalizeTeam(team);
  return list.some((g) => g.date === date && t in g.teams);
}

export function snapshotOf(p: SnapshotPick, list: Snapshot["list"], date: string, ctx: SnapshotContext, now: Date): Snapshot {
  const side = p.side ?? "over";
  const overPrice = side === "over" ? p.price : p.overPrice;
  const underPrice = side === "under" ? p.price : p.underPrice;
  const seasonAvg = seasonAvgOfPick(p, ctx);
  const recent = p.recentAvg ?? p.avg;
  const minutes = p.sport === "nba" || p.sport === "nhl" ? lookupByName(ctx.minutes[p.sport], p.player) : undefined;
  const yesterday = dayBefore(date);
  const b2b = played(ctx, p.sport, p.team, yesterday);
  const oppB2b = played(ctx, p.sport, p.opponent, yesterday);
  const opp = opponentAllowed(ctx.allowed?.[p.sport as "nba" | "nhl" | "nfl"], p.sport, p.market, p.opponent);
  const hr = hitRateFor(ctx.hitRates, { sport: p.sport, market: p.market, line: p.line, seasonAvg, minutes, oppRank: opp?.rank, oppOf: opp?.of }, side);
  const price = side === "over" ? overPrice : underPrice;
  return {
    takenAt: now.toISOString(),
    list,
    sport: p.sport,
    player: p.player,
    team: p.team,
    opponent: p.opponent,
    market: p.market,
    side,
    line: p.line,
    ...(overPrice != null ? { overPrice } : {}),
    ...(underPrice != null ? { underPrice } : {}),
    ...(seasonAvg != null ? { seasonAvg } : {}),
    ...(recent != null ? { recentAvg: round2(recent) } : {}),
    ...(minutes != null ? { minutes } : {}),
    ...(p.home != null ? { home: p.home } : {}),
    ...(b2b != null ? { backToBack: b2b } : {}),
    ...(oppB2b != null ? { oppBackToBack: oppB2b } : {}),
    ...(opp ? { oppAllowed: opp } : {}),
    ...(p.streak != null ? { streak: p.streak } : {}),
    ...(p.overStreak != null ? { overStreak: p.overStreak } : {}),
    ...(p.underStreak != null ? { underStreak: p.underStreak } : {}),
    ...(p.h2h ? { h2h: p.h2h } : {}),
    ...(p.split ? { split: p.split } : {}),
    ...(hr ? { hitRate: { category: hr.key, n: hr.n, hits: hr.hits, rate: round2(hr.rate), ...(price != null ? { breakEven: round2(breakEven(price)) } : {}) } } : {}),
  };
}

/**
 * Add snapshots for picks not yet recorded whose games have not started, mark Daily 3 legs while their
 * games are still to come, and copy in results once graded. Never rewrites what was recorded.
 */
export function updateSnapshots(
  saved: SnapshotDay | null,
  date: string,
  lists: Array<{ list: Snapshot["list"]; picks: SnapshotPick[] }>,
  daily3: Array<{ sport: string; legIds: string[] }>,
  results: Map<string, { outcome: string; actual: number }>,
  ctx: SnapshotContext,
  now: Date,
): { day: SnapshotDay; added: number; changed: boolean } {
  const day: SnapshotDay = saved ? { date, picks: { ...saved.picks } } : { date, picks: {} };
  let added = 0;
  let changed = !saved;
  const startOf = new Map<string, number>();
  for (const { list, picks } of lists) {
    for (const p of picks) {
      startOf.set(p.id, Date.parse(p.gameStart));
      if (day.picks[p.id] || Date.parse(p.gameStart) <= now.getTime()) continue;
      day.picks[p.id] = snapshotOf(p, list, date, ctx, now);
      added++;
      changed = true;
    }
  }
  for (const [id, snap] of Object.entries(day.picks)) {
    let next = snap;
    const start = startOf.get(id);
    if (start != null && start > now.getTime()) {
      const sports = daily3.filter((t) => t.legIds.includes(id)).map((t) => t.sport).sort();
      const before = snap.daily3 ?? [];
      if (sports.join() !== before.join()) next = sports.length ? { ...next, daily3: sports } : (({ daily3: _, ...rest }) => rest)(next);
    }
    const r = results.get(id);
    if (r && !snap.result) next = { ...next, result: r };
    if (next !== snap) {
      day.picks[id] = next;
      changed = true;
    }
  }
  return { day, added, changed };
}
