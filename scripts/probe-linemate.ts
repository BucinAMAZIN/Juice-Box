import { mkdirSync, writeFileSync } from "node:fs";

/**
 * One-off probe, run from GitHub Actions (Dec 20): which player prop markets Linemate lists for each sport today, and how many
 * rows carry a Hard Rock price. Read-only. Tries the plain list first, then a set of likely market names one by one.
 */
const BASE = "https://api.linemate.io/api";
const H = { "user-agent": "Mozilla/5.0", accept: "application/json", origin: "https://linemate.io", referer: "https://linemate.io/" };
const get = async (u: string): Promise<unknown> => { try { const r = await fetch(u, { headers: H }); return r.ok ? await r.json() : `HTTP ${r.status}`; } catch (e) { return String(e); } };
const LIKELY: Record<string, string[]> = {
  nfl: ["RUSHING_ATTEMPTS", "RUSHING_ATTEMPT", "CARRIES", "PASSING_ATTEMPTS", "PASSING_COMPLETIONS", "COMPLETIONS", "INTERCEPTIONS", "PASSING_INTERCEPTIONS", "LONGEST_RECEPTION", "LONGEST_RUSH", "LONGEST_PASS_COMPLETION", "LONGEST_COMPLETION", "PASSING_PLUS_RUSHING_YARDS", "TACKLES", "TACKLES_PLUS_ASSISTS", "SACKS", "KICKING_POINTS", "FIELD_GOALS_MADE", "EXTRA_POINTS_MADE", "RECEIVING_TOUCHDOWNS", "RUSHING_TOUCHDOWNS", "FIRST_TOUCHDOWN_SCORER", "PASSING_TOUCHDOWNS", "ANYTIME_TOUCHDOWN_SCORER", "RECEPTIONS", "RUSHING_YARDS", "RECEIVING_YARDS", "PASSING_YARDS", "RUSHING_PLUS_RECEIVING_YARDS"],
  nba: ["STEALS", "BLOCKS", "STEALS_PLUS_BLOCKS", "TURNOVERS", "DOUBLE_DOUBLE", "TRIPLE_DOUBLE", "FIELD_GOALS_MADE", "FREE_THROWS_MADE", "THREE_POINTS_ATTEMPTED", "POINTS", "REBOUNDS", "ASSISTS", "THREE_POINTS_MADE", "POINTS_PLUS_REBOUNDS", "POINTS_PLUS_ASSISTS", "ASSISTS_PLUS_REBOUNDS", "POINTS_PLUS_ASSISTS_PLUS_REBOUNDS", "OFFENSIVE_REBOUNDS", "DEFENSIVE_REBOUNDS"],
  nhl: ["SHOTS_ON_GOAL", "POINTS", "ASSISTS", "GOALS", "ANYTIME_GOAL_SCORER", "POWER_PLAY_POINTS", "BLOCKED_SHOTS", "HITS", "SAVES", "GOALIE_SAVES", "GOALS_AGAINST", "TIME_ON_ICE", "FACEOFFS_WON", "PENALTY_MINUTES", "PLUS_MINUS"],
};
const out: Record<string, unknown> = {};
for (const sport of ["nfl", "nba", "nhl"]) {
  const plain: Record<string, { rows: number; hr: number }> = {};
  for (let page = 0; page < 40; page++) {
    const j = await get(`${BASE}/${sport}/v1/trends/straights?limit=50&offset=${page * 50}&lineTypes=ALTERNATE&lineTypes=MAIN`);
    if (!Array.isArray(j)) { plain[`error page ${page}`] = { rows: 0, hr: 0 }; console.log(sport, page, j); break; }
    for (const r of j as Array<Record<string, any>>) {
      const name = r?.market?.name ?? "?";
      const e = (plain[`${r?.type}:${name}`] ??= { rows: 0, hr: 0 });
      e.rows++;
      if (r?.market?.books?.hardrock) e.hr++;
    }
    if (j.length < 50) break;
  }
  const named: Record<string, unknown> = {};
  for (const m of LIKELY[sport]!) {
    const j = await get(`${BASE}/${sport}/v1/trends/straights?limit=50&markets=${m}&lineTypes=ALTERNATE&lineTypes=MAIN`);
    named[m] = Array.isArray(j) ? { rows: j.length, hr: j.filter((r: any) => r?.market?.books?.hardrock).length, sample: j[0] ? { type: j[0].type, market: j[0].market?.name, line: j[0].line ?? j[0].market?.line } : null } : j;
  }
  out[sport] = { plain, named };
  console.log(sport, JSON.stringify(plain), JSON.stringify(named));
}
mkdirSync("probe", { recursive: true });
writeFileSync("probe/markets.json", JSON.stringify(out, null, 1) + "\n");
