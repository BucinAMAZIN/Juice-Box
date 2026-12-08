/**
 * Who started and how many minutes everyone played, for every finished NBA game, one file per day.
 * Missing days are filled in a few games at a time, so it catches up on its own.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadNbaBox } from "../src/data/espn";

const DATA = "public/data";
const PER_RUN = 40;
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);
const tracked = read<{ games: Array<{ id: string; date: string; status: string }> }>(`${DATA}/lines/nba/tracked.json`, { games: [] });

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
