import { EXTRA } from "./extramarkets";
/**
 * What each team allows per game: the stats its opponents' players put up against it, added up from
 * final box scores. Shown next to a pick ("TOR allow 31.2 shots a game, 4th most"). Display only:
 * nothing here changes how any pick is chosen.
 */
import { normalizeTeam } from "../data/linemate";
import { statOf as nbaStatOf } from "./nba";
import { statOf as nflStatOf } from "./nfl";
import type { NbaMarket, NflMarket } from "./types";

export type AllowedSport = "nba" | "nhl" | "nfl";
/** The per-player stats each sport's box score carries, which a team's game total adds up. */
export const ALLOWED_STATS: Record<AllowedSport, readonly string[]> = {
  nba: ["points", "rebounds", "assists", "threes"],
  nhl: ["sog", "points", "goals", "assists"],
  nfl: ["passYds", "rushYds", "recYds", "receptions"],
};

/** One finished game: each team's own players added up. */
export interface GameTotals {
  date: string;
  teams: Record<string, Record<string, number>>;
}

/** Per team: games counted and the per-game average its opponents reached in each stat. */
export interface TeamAllowed {
  games: number;
  perGame: Record<string, number>;
}
export type AllowedTable = Record<string, TeamAllowed>;
export interface AllowedFile {
  updatedAt: string;
  nba?: AllowedTable;
  nhl?: AllowedTable;
  nfl?: AllowedTable;
}

/** Add up a box score's player lines by team. Needs exactly two teams. */
export function totalsFromPlayers(date: string, players: Array<{ team: string } & Record<string, unknown>>, stats: readonly string[]): GameTotals | null {
  const teams: Record<string, Record<string, number>> = {};
  for (const p of players) {
    const t = normalizeTeam(p.team);
    if (!t) continue;
    const row = (teams[t] ??= Object.fromEntries(stats.map((s) => [s, 0])));
    for (const s of stats) {
      const v = p[s];
      if (typeof v === "number" && Number.isFinite(v)) row[s]! += v;
    }
  }
  return Object.keys(teams).length === 2 ? { date, teams } : null;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Each team's allowed averages: what the other team put up in every game it played. */
export function summarize(games: GameTotals[], stats: readonly string[]): AllowedTable {
  const sums = new Map<string, { games: number; tot: Record<string, number> }>();
  for (const g of games) {
    const [a, b] = Object.keys(g.teams);
    if (!a || !b) continue;
    for (const [team, opp] of [[a, b], [b, a]] as const) {
      const s = sums.get(team) ?? { games: 0, tot: Object.fromEntries(stats.map((k) => [k, 0])) };
      s.games++;
      for (const k of stats) s.tot[k]! += g.teams[opp]![k] ?? 0;
      sums.set(team, s);
    }
  }
  const out: AllowedTable = {};
  for (const [team, s] of [...sums.entries()].sort(([x], [y]) => x.localeCompare(y))) {
    out[team] = { games: s.games, perGame: Object.fromEntries(stats.map((k) => [k, round1(s.tot[k]! / s.games)])) };
  }
  return out;
}

/** A team's allowed number for a pick's market, combined markets added up from their parts. */
export function allowedValue(sport: string, market: string, perGame: Record<string, number>): number | null {
  const has = (keys: string[]) => keys.every((k) => typeof perGame[k] === "number");
  // The prop types added Dec 20 have no allowed numbers saved yet.
  if (market in EXTRA) return null;
  if (sport === "nba") {
    if (!has(["points", "rebounds", "assists", "threes"])) return null;
    const v = nbaStatOf(perGame as never, market as NbaMarket);
    return Number.isFinite(v) ? round1(v) : null;
  }
  if (sport === "nfl") {
    if (!has(["passYds", "rushYds", "recYds", "receptions"])) return null;
    const v = nflStatOf(perGame as never, market as NflMarket);
    return Number.isFinite(v) ? round1(v) : null;
  }
  if (sport === "nhl") return typeof perGame[market] === "number" ? perGame[market]! : null;
  return null;
}

/** Fewest games before a team's number is shown, so one odd night does not stand for a season. */
export const MIN_GAMES = 3;

/**
 * The opponent's allowed number for this market and where it ranks: 1 means it allows the most in the league.
 * Null when the opponent or the market has no number yet.
 */
export function opponentAllowed(table: AllowedTable | undefined, sport: string, market: string, opponent: string): { value: number; rank: number; of: number; games: number } | null {
  if (!table) return null;
  const opp = table[normalizeTeam(opponent)];
  if (!opp || opp.games < MIN_GAMES) return null;
  const value = allowedValue(sport, market, opp.perGame);
  if (value == null) return null;
  const all = Object.values(table).filter((t) => t.games >= MIN_GAMES).map((t) => allowedValue(sport, market, t.perGame)).filter((v): v is number => v != null);
  return { value, rank: 1 + all.filter((v) => v > value).length, of: all.length, games: opp.games };
}
