import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { loadInjuries } from "../src/data/injuries";
import { lookupByName } from "../src/data/names";
import { parlayOdds, selectDaily3, type Daily3File } from "../src/engine/daily3";
import type { Injury } from "../src/engine/injury";
import type { DayFile } from "../src/engine/types";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);
const now = new Date();
const date = easternDate(now.toISOString());

const day = read<DayFile | null>(`${DATA}/streaks/${date}.json`, null);
const tracked = read<{ games: Array<{ id: string; date: string; start: string; fav: string; dog: string; spread: number }> }>(`${DATA}/lines/nba/tracked.json`, { games: [] });
const upcoming = (day?.picks ?? []).filter((p) => p.sport === "nba" && Date.parse(p.gameStart) > now.getTime());
const gameIds = [...new Set(upcoming.map((p) => p.gameId))];

// Injury lists per game. They cannot be looked up afterwards, so they are saved as they stood before the game.
const injuries = new Map<number, Map<string, Injury>>();
for (const id of gameIds) {
  try {
    injuries.set(id, await loadInjuries("nba", id));
  } catch (err) {
    console.log(`Injuries for game ${id} could not be read (${err instanceof Error ? err.message : err}); its legs are left out.`);
  }
}

const path = `${DATA}/daily3.json`;
const file = read<Daily3File>(path, { days: [] });
let legs = null;
if (file.days.some((d) => d.date === date)) console.log(`Daily 3 for ${date} is already locked.`);
else {
  const minutes = new Map(Object.entries(read<{ minutes: Record<string, number> }>(`${DATA}/nba-minutes.json`, { minutes: {} }).minutes));
  legs = selectDaily3(upcoming, {
    minutes,
    spreads: new Map(tracked.games.map((g) => [Number(g.id), g.spread])),
    listed: (p) => { const list = injuries.get(p.gameId); return !list || lookupByName(list, p.player) !== undefined; },
    now,
  });
  if (!legs) console.log(`No Daily 3 yet for ${date}: fewer than three games have a qualifying leg.`);
  else {
    for (const p of legs) console.log(`  ${p.player} ${p.line + 0.5}+ ${p.market} ${p.price} streak ${p.streak}`);
    console.log(`Daily 3 ${date}: ${parlayOdds(legs)}`);
  }
}
if (dry) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}
if (legs) writeFileSync(path, JSON.stringify({ days: [...file.days, { date, lockedAt: now.toISOString(), legs }] }, null, 2) + "\n");

if (injuries.size > 0) {
  mkdirSync(`${DATA}/nba-context`, { recursive: true });
  const ctxPath = `${DATA}/nba-context/${date}.json`;
  const ctx = read<{ games: Record<string, unknown> }>(ctxPath, { games: {} });
  // Days since the team's last game: 1 means the second night of a back-to-back.
  const rest = (team: string): number | null => {
    const last = tracked.games.filter((g) => (g.fav === team || g.dog === team) && g.date < date).map((g) => g.date).sort().pop();
    return last ? Math.round((Date.parse(date) - Date.parse(last)) / 86_400_000) : null;
  };
  for (const [id, list] of injuries) {
    const game = tracked.games.find((g) => Number(g.id) === id);
    ctx.games[id] = {
      savedAt: now.toISOString(),
      restDays: game ? { [game.fav]: rest(game.fav), [game.dog]: rest(game.dog) } : {},
      injuries: [...list].map(([name, i]) => ({ name, team: i.team ?? "", status: i.status })),
    };
  }
  writeFileSync(ctxPath, JSON.stringify(ctx) + "\n");
}
