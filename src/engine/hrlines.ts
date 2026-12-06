import type { LineGame } from "./lines";
import { type BuyCall } from "./buy3";
import { canonTeam } from "./teamtrends";

/** One Hard Rock price on one line, with the selection id the bet link opens. */
export interface HrRung { line: number; american: number; sid: string }
/** Hard Rock's ladder for one game. Spread lines are from each team's side (negative when it lays points); totals are the number. */
export interface HrGame {
  gameId: string;
  start: string;
  away: string;
  home: string;
  spread: Record<string, HrRung[]>;
  total: { over: HrRung[]; under: HrRung[] };
}

const hit = (rungs: HrRung[] | undefined, line: number): HrRung | null => rungs?.find((r) => Math.abs(r.line - line) < 1e-9) ?? null;

/** The Hard Rock game for a tracked game: same two teams, kickoff within three hours. */
export function findHrGame(hr: HrGame[], g: LineGame, league: string): HrGame | null {
  const home = g.favHome ? g.fav : g.dog, away = g.favHome ? g.dog : g.fav;
  const a = canonTeam(league as "nfl", away), b = canonTeam(league as "nfl", home);
  return hr.find((x) => Math.abs(Date.parse(x.start) - Date.parse(g.start)) <= 3 * 3_600_000 && canonTeam(league as "nfl", x.away) === a && canonTeam(league as "nfl", x.home) === b) ?? null;
}

/** Hard Rock's price at the bought line of a Buy 3 call, or null when Hard Rock does not list that exact line. */
export function betFor(hr: HrGame | null, g: LineGame, kind: "spread" | "total", call: BuyCall): (HrRung & { text: string }) | null {
  if (!hr) return null;
  if (kind === "total") {
    const r = hit(call.side === "over" ? hr.total.over : hr.total.under, call.to);
    return r ? { ...r, text: `${call.side === "over" ? "Over" : "Under"} ${call.to}` } : null;
  }
  const fav = call.side === "favorite";
  const team = fav ? g.fav : g.dog;
  const line = fav ? -call.to : call.to;
  const ladder = Object.entries(hr.spread).find(([t]) => canonTeam("nfl", t) === canonTeam("nfl", team))?.[1];
  const r = hit(ladder, line);
  return r ? { ...r, text: `${team} ${line > 0 ? `+${line}` : line}` } : null;
}
