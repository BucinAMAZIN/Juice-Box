/**
 * How far a player's season average sits above what the over needs, and how picks at each gap have done.
 * Display only.
 */
import { breakEven, gapOf } from "./hitrate";

export const GAP_LABELS = ["Under 15%", "15-30%", "30-50%", "50%+"] as const;
/** 0 to 3, matching GAP_LABELS. */
export const gapIndex = (gap: number): number => (gap < 0.15 ? 0 : gap < 0.3 ? 1 : gap < 0.5 ? 2 : 3);
export { gapOf };

export interface GapStat { n: number; hits: number; need: number }
export interface GapRow { sport: string; line: number; seasonAvg: number; price: number; won: boolean }

/** Per sport, how overs at each gap tier hit against what their prices needed. */
export function gapStats(rows: GapRow[]): Map<string, GapStat[]> {
  const out = new Map<string, Array<{ n: number; hits: number; needSum: number }>>();
  for (const r of rows) {
    const t = out.get(r.sport) ?? [0, 1, 2, 3].map(() => ({ n: 0, hits: 0, needSum: 0 }));
    const s = t[gapIndex(gapOf(r.line, r.seasonAvg))]!;
    s.n++;
    if (r.won) s.hits++;
    s.needSum += breakEven(r.price);
    out.set(r.sport, t);
  }
  return new Map([...out].map(([sport, t]) => [sport, t.map((s) => ({ n: s.n, hits: s.hits, need: s.n ? s.needSum / s.n : 0 }))]));
}
