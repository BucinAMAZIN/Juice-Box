/**
 * Break watch: streaks that might end more often than their price says. This only records.
 * Nothing on the site reads it and it changes no pick, until enough graded games say whether it holds.
 * Tags are set when a streak is first saved, from numbers known before the game.
 */
import { impliedProb } from "../core/odds";
import { lookupByName } from "../data/names";
import { statOf } from "./nba";
import type { GradedPick, HandedPick, NbaMarket } from "./types";

/** An NBA streak average this far above the season average counts as running hot. */
export const HOT_RATIO = 1.25;

type NbaLine = { points: number; rebounds: number; assists: number; threes: number };

export function tagBreakWatch(picks: HandedPick[], nbaSeason: Record<string, NbaLine>): HandedPick[] {
  // Old files keyed players by first initial ("d mitchell"), which mixes people up, so those rows are ignored.
  const table = new Map(Object.entries(nbaSeason).filter(([k]) => (k.split(" ")[0] ?? "").length > 1));
  return picks.map((p) => {
    if (p.sport === "nhl") return { ...p, watch: "nhl" as const };
    if (p.sport !== "nba" || p.avg == null) return p;
    const line = lookupByName(table, p.player);
    if (!line) return p;
    const seasonAvg = Math.round(statOf(line, p.market as NbaMarket) * 10) / 10;
    if (seasonAvg <= 0) return p;
    // The season average is kept on every NBA row, so other cut-offs can be tested later.
    return p.avg / seasonAvg >= HOT_RATIO ? { ...p, seasonAvg, watch: "hot" as const } : { ...p, seasonAvg };
  });
}

export interface WatchRow { label: string; n: number; hit: number; priced: number }

/** Hit rate against the price's implied chance, one row per player, game and stat. */
export function watchReport(days: Array<{ picks: HandedPick[]; grades: GradedPick[] }>, since: string): WatchRow[] {
  const one = new Map<string, { p: HandedPick; win: boolean }>();
  for (const day of days) {
    const grades = new Map(day.grades.map((g) => [g.pickId, g]));
    for (const p of day.picks) {
      const g = grades.get(p.id);
      if (p.createdAt < since || !g || (g.outcome !== "win" && g.outcome !== "loss")) continue;
      // Alternate lines of one stat rise and fall together, so keep the one priced nearest -200.
      const key = `${p.gameId}|${p.player}|${p.market}`;
      const cur = one.get(key);
      if (!cur || Math.abs(impliedProb(p.price ?? p.limitOdds) - 2 / 3) < Math.abs(impliedProb(cur.p.price ?? cur.p.limitOdds) - 2 / 3)) one.set(key, { p, win: g.outcome === "win" });
    }
  }
  const rows = [...one.values()];
  const row = (label: string, keep: (p: HandedPick) => boolean): WatchRow => {
    const list = rows.filter((r) => keep(r.p));
    const mean = (f: (r: (typeof list)[number]) => number): number => (list.length ? list.reduce((s, r) => s + f(r), 0) / list.length : 0);
    return { label, n: list.length, hit: mean((r) => (r.win ? 1 : 0)), priced: mean((r) => impliedProb(r.p.price ?? r.p.limitOdds)) };
  };
  return [
    row("NHL (watched)", (p) => p.watch === "nhl"),
    row("NBA running hot (watched)", (p) => p.watch === "hot"),
    row("NBA not hot", (p) => p.sport === "nba" && p.seasonAvg != null && p.watch !== "hot"),
  ];
}
