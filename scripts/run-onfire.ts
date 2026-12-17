// On Fire: every over at 80%+ over the last 5, 10, 15 or 20 games, from our own game logs. Saved like the streak list: a saved row never changes.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { loadNbaScoreboard, loadNflWeek } from "../src/data/espn";
import { loadRowOffers } from "../src/data/linemate";
import { loadSchedule } from "../src/data/nhl";
import { buildOnFirePicks, type RecentLogs } from "../src/engine/onfire";
import { STREAK_MARKETS_LM, appendStreaks, type GameRef } from "../src/engine/streaks";
import type { DayFile, HandedPick } from "../src/engine/types";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const now = new Date();
const date = easternDate(now.toISOString());

const games: Record<"nba" | "nfl" | "nhl", () => Promise<GameRef[]>> = {
  nba: () => loadNbaScoreboard(date),
  nfl: async () => (await loadNflWeek()).games,
  nhl: () => loadSchedule(date),
};
const logFile: Record<"nba" | "nfl" | "nhl", string> = { nba: "recent-games.json", nfl: "nfl-recent-games.json", nhl: "nhl-recent-games.json" };
const logsFor = (sport: "nba" | "nfl" | "nhl"): RecentLogs => {
  const f = `${DATA}/${logFile[sport]}`;
  return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as { players: RecentLogs }).players : {};
};

const picks: HandedPick[] = [];
const notes: string[] = [];
for (const sport of ["nba", "nfl", "nhl"] as const) {
  try {
    const [offers, slate] = await Promise.all([loadRowOffers(sport, Object.keys(STREAK_MARKETS_LM[sport])), games[sport]()]);
    const { picks: p, log } = buildOnFirePicks(sport, offers, slate, now, date, logsFor(sport));
    for (const l of log) console.log(l);
    picks.push(...p);
    if (p.length === 0) notes.push(`${sport.toUpperCase()}: nothing at 80%+ with a price today.`);
  } catch (err) {
    console.log(`${sport.toUpperCase()}: skipped (${err instanceof Error ? err.message : err})`);
    notes.push(`${sport.toUpperCase()}: Linemate or the schedule could not be read this run.`);
  }
}
if (dry) {
  console.log(`Dry run: ${picks.length} On Fire rows, nothing written.`);
  process.exit(0);
}
if (picks.length === 0) {
  console.log("Nothing to save.");
  process.exit(0);
}
mkdirSync(`${DATA}/onfire`, { recursive: true });
const file = `${DATA}/onfire/${date}.json`;
const saved = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as DayFile) : null;
const { day, added } = appendStreaks(saved, date, picks, notes, now);
if (added > 0 || !saved || JSON.stringify(saved) !== JSON.stringify(day)) writeFileSync(file, JSON.stringify({ ...day, modelVersion: "onfire-v1" }) + "\n");
console.log(`${file}: ${added} new On Fire row(s) added.`);
const dates = readdirSync(`${DATA}/onfire`).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.replace(".json", "")).sort();
writeFileSync(`${DATA}/onfire/index.json`, JSON.stringify({ dates, updatedAt: now.toISOString() }) + "\n");
