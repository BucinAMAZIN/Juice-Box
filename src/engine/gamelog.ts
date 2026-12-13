/**
 * Each player's last games, for the chart on a pick's detail panel. Display only: nothing here
 * chooses or grades a pick.
 */
import { fullNameKey } from "../data/names";

export interface BoxRow { name: string; minutes: number; points: number; rebounds: number; assists: number; threes: number }
export type LogFiles = Record<string, { games: Record<string, BoxRow[]> }>;
export interface RecentGame {
  d: string;
  /** Minutes (NBA) or time on ice (NHL). 0 when the sport has no such number on file. */
  min: number;
  points: number; rebounds: number; assists: number; threes: number;
  /** Hockey: shots on goal and goals. Football: the four yardage and catch stats. Present only for those sports. */
  sog?: number; goals?: number; passYds?: number; rushYds?: number; recYds?: number; receptions?: number;
}
/** One player's line in any sport's log: his name, minutes or ice time when there is one, and the stats we chart. */
export type SportRow = { name: string; minutes?: number } & Partial<Record<"points" | "rebounds" | "assists" | "threes" | "sog" | "goals" | "passYds" | "rushYds" | "recYds" | "receptions", number>>;
export type SportLogs = Record<string, { games: Record<string, SportRow[]> }>;

/** Same as buildRecent for hockey and football, whose players have no minutes filter: everyone listed in a box score played. */
export function buildRecentSport(logs: SportLogs, updatedAt: string, keep = KEEP): RecentFile {
  const players: Record<string, RecentGame[]> = {};
  for (const date of Object.keys(logs).sort()) {
    for (const rows of Object.values(logs[date]!.games)) {
      for (const r of rows) {
        const g: RecentGame = { d: date, min: r.minutes ?? 0, points: r.points ?? 0, rebounds: 0, assists: r.assists ?? 0, threes: 0 };
        for (const k of ["sog", "goals", "passYds", "rushYds", "recYds", "receptions"] as const) if (r[k] != null) g[k] = r[k]!;
        (players[fullNameKey(r.name)] ??= []).push(g);
      }
    }
  }
  for (const k of Object.keys(players)) players[k] = players[k]!.slice(-keep);
  return { updatedAt, players };
}
export interface RecentFile { updatedAt: string; players: Record<string, RecentGame[]> }

/** Most games kept per player. The chart offers 3, 5, 10 and 20. */
export const KEEP = 20;
export const WINDOWS = [3, 5, 10, 20] as const;

/** Every player's last KEEP games, oldest first, keyed by full name. Players who did not play are skipped. */
export function buildRecent(logs: LogFiles, updatedAt: string, keep = KEEP): RecentFile {
  const players: Record<string, RecentGame[]> = {};
  for (const date of Object.keys(logs).sort()) {
    for (const rows of Object.values(logs[date]!.games)) {
      for (const r of rows) {
        if (!(r.minutes > 0)) continue;
        (players[fullNameKey(r.name)] ??= []).push({ d: date, min: r.minutes, points: r.points, rebounds: r.rebounds, assists: r.assists, threes: r.threes });
      }
    }
  }
  for (const k of Object.keys(players)) players[k] = players[k]!.slice(-keep);
  return { updatedAt, players };
}

/** One number per game for a market, oldest first, or null for a market we have no log for. */
export function seriesOf(games: RecentGame[], market: string): number[] | null {
  const f: Record<string, (g: RecentGame) => number> = {
    points: (g) => g.points, rebounds: (g) => g.rebounds, assists: (g) => g.assists, threes: (g) => g.threes,
    pr: (g) => g.points + g.rebounds, pa: (g) => g.points + g.assists, ra: (g) => g.rebounds + g.assists, pra: (g) => g.points + g.rebounds + g.assists,
  };
  const own = (k: "sog" | "goals" | "passYds" | "rushYds" | "recYds" | "receptions") => (g: RecentGame) => g[k] ?? 0;
  f.sog = own("sog"); f.goals = own("goals"); f.passYds = own("passYds"); f.rushYds = own("rushYds"); f.recYds = own("recYds"); f.receptions = own("receptions");
  f.rushRecYds = (g) => (g.rushYds ?? 0) + (g.recYds ?? 0);
  const fn = f[market];
  if (!fn) return null;
  // A stat this sport's log does not carry (shots for a basketball player) gives no series.
  const need = market === "rushRecYds" ? ["rushYds"] : ["sog", "goals", "passYds", "rushYds", "recYds", "receptions"].includes(market) ? [market] : [];
  if (need.some((k) => games.some((g) => (g as unknown as Record<string, unknown>)[k] == null))) return null;
  return games.map(fn);
}

/** The last n games. Asking for more than were played just returns what exists. */
export const lastN = <T>(vals: T[], n: number): T[] => vals.slice(-n);
