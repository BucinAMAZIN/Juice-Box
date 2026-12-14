/** What a listed injury means for a prop on that player. */
export interface Injury {
  /** The feed's wording: Out, Questionable, Day-To-Day, ... */
  status: string;
  /** Why, in a few words: "Knee", "Illness". Empty when the feed gives none. */
  reason: string;
  /** Team code, when the feed gives it. */
  team?: string;
  /** The player's name as the feed spells it. */
  name?: string;
}

export type InjuryLevel = "out" | "flag" | null;

/** Out for sure, worth a "!", or nothing to show (probable and the like). */
export function injuryLevel(status: string): InjuryLevel {
  const s = status.trim().toLowerCase();
  if (/^(out|injured reserve|ir|suspended|suspension|inactive)/.test(s) || s.includes("out for season")) return "out";
  if (/(doubtful|questionable|day.?to.?day)/.test(s)) return "flag";
  return null;
}

/** The tag text for a row: "OUT · Knee" or "! Questionable · Illness". */
export function injuryText(i: Injury): string {
  const lvl = injuryLevel(i.status);
  if (!lvl) return "";
  const why = i.reason ? ` · ${i.reason}` : "";
  return lvl === "out" ? `OUT${why}` : `! ${i.status}${why}`;
}

/** NBA markets a missing teammate's usage can feed. Threes were not tested, so they are left out. */
export const USAGE_MARKETS = new Set(["points", "rebounds", "assists", "pr", "pa", "ra", "pra"]);
/** A "star" for this note: 18+ points and 26+ minutes a game over his last games. */
export const STAR_POINTS = 18;
export const STAR_MINUTES = 26;

/** True when the games show a top scorer (18+ points, 26+ minutes a game). */
export function isStar(games: ReadonlyArray<{ points?: number; min?: number }> | undefined): boolean {
  if (!games || games.length < 5) return false;
  const avg = (k: "points" | "min") => games.reduce((s, g) => s + (g[k] ?? 0), 0) / games.length;
  return avg("points") >= STAR_POINTS && avg("min") >= STAR_MINUTES;
}

/** What our NBA game logs show when a star teammate sits (35 absences this season, 223 teammate cases): small, but consistent. */
export const USAGE_NOTE = "When a top scorer like this sits, his teammates have averaged about 2.7 more points, 0.5 more assists, 0.5 more rebounds and 2.4 more minutes (35 absences this season, small sample). Context, not part of the pick.";
