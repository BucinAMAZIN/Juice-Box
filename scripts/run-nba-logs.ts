/**
 * Who started and how many minutes everyone played, for every finished NBA game, one file per day.
 * Missing days are filled in a few games at a time, so it catches up on its own.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { buildRecent, type LogFiles } from "../src/engine/gamelog";
import { loadNbaBox } from "../src/data/espn";

const DATA = "public/data";
const PER_RUN = 150;
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);
type G = { id: string; date: string; status: string };
const tracked = read<{ games: G[] }>(`${DATA}/lines/nba/tracked.json`, { games: [] });
// Tracked games first, then the older games listed by the backfill step so every chart can reach back 20 games.
const backfill = read<{ games: G[] }>(`${DATA}/backfill/nba.json`, { games: [] });
tracked.games = [...new Map([...tracked.games, ...backfill.games].map((g) => [g.id, g])).values()];

type Log = { games: Record<string, unknown[]> };
const logs = new Map<string, Log>();
const logFor = (date: string): Log => logs.get(date) ?? logs.set(date, read<Log>(`${DATA}/nba-logs/${date}.json`, { games: {} })).get(date)!;
const missing = tracked.games.filter((g) => g.status === "post" && !logFor(g.date).games[g.id]);
const changed = new Set<string>();
for (const g of missing.slice(0, dry ? 1 : PER_RUN)) {
  try {
    const box = await loadNbaBox(Number(g.id));
    if (!box || !box.final) continue;
    logFor(g.date).games[g.id] = box.players.map(({ name, team, starter, minutes, points, rebounds, assists, threes }) => ({ name, team, starter, minutes, points, rebounds, assists, threes }));
    changed.add(g.date);
    console.log(`  ${g.date} game ${g.id}: ${box.players.length} players, ${box.players.filter((p) => p.starter).length} starters`);
  } catch (err) {
    console.log(`  game ${g.id}: ${err instanceof Error ? err.message : err}`);
  }
}
console.log(`NBA game logs: ${changed.size} day(s) updated, ${missing.length} game(s) were missing.`);
if (dry) process.exit(0);
mkdirSync(`${DATA}/nba-logs`, { recursive: true });
for (const date of changed) writeFileSync(`${DATA}/nba-logs/${date}.json`, JSON.stringify(logs.get(date)) + "\n");

// Every player's last 20 games in one small file, for the chart on a pick's detail panel.
const all: LogFiles = {};
for (const f of readdirSync(`${DATA}/nba-logs`).filter((n) => /^\d{4}-\d\d-\d\d\.json$/.test(n))) all[f.slice(0, 10)] = read(`${DATA}/nba-logs/${f}`, { games: {} }) as LogFiles[string];
writeFileSync(`${DATA}/recent-games.json`, JSON.stringify(buildRecent(all, new Date().toISOString())) + "\n");
