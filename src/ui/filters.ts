import type { HandedPick } from "../engine/types";
import { lookupByName } from "../data/names";
import { gameSelected, matchKey, selectedCount } from "./gamepick";

/** Filters for the streak list, modeled on Linemate's: bet type, line type, game, and signals. */
export interface Filters {
  /** Markets switched off. */
  off: Set<string>;
  line: "all" | "main" | "alt";
  minStreak: number;
  /** Longest price allowed, as a negative number such as -300. 0 means any. */
  maxJuice: number;
  /** Minimum head-to-head hit rate (0 to 1). */
  h2h: number;
  /** Minimum home or away split hit rate for today's venue (0 to 1). */
  split: number;
  /** Minimum share the streak average sits above the line (0.1 = 10%). */
  cushion: number;
  /** Only props Hard Rock lists. */
  hrOnly: boolean;
  /** On Fire only: which window of recent games to count (5, 10, 15 or 20) and the lowest hit rate to list. */
  hotGames: number;
  hotRate: number;
  /** Playing-time level 0 to 3 (see PLAYING_TIME); NFL props pass. */
  minutes: number;
}

/** Average NBA minutes by player key, loaded once from data/nba-minutes.json. */
let minutesByKey = new Map<string, number>();
let toiByKey = new Map<string, number>();
export function setMinutes(m: Map<string, number>, toi: Map<string, number> = new Map()): void { minutesByKey = m; toiByKey = toi; }
/** The three playing-time levels in each sport's own measure: minutes per game (NBA) or time on ice per game (NHL). */
export const PLAYING_TIME: Partial<Record<string, number[]>> = { nba: [20, 28, 32], nhl: [14, 17, 20] };

/** Playing time in each sport's own measure: NBA minutes per game, NHL time on ice per game. Null where we have no such number. */
export const minutesOf = (p: HandedPick): number | null => (p.sport === "nba" ? lookupByName(minutesByKey, p.player) ?? 0 : p.sport === "nhl" && toiByKey.size > 0 ? lookupByName(toiByKey, p.player) ?? 0 : null);

export const defaultFilters = (): Filters => ({ off: new Set(), line: "all", minStreak: 0, maxJuice: 0, h2h: 0, split: 0, cushion: 0, hrOnly: false, minutes: 0, hotGames: 10, hotRate: 0.8 });

const rate = (r?: { games: number; hits: number }): number | null => (r && r.games > 0 ? r.hits / r.games : null);
/** How far the average over the streak sits above the bet line, as a share of the line. */
export const cushionOf = (p: HandedPick): number | null => (p.avg != null && p.line + 0.5 > 0 ? p.avg / (p.line + 0.5) - 1 : null);
export const gameKey = (p: HandedPick): string => matchKey(p.sport, p.team, p.opponent);

export function passes(p: HandedPick, f: Filters): boolean {
  if (f.off.has(p.market)) return false;
  if (f.hrOnly && !p.url) return false;
  if (p.hot) {
    const c = p.hot[String(f.hotGames)];
    if (!c || c.hits / c.games < f.hotRate - 1e-9) return false;
  }
  if (f.line === "main" && p.alt === true) return false;
  if (f.line === "alt" && p.alt !== true) return false;
  if (!gameSelected(gameKey(p))) return false;
  if ((p.streak ?? 0) < f.minStreak) return false;
  if (f.maxJuice !== 0 && (p.price ?? 0) < f.maxJuice) return false;
  if (f.h2h > 0) {
    const r = rate(p.h2h);
    if (r == null || r < f.h2h) return false;
  }
  if (f.split > 0) {
    const r = rate(p.split);
    if (r == null || r < f.split) return false;
  }
  if (f.minutes > 0) {
    const m = minutesOf(p);
    const need = PLAYING_TIME[p.sport]?.[f.minutes - 1];
    if (m != null && need != null && m < need) return false;
  }
  if (f.cushion > 0) {
    const c = cushionOf(p);
    if (c == null || c < f.cushion) return false;
  }
  return true;
}

export function activeCount(f: Filters): number {
  return f.off.size + (f.line !== "all" ? 1 : 0) + (selectedCount() ? 1 : 0) + (f.minStreak ? 1 : 0) + (f.maxJuice ? 1 : 0) + (f.h2h ? 1 : 0) + (f.split ? 1 : 0) + (f.cushion ? 1 : 0) + (f.hrOnly ? 1 : 0) + (f.minutes ? 1 : 0);
}

export function loadFilters(): Filters {
  const f = defaultFilters();
  try {
    const raw = JSON.parse(localStorage.getItem("jb-filters") ?? "null") as (Partial<Omit<Filters, "off">> & { off?: string[] }) | null;
    if (raw) {
      f.off = new Set(raw.off ?? []);
      if (raw.line === "main" || raw.line === "alt") f.line = raw.line;
      if (raw.hrOnly === true) f.hrOnly = true;
      for (const k of ["minStreak", "maxJuice", "h2h", "split", "cushion", "minutes", "hotGames", "hotRate"] as const) if (typeof raw[k] === "number") f[k] = raw[k]!;
    }
  } catch {
    /* storage unavailable: defaults */
  }
  return f;
}

export function saveFilters(f: Filters): void {
  try {
    localStorage.setItem("jb-filters", JSON.stringify({ ...f, off: [...f.off] }));
    window.dispatchEvent(new Event("jb-changed"));
  } catch {
    /* ignore */
  }
}
