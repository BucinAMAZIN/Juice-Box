/**
 * The prop types added Dec 20 ("We should allow all props"): one place for their Linemate name, the words the app shows,
 * and the sport. Every map keyed by market is filled from here, so a new prop type is added in one line.
 * Left out, with why: first-quarter props (NBA points, rebounds, assists; NFL passing, rushing and receiving yards) because
 * box scores give whole-game numbers only; NHL power-play points because the box score has no power-play assists; and
 * props Linemate shows with no Hard Rock price (NBA blocks, turnovers, points + assists alone; NHL blocked shots; NFL
 * passing + rushing yards).
 */
import type { ExtraMarket } from "./types";

export interface ExtraInfo { sport: "nba" | "nfl" | "nhl"; lm: string; label: string; short: string; unit: string }
export const EXTRA: Record<ExtraMarket, ExtraInfo> = {
  steals: { sport: "nba", lm: "STEALS", label: "Steals", short: "Stl", unit: "stl" },
  stocks: { sport: "nba", lm: "STEALS_PLUS_BLOCKS", label: "Steals + Blocks", short: "Stl+Blk", unit: "stl+blk" },
  dd: { sport: "nba", lm: "DOUBLE_DOUBLE", label: "Double-Double", short: "Dbl-Dbl", unit: "double-double" },
  rushAtt: { sport: "nfl", lm: "RUSHING_ATTEMPTS", label: "Rushing Attempts", short: "Rush Att", unit: "rush att" },
  passAtt: { sport: "nfl", lm: "PASSING_ATTEMPTS", label: "Passing Attempts", short: "Pass Att", unit: "pass att" },
  passCmp: { sport: "nfl", lm: "PASSING_COMPLETIONS", label: "Completions", short: "Comp", unit: "comp" },
  ints: { sport: "nfl", lm: "INTERCEPTIONS", label: "Interceptions Thrown", short: "INTs", unit: "INT" },
  kickPts: { sport: "nfl", lm: "KICKING_POINTS", label: "Kicking Points", short: "Kick Pts", unit: "kick pts" },
  fgm: { sport: "nfl", lm: "FIELD_GOALS_MADE", label: "Field Goals Made", short: "FGs", unit: "FG" },
  xpm: { sport: "nfl", lm: "EXTRA_POINTS_MADE", label: "Extra Points Made", short: "XPs", unit: "XP" },
  saves: { sport: "nhl", lm: "SAVES", label: "Saves", short: "Saves", unit: "saves" },
};
export const EXTRA_KEYS = Object.keys(EXTRA) as ExtraMarket[];
/** { market: f(info) } for every added prop type. */
export const extraMap = <T>(f: (i: ExtraInfo, m: ExtraMarket) => T): Record<ExtraMarket, T> =>
  Object.fromEntries(EXTRA_KEYS.map((m) => [m, f(EXTRA[m], m)])) as Record<ExtraMarket, T>;
/** Linemate name to our market, for one sport. */
export const extraLm = (sport: "nba" | "nfl" | "nhl"): Record<string, ExtraMarket> =>
  Object.fromEntries(EXTRA_KEYS.filter((m) => EXTRA[m].sport === sport).map((m) => [EXTRA[m].lm, m]));
