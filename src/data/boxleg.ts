/**
 * Slip legs on My plays that are not one of our tracked picks (a prop or a line we did not list): find the player in that
 * day's ESPN box scores and read his number, so the leg shows its count live and grades itself at the final.
 * Added Dec 20 for Jasen's "Breece Hall 9+ rushing attempts" leg, then widened to every sport ("We should allow all props").
 */
import { NFL_SITE, SITE as NBA_SITE, parseNbaBox, parseNflBox } from "./espn";
import { espnStatus, parseEspnNhlBox } from "./live";
import { lookupByName, matchPlayer } from "./names";
import { normalizeTeam } from "./linemate";
import { parseInjuries } from "./injuries";
import type { Injury } from "../engine/injury";
import type { GameStatus } from "../engine/live";
import { statOf as nbaStat } from "../engine/nba";
import { statOf as nflStat } from "../engine/nfl";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const NHL_SITE = "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl";

export type BoxSport = "nfl" | "nba" | "nhl";
/** The slip markets each sport's box score answers. Points and assists are both basketball and hockey, so both are tried. */
export const BOX_MARKETS: Record<BoxSport, ReadonlySet<string>> = {
  nfl: new Set(["rushAtt", "passAtt", "passCmp", "ints", "kickPts", "fgm", "xpm", "passYds", "rushYds", "recYds", "receptions", "rushRecYds", "passTds", "tds"]),
  nba: new Set(["points", "rebounds", "assists", "threes", "pr", "pa", "ra", "pra", "steals", "stocks", "dd"]),
  nhl: new Set(["sog", "points", "goals", "assists"]),
};
/** The football ones, kept for older callers. */
export const NFL_BOX_MARKETS = BOX_MARKETS.nfl;
export const boxSportsFor = (market: string): BoxSport[] => (Object.keys(BOX_MARKETS) as BoxSport[]).filter((s) => BOX_MARKETS[s].has(market));

/** A player's line in one game: his name and a reader for any market of that sport. */
export interface BoxRow { name: string; team?: string; stat(market: string): number }
export interface BoxGame { gameId: string; sport: BoxSport; status: GameStatus; players: BoxRow[]; /** Both teams' codes, so a player with no line yet can still be placed in his game. */ teams?: string[]; /** The game's injury report (NBA and NFL), by full name. */ injuries?: Map<string, Injury> }

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}_=${Date.now()}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

const SITES: Record<BoxSport, string> = { nfl: NFL_SITE, nba: NBA_SITE, nhl: NHL_SITE };

function rowsOf(sport: BoxSport, json: unknown, id: string): BoxRow[] {
  if (sport === "nfl") return (parseNflBox(json, Number(id))?.players ?? []).map((l) => ({ name: l.name, team: l.team, stat: (m) => nflStat(l, m as never) }));
  if (sport === "nba") return (parseNbaBox(json, Number(id))?.players ?? []).map((l) => ({ name: l.name, team: l.team, stat: (m) => nbaStat(l, m as never) }));
  return parseEspnNhlBox(json).map((l) => ({ name: l.name, stat: (m) => (m === "sog" ? l.sog : m === "goals" ? l.goals : m === "assists" ? l.assists : l.points) }));
}

/** Every game of one sport on a day (YYYY-MM-DD, Eastern), with its status and box score so far. */
export async function loadBoxDay(sport: BoxSport, date: string): Promise<BoxGame[]> {
  const board = await getJson(`${SITES[sport]}/scoreboard?dates=${date.replace(/-/g, "")}`);
  const ids = (isObj(board) && Array.isArray(board.events) ? board.events.filter(isObj) : []).map((e) => (typeof e.id === "string" ? e.id : "")).filter(Boolean);
  const games = await Promise.all(ids.map(async (id): Promise<BoxGame | null> => {
    try {
      const json = await getJson(`${SITES[sport]}/summary?event=${id}`);
      const comps = isObj(json) && isObj(json.header) && Array.isArray(json.header.competitions) && isObj(json.header.competitions[0]) && Array.isArray(json.header.competitions[0].competitors) ? json.header.competitions[0].competitors.filter(isObj) : [];
      const teams = comps.map((c) => (isObj(c.team) && typeof c.team.abbreviation === "string" ? c.team.abbreviation.toUpperCase() : "")).filter(Boolean);
      return { gameId: id, sport, status: espnStatus(json, sport), players: rowsOf(sport, json, id), teams, ...(sport === "nhl" ? {} : { injuries: parseInjuries(json) }) };
    } catch {
      return null;
    }
  }));
  return games.filter((g): g is BoxGame => g != null);
}

/**
 * The player's game status and his number for the market, or null when no game that day lists him (or the name is unclear).
 * played is true when the box score lists him: in the NBA that means he has logged minutes.
 */
export function findInDay(games: BoxGame[], player: string, market: string, team?: string, sport: BoxSport = "nfl"): { sport: BoxSport; status: GameStatus; actual: number; gameId: string; played: boolean } | null {
  for (const g of games) {
    const l = matchPlayer(g.players, player);
    if (typeof l !== "string") return { sport: g.sport, status: g.status, actual: l.stat(market), gameId: g.gameId, played: true };
  }
  // A player with no line yet (no catch yet, or still on the bench): place him by his team, at zero so far.
  // Dec 20: Kirk Cousins showed no live box until the Vikings' first pass.
  const t = team ? normalizeTeam(team.toUpperCase()) : "";
  const g = t ? games.find((x) => x.sport === sport && x.teams?.some((c) => normalizeTeam(c) === t)) : undefined;
  return g ? { sport: g.sport, status: g.status, actual: 0, gameId: g.gameId, played: false } : null;
}

/** The player's entry on any injury report in these games, with the game it is for. */
export function injuryInDay(games: BoxGame[], player: string): { injury: Injury; game: BoxGame } | null {
  for (const g of games) {
    const i = g.injuries ? lookupByName(g.injuries, player) : undefined;
    if (i) return { injury: i, game: g };
  }
  return null;
}
