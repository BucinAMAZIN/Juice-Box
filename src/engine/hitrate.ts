import { extraMap } from "./extramarkets";
/**
 * "Picks like this hit X%": how often graded picks in the same category actually went over, where a category
 * is the stat, how far the season average sits above or below the line, the player's minutes (NBA) and how
 * much the opponent allows. Display and tracking only; no pick is chosen by this.
 */
export interface HitCell {
  /** Graded picks in this category. */
  n: number;
  /** How many of them went over. */
  over: number;
}
export interface HitRateFile {
  updatedAt: string;
  from: string;
  to: string;
  /** Graded picks counted, and how many used the season average saved on the day (the rest use today's). */
  rows: number;
  savedOnDay: number;
  cells: Record<string, HitCell>;
}
export interface HitRow {
  sport: string;
  market: string;
  line: number;
  seasonAvg?: number;
  minutes?: number;
  oppRank?: number;
  oppOf?: number;
  /** Did the stat go over the line. */
  wentOver: boolean;
}

/** Fewest graded picks a category needs before its rate is shown; with fewer, a broader category is used. */
export const MIN_SAMPLE = 15;

/** How far the season average sits from what the over needs (line + 0.5), as a share of that need. */
export const gapOf = (line: number, avg: number): number => (avg - (line + 0.5)) / (line + 0.5);

const GAP_TIERS: Array<[number, string, string]> = [
  [-0.25, "g--", "avg 25%+ under the line"],
  [0, "g-", "avg 0-25% under the line"],
  [0.25, "g0", "avg 0-25% over the line"],
  [0.5, "g25", "avg 25-50% over the line"],
  [Infinity, "g50", "avg 50%+ over the line"],
];
const gapTier = (g: number): string => GAP_TIERS.find(([max]) => g < max)![1];
const minTier = (sport: string, m?: number): string | undefined => (sport !== "nba" || m == null ? undefined : m >= 34 ? "m34" : m >= 28 ? "m28" : "m0");
const oppTier = (rank?: number, of?: number): string | undefined => (rank == null || !of ? undefined : rank <= of / 3 ? "o+" : rank > (of * 2) / 3 ? "o-" : "o0");
/** NHL shots split 1+ from 2+; every other stat is one group. */
const statKey = (sport: string, market: string, line: number): string => `${sport}:${market}${sport === "nhl" && market === "sog" ? `:${line}` : ""}`;

/** Category keys for a pick, most specific first. Empty when there is no season average to place it. */
export function categoryKeys(r: Omit<HitRow, "wentOver">): string[] {
  if (r.seasonAvg == null || !Number.isFinite(r.seasonAvg)) return [];
  const g = gapTier(gapOf(r.line, r.seasonAvg));
  const m = minTier(r.sport, r.minutes);
  const o = oppTier(r.oppRank, r.oppOf);
  const s = statKey(r.sport, r.market, r.line);
  const join = (...parts: Array<string | undefined>): string | null => (parts.some((p) => p === undefined) ? null : parts.join("|"));
  const keys = [join(s, g, m, o), join(s, g, m), join(s, g, o), join(s, g), join(r.sport, g, m), join(r.sport, g)].filter((k): k is string => k !== null);
  return [...new Set(keys)];
}

export function buildCells(rows: HitRow[]): Record<string, HitCell> {
  const cells: Record<string, HitCell> = {};
  for (const r of rows) for (const k of categoryKeys(r)) {
    const c = (cells[k] ??= { n: 0, over: 0 });
    c.n++;
    if (r.wentOver) c.over++;
  }
  return cells;
}

export interface HitRate {
  key: string;
  label: string;
  n: number;
  hits: number;
  rate: number;
}

const STAT_WORD: Record<string, string> = {
  ...extraMap((i) => i.label.toLowerCase()),
  sog: "shots", points: "points", assists: "assists", goals: "goals", rebounds: "rebounds", threes: "threes",
  pr: "points + rebounds", pa: "points + assists", ra: "rebounds + assists", pra: "points + rebounds + assists",
  passYds: "passing yards", rushYds: "rushing yards", recYds: "receiving yards", receptions: "catches", rushRecYds: "rushing + receiving yards",
};

/** Plain words for a category key, like "NBA rebounds · avg 50%+ over the line · 34+ min". */
export function categoryLabel(key: string, side: "over" | "under" = "over"): string {
  return key.split("|").map((part, i) => {
    if (i === 0) {
      const [sport, market, line] = part.split(":");
      const stat = market ? ` ${STAT_WORD[market] ?? market}${line != null ? ` ${Number(line) + 0.5}+` : ""}` : "";
      return `${sport!.toUpperCase()}${stat} ${side}s`;
    }
    const gap = GAP_TIERS.find(([, k]) => k === part);
    if (gap) return gap[2];
    return ({ m34: "34+ min", m28: "28-34 min", m0: "under 28 min", "o+": "opponent allows the most (top third)", o0: "opponent in the middle third", "o-": "opponent allows the least (bottom third)" } as Record<string, string>)[part] ?? part;
  }).join(" · ");
}

/** The most specific category with enough graded picks, as a hit rate for this side. */
export function hitRateFor(cells: Record<string, HitCell> | undefined, r: Omit<HitRow, "wentOver">, side: "over" | "under" = "over", min = MIN_SAMPLE): HitRate | null {
  if (!cells) return null;
  for (const key of categoryKeys(r)) {
    const c = cells[key];
    if (!c || c.n < min) continue;
    const hits = side === "over" ? c.over : c.n - c.over;
    return { key, label: categoryLabel(key, side), n: c.n, hits, rate: hits / c.n };
  }
  return null;
}

/** The share of the time a price has to win to break even, like 0.78 for -350. */
export const breakEven = (price: number): number => (price < 0 ? -price / (-price + 100) : 100 / (price + 100));
