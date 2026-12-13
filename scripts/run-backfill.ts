/**
 * Lists each team's last 20 finished games across this season and last, so the logs scripts can fill in the older games
 * a player's chart needs. Writes public/data/backfill/<sport>.json, newest first. Display only; refreshed every two days.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { backfillGames, type BackfillGame } from "../src/data/backfill";

const DATA = "public/data/backfill";
const SPORTS = [
  { id: "nba", site: "https://site.api.espn.com/apis/site/v2/sports/basketball/nba" },
  { id: "nhl", site: "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl" },
  { id: "nfl", site: "https://site.api.espn.com/apis/site/v2/sports/football/nfl" },
] as const;
const get = async (url: string): Promise<unknown> => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json(); };
const today = new Date().toISOString().slice(0, 10);
mkdirSync(DATA, { recursive: true });

for (const sp of SPORTS) {
  const file = `${DATA}/${sp.id}.json`;
  if (existsSync(file)) {
    const prev = JSON.parse(readFileSync(file, "utf8")) as { updatedAt?: string; games?: unknown[] };
    if (prev.games?.length && prev.updatedAt && Date.now() - Date.parse(prev.updatedAt) < 2 * 864e5) { console.log(`${sp.id}: list is fresh, skipped.`); continue; }
  }
  try {
    const teams = (await get(`${sp.site}/teams`)) as { sports?: Array<{ leagues?: Array<{ teams?: Array<{ team?: { id?: string } }> }> }> };
    const ids = (teams.sports?.[0]?.leagues?.[0]?.teams ?? []).map((t) => t.team?.id).filter((x): x is string => !!x);
    const year = Number(today.slice(0, 4)), month = Number(today.slice(5, 7));
    const season = sp.id === "nfl" ? (month >= 8 ? year : year - 1) : (month >= 9 ? year + 1 : year);
    const byTeam: BackfillGame[][] = [];
    for (const id of ids) {
      const all: BackfillGame[] = [];
      for (const s of [season, season - 1]) {
        try { all.push(...backfillGames(await get(`${sp.site}/teams/${id}/schedule?season=${s}`))); } catch (err) { console.log(`  ${sp.id} team ${id} season ${s}: ${err instanceof Error ? err.message : err}`); }
      }
      byTeam.push(all);
    }
    const games = backfillGames.merge(byTeam, 20).filter((g) => g.date <= today);
    if (!games.length) { console.log(`${sp.id}: no games found, keeping the old list.`); continue; }
    writeFileSync(file, JSON.stringify({ updatedAt: new Date().toISOString(), games: games.map((g) => ({ ...g, status: "post" })) }) + "\n");
    console.log(`${sp.id}: ${games.length} games listed from ${ids.length} teams.`);
  } catch (err) {
    console.log(`${sp.id}: ${err instanceof Error ? err.message : err}`);
  }
}
