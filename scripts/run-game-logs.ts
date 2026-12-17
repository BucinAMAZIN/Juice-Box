/**
 * Every player's lines from finished NHL and NFL games, one file per day, plus one small "last 20 games" file per sport for
 * the chart on a pick's details. Catches up a few games at a time, like the NBA one. Display only.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildRecentSport, type SportLogs } from "../src/engine/gamelog";
import { parseNhlLog, parseNflLog } from "../src/data/gamelogs";

const DATA = "public/data";
const PER_RUN = 150;
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);

const SPORTS = [
  { id: "nhl", site: "https://site.api.espn.com/apis/site/v2/sports/hockey/nhl", parse: parseNhlLog, out: "nhl-recent-games.json" },
  { id: "nfl", site: "https://site.api.espn.com/apis/site/v2/sports/football/nfl", parse: parseNflLog, out: "nfl-recent-games.json" },
] as const;

for (const sp of SPORTS) {
  const tracked = read<{ games: Array<{ id: string; date: string; status: string }> }>(`${DATA}/lines/${sp.id}/tracked.json`, { games: [] });
  const dir = `${DATA}/${sp.id}-logs`;
  const logs: SportLogs = {};
  if (existsSync(dir)) for (const f of readdirSync(dir).filter((n) => /^\d{4}-\d\d-\d\d\.json$/.test(n))) logs[f.slice(0, 10)] = read(`${dir}/${f}`, { games: {} });
  const backfill = read<{ games: Array<{ id: string; date: string; status: string }> }>(`${DATA}/backfill/${sp.id}.json`, { games: [] });
  const all = [...new Map([...tracked.games, ...backfill.games].map((g) => [g.id, g])).values()];
  // Football logs saved before touchdowns were kept are fetched again once, so the touchdown markets have a history.
  const lacksTds = (g: { id: string; date: string }): boolean => sp.id === "nfl" && (logs[g.date]?.games[g.id]?.length ?? 0) > 0 && logs[g.date]!.games[g.id]!.every((r) => r.passTds == null);
  const missing = all.filter((g) => g.status === "post" && (!logs[g.date]?.games[g.id] || lacksTds(g)));
  const changed = new Set<string>();
  for (const g of missing.slice(0, dry ? 1 : PER_RUN)) {
    try {
      const res = await fetch(`${sp.site}/summary?event=${g.id}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const parsed = sp.parse(await res.json());
      if (!parsed || !parsed.final) continue;
      (logs[g.date] ??= { games: {} }).games[g.id] = parsed.rows;
      changed.add(g.date);
      console.log(`  ${sp.id} ${g.date} game ${g.id}: ${parsed.rows.length} players`);
    } catch (err) {
      console.log(`  ${sp.id} game ${g.id}: ${err instanceof Error ? err.message : err}`);
    }
  }
  console.log(`${sp.id.toUpperCase()} game logs: ${changed.size} day(s) updated, ${missing.length} game(s) were missing.`);
  if (dry) continue;
  mkdirSync(dir, { recursive: true });
  for (const d of changed) writeFileSync(`${dir}/${d}.json`, JSON.stringify(logs[d]) + "\n");
  if (Object.keys(logs).length) writeFileSync(`${DATA}/${sp.out}`, JSON.stringify(buildRecentSport(logs, new Date().toISOString())) + "\n");
}
