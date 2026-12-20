/**
 * Football legs on My plays that are not one of our tracked picks (a prop we do not list, such as rushing attempts):
 * find the player in that day's NFL box scores and read his number, so the leg grades itself from the box score.
 * Added Dec 20 for Jasen's "Breece Hall 9+ rushing attempts" leg.
 */
import { NFL_SITE, parseNflBox, type NflLine } from "./espn";
import { espnStatus } from "./live";
import { matchPlayer } from "./names";
import type { GameStatus } from "../engine/live";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** NFL markets a slip leg can carry that the box score answers. */
export const NFL_BOX_MARKETS: ReadonlySet<string> = new Set(["rushAtt", "passYds", "rushYds", "recYds", "receptions", "rushRecYds", "passTds", "tds"]);

export interface BoxGame { gameId: string; status: GameStatus; players: NflLine[] }

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(`${url}${url.includes("?") ? "&" : "?"}_=${Date.now()}`, { headers: { accept: "application/json" } });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

/** Every NFL game on a day (YYYY-MM-DD, Eastern) with its status and box score so far. */
export async function loadNflDay(date: string): Promise<BoxGame[]> {
  const board = await getJson(`${NFL_SITE}/scoreboard?dates=${date.replace(/-/g, "")}`);
  const ids = (isObj(board) && Array.isArray(board.events) ? board.events.filter(isObj) : []).map((e) => (typeof e.id === "string" ? e.id : "")).filter(Boolean);
  const games = await Promise.all(ids.map(async (id) => {
    try {
      const json = await getJson(`${NFL_SITE}/summary?event=${id}`);
      return { gameId: id, status: espnStatus(json, "nfl"), players: parseNflBox(json, Number(id))?.players ?? [] };
    } catch {
      return null;
    }
  }));
  return games.filter((g): g is BoxGame => g != null);
}

/** The player's line and his game's status, or null when no game that day lists him (not started, or name unclear). */
export function findInDay(games: BoxGame[], player: string): { line: NflLine; status: GameStatus } | null {
  for (const g of games) {
    const l = matchPlayer(g.players, player);
    if (typeof l !== "string") return { line: l, status: g.status };
  }
  return null;
}
