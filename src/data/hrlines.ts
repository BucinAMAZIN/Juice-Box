import { normalizeTeam } from "./linemate";
import type { HrGame, HrRung } from "../engine/hrlines";

const BASE = "https://api.linemate.io/api";
const PAGE = 50;
const MAX_PAGES = 20;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** Every Hard Rock rung (the main line and each alternate) for one side of a market row. */
export function hrRungs(books: unknown, side: string): HrRung[] {
  const b = isObj(books) && isObj(books.hardrock) ? books.hardrock[side] : null;
  if (!isObj(b)) return [];
  const out = new Map<number, HrRung>();
  for (const r of [b.current, ...(isObj(b.alternates) ? Object.values(b.alternates) : [])]) {
    if (!isObj(r)) continue;
    const line = num(r.value);
    const american = isObj(r.odds) ? num(r.odds.american) : null;
    const d = isObj(r.operatorData) ? r.operatorData.selectionId : undefined;
    if (line == null || american == null || american === 0 || (typeof d !== "string" && typeof d !== "number")) continue;
    out.set(line, { line, american, sid: String(d) });
  }
  return [...out.values()].sort((x, y) => x.line - y.line);
}

/** Fold Linemate spread and game-total rows into one Hard Rock ladder per game. */
export function buildHrGames(rows: unknown[]): HrGame[] {
  const games = new Map<string, HrGame>();
  for (const raw of rows) {
    if (!isObj(raw) || raw.type !== "team" || !isObj(raw.market) || typeof raw.gameId !== "string" || typeof raw.timestamp !== "string") continue;
    const name = raw.market.name, outcome = raw.outcome;
    if (!((name === "SPREAD" && outcome === "cover") || (name === "GAME_TOTAL" && (outcome === "over" || outcome === "under")))) continue;
    const team = isObj(raw.team) && typeof raw.team.code === "string" ? normalizeTeam(raw.team.code) : "";
    if (!team) continue;
    const [, awayCode, homeCode] = raw.gameId.split("-");
    if (!awayCode || !homeCode) continue;
    const g = games.get(raw.gameId) ?? { gameId: raw.gameId, start: raw.timestamp, away: normalizeTeam(awayCode), home: normalizeTeam(homeCode), spread: {}, total: { over: [], under: [] } };
    games.set(raw.gameId, g);
    const merge = (into: HrRung[], rungs: HrRung[]) => [...new Map([...into, ...rungs].map((r) => [r.line, r])).values()].sort((x, y) => x.line - y.line);
    if (name === "SPREAD") g.spread[team] = merge(g.spread[team] ?? [], hrRungs(raw.market.books, "cover"));
    // A total row carries Hard Rock's prices for both sides, so an over row also fills in the under ladder.
    else for (const side of ["over", "under"] as const) g.total[side] = merge(g.total[side], hrRungs(raw.market.books, side));
  }
  return [...games.values()].filter((g) => Object.keys(g.spread).length > 0 || g.total.over.length > 0 || g.total.under.length > 0);
}

async function getJson(url: string): Promise<unknown> {
  const res = await fetch(url, { headers: { "user-agent": "Mozilla/5.0", accept: "application/json", origin: "https://linemate.io", referer: "https://linemate.io/" } });
  if (!res.ok) throw new Error(`Linemate ${res.status}`);
  return res.json();
}

/** Hard Rock's spread and total ladders for every game Linemate lists in a sport. */
export async function loadHrLines(sport: "nfl"): Promise<HrGame[]> {
  const rows: unknown[] = [];
  let failures = 0;
  for (const market of ["SPREAD", "GAME_TOTAL"]) {
    try {
      for (let page = 0; page < MAX_PAGES; page++) {
        const json = await getJson(`${BASE}/${sport}/v1/trends/straights?limit=${PAGE}&offset=${page * PAGE}&markets=${market}&lineTypes=ALTERNATE&lineTypes=MAIN`);
        const got = Array.isArray(json) ? json : [];
        rows.push(...got);
        if (got.length < PAGE) break;
      }
    } catch { failures++; }
  }
  if (failures === 2) throw new Error("every market request failed");
  return buildHrGames(rows);
}
