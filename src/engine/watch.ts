/**
 * Streak watch: signs that a streak may be about to end, from numbers known before the game.
 * Display only. Nothing here chooses or grades a pick. Each sign rests on a few weeks of NBA games, so treat it as a lead.
 */
import type { RecentGame } from "./gamelog";
import { seriesOf } from "./gamelog";

export interface WatchSign { id: "minutes" | "hot" | "b2b"; label: string }
export type WatchState = "ok" | "watch" | "risky";

/** Minutes down this much over the last 3 games, against the games before them, is a sign. */
export const MINUTES_DROP = 0.1;
/** The last 5 games this far above the season average counts as running hot. */
export const HOT_RATIO = 1.25;
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / v.length;

const dayBefore = (date: string): string => new Date(Date.parse(`${date}T12:00:00Z`) - 86400000).toISOString().slice(0, 10);

/** Minutes of the last 3 games against the ones before, or null with fewer than 6 games. */
export function minutesTrend(games: RecentGame[]): { recent: number; before: number } | null {
  if (games.length < 6) return null;
  return { recent: mean(games.slice(-3).map((g) => g.min)), before: mean(games.slice(0, -3).map((g) => g.min)) };
}

/** The warning signs for an over pick on `gameDate` (YYYY-MM-DD, Eastern). Empty when there is nothing to flag or no game log. */
export function watchSigns(games: RecentGame[] | undefined, market: string, seasonAvg: number | null, gameDate: string): WatchSign[] {
  if (!games || games.length === 0) return [];
  const out: WatchSign[] = [];
  const t = minutesTrend(games);
  if (t && t.recent < t.before * (1 - MINUTES_DROP)) out.push({ id: "minutes", label: `Minutes down ${Math.round((1 - t.recent / t.before) * 100)}%` });
  const series = seriesOf(games, market);
  if (series && series.length >= 5 && seasonAvg != null && seasonAvg > 0) {
    const r = mean(series.slice(-5)) / seasonAvg;
    if (r >= HOT_RATIO) out.push({ id: "hot", label: `Running hot +${Math.round((r - 1) * 100)}%` });
  }
  if (games[games.length - 1]!.d === dayBefore(gameDate)) out.push({ id: "b2b", label: "Back-to-back" });
  return out;
}

/** One sign is a watch, two or more is risky. */
export const stateOf = (signs: WatchSign[]): WatchState => (signs.length >= 2 ? "risky" : signs.length === 1 ? "watch" : "ok");
