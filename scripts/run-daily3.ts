import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { hardRockUrl } from "../src/data/hardrock";
import { loadInjuries } from "../src/data/injuries";
import { hrRungAt, loadRowOffers } from "../src/data/linemate";
import { fullNameKey, lookupByName } from "../src/data/names";
import { RULE, parlayOdds, selectDaily3, type Daily3Day, type Daily3File } from "../src/engine/daily3";
import { STREAK_MARKETS_LM } from "../src/engine/streaks";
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

// Saved streak rows keep the first price seen, so read what Hard Rock offers right now.
let current = upcoming;
try {
  const offers = await loadRowOffers("nba", Object.keys(STREAK_MARKETS_LM.nba));
  if (offers.length === 0) throw new Error("no offers");
  current = upcoming.flatMap((p) => {
    for (const o of offers) {
      if (o.side !== "over" || STREAK_MARKETS_LM.nba[o.marketName] !== p.market || o.team !== p.team || fullNameKey(o.fullName) !== fullNameKey(p.player)) continue;
      const hr = hrRungAt(o, p.line);
      if (hr?.sid) return [{ ...p, price: hr.american, sid: hr.sid, url: hardRockUrl([hr.sid]), book: "Hard Rock" }];
    }
    return [];
  });
  console.log(`Current Hard Rock prices for ${current.length} of ${upcoming.length} streak rows.`);
} catch (err) {
  console.log(`Current prices could not be read (${err instanceof Error ? err.message : err}); using the saved ones.`);
}

const path = `${DATA}/daily3.json`;
const file = read<Daily3File>(path, { days: [] });
const saved = file.days.find((d) => d.date === date);
let entry: Daily3Day | null = null;
if (saved && saved.legs.some((p) => Date.parse(p.gameStart) <= now.getTime())) console.log(`Daily 3 for ${date} is final: a leg's game has started.`);
else if (gameIds.length === 0) console.log(`No upcoming NBA games with streaks for ${date}.`);
else {
  const minutes = new Map(Object.entries(read<{ minutes: Record<string, number> }>(`${DATA}/nba-minutes.json`, { minutes: {} }).minutes));
  const before = new Set((saved?.legs ?? []).map((p) => p.id));
  const legs = selectDaily3(current, {
    minutes,
    spreads: new Map(tracked.games.map((g) => [Number(g.id), g.spread])),
    listed: (p) => { const list = injuries.get(p.gameId); return !list || lookupByName(list, p.player) !== undefined; },
    now,
  }, before);
  if (!legs) console.log(`No Daily 3 can be built for ${date} right now${saved ? "; keeping the earlier one" : ""}.`);
  else {
    const kept = new Set(legs.map((p) => p.id));
    const swapped = [...(saved?.swapped ?? []), ...(saved?.legs ?? []).filter((p) => !kept.has(p.id)).map((p) => `${p.player} ${p.line + 0.5}+ ${p.market}`)];
    const same = saved && saved.legs.every((p) => legs.some((l) => l.id === p.id && l.price === p.price && l.sid === p.sid));
    if (!same) entry = { date, lockedAt: now.toISOString(), rule: RULE, legs, ...(swapped.length ? { swapped: [...new Set(swapped)] } : {}) };
    for (const p of legs) console.log(`  ${p.player} ${p.line + 0.5}+ ${p.market} ${p.price} streak ${p.streak}`);
    console.log(`Daily 3 ${date}: ${parlayOdds(legs)}`);
  }
}
if (dry) {
  if (entry) console.log(`DAILY3_JSON ${JSON.stringify(entry)}`);
  console.log("Dry run: nothing written.");
  process.exit(0);
}
if (entry) writeFileSync(path, JSON.stringify({ days: [...file.days.filter((d) => d.date !== date), entry] }, null, 2) + "\n");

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
