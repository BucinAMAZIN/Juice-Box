/**
 * Plain facts about a game that sit beside a call and are not part of it: rest days and back-to-backs, and NFL kickoff weather.
 * Display only. Tested against the line history: rest effects were small and noisy, so these are context, not a call.
 */
import { type LineGame } from "./lines";
import { type WeatherFile, weatherFlag, weatherFor } from "./weather";

/** Leagues that play most days, where rest is worth showing. */
export const REST_LEAGUES = new Set(["nba", "nhl", "ncaab"]);
const dayNum = (d: string): number => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10))) / 864e5;

/** Calendar days since the team's previous game in `games`: 1 is a back-to-back. Null when we have no earlier game for it. */
export function daysSince(team: string, g: LineGame, games: LineGame[]): number | null {
  let prev: LineGame | null = null;
  for (const x of games) if ((x.fav === team || x.dog === team) && x.id !== g.id && x.start < g.start && (!prev || x.start > prev.start)) prev = x;
  return prev ? dayNum(g.date) - dayNum(prev.date) : null;
}

export function contextFor(league: string, g: LineGame, games: LineGame[], weather?: WeatherFile | null): string[] {
  const out: string[] = [];
  if (league === "nfl" && weather) {
    const w = weatherFor(weather, g.favHome ? g.fav : g.dog, g.start);
    const flag = w && w.roof !== "dome" ? weatherFlag(w) : null;
    if (w && flag) {
      const bits = [w.windMph != null ? `wind ${w.windMph} mph${w.gustMph != null && w.gustMph > w.windMph ? `, gusts ${w.gustMph}` : ""}` : "", w.tempF != null ? `${w.tempF}°F` : "", w.precip != null && w.precip >= 50 ? `${w.precip}% rain` : ""].filter(Boolean);
      out.push(`Weather: ${flag} (${bits.join(", ")})`);
    }
  }
  if (REST_LEAGUES.has(league)) {
    const fr = daysSince(g.fav, g, games), dr = daysSince(g.dog, g, games);
    const b2b = (team: string, d: number | null) => (d === 1 ? out.push(`${team} on the second night of a back-to-back`) : 0);
    b2b(g.fav, fr);
    b2b(g.dog, dr);
    if (fr != null && dr != null && fr <= 7 && dr <= 7 && Math.abs(fr - dr) >= 2) out.push(`Rest: ${g.fav} ${fr - 1} day${fr - 1 === 1 ? "" : "s"} off, ${g.dog} ${dr - 1} day${dr - 1 === 1 ? "" : "s"} off`);
  }
  return out;
}
