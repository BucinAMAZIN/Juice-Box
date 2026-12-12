/**
 * Save each pick's numbers on the day it is listed (streak picks, Daily 3 legs and both unders lists),
 * and add results as they are graded. Tracking only: no pick reads these files.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import type { AllowedFile, GameTotals } from "../src/engine/allowed";
import type { Daily3File } from "../src/engine/daily3";
import { updateSnapshots, type SnapshotContext, type SnapshotDay, type SnapshotPick } from "../src/engine/snapshot";
import type { DayGrades } from "../src/engine/types";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const now = new Date();
const today = easternDate(now.toISOString());
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);

const minutes = read<{ minutes?: Record<string, number>; nhl?: Record<string, number> }>(`${DATA}/nba-minutes.json`, {});
const gamesOf = (sport: string): GameTotals[] => Object.values(read<{ games: Record<string, GameTotals> }>(`${DATA}/allowed/${sport}-games.json`, { games: {} }).games);
const ctx: SnapshotContext = {
  seasonAvgs: read(`${DATA}/season-avgs.json`, {}),
  minutes: { nba: new Map(Object.entries(minutes.minutes ?? {})), nhl: new Map(Object.entries(minutes.nhl ?? {})) },
  allowed: read<AllowedFile | null>(`${DATA}/allowed.json`, null),
  games: { nba: gamesOf("nba"), nhl: gamesOf("nhl") },
  hitRates: read<{ cells?: SnapshotContext["hitRates"] }>(`${DATA}/hitrates.json`, {}).cells,
};

// Today plus any earlier day that already has snapshots waiting on results.
const dates = new Set([today]);
if (existsSync(`${DATA}/snapshots`)) for (const f of readdirSync(`${DATA}/snapshots`)) if (/^\d{4}-\d{2}-\d{2}\.json$/.test(f)) dates.add(f.slice(0, 10));
const daily3 = read<Daily3File>(`${DATA}/daily3.json`, { days: [] });

mkdirSync(`${DATA}/snapshots`, { recursive: true });
for (const date of [...dates].sort().slice(-10)) {
  const file = `${DATA}/snapshots/${date}.json`;
  const saved = read<SnapshotDay | null>(file, null);
  const streaks = read<{ picks: SnapshotPick[] }>(`${DATA}/streaks/${date}.json`, { picks: [] }).picks;
  const unders = read<{ picks: SnapshotPick[] }>(`${DATA}/unders/${date}.json`, { picks: [] }).picks;
  const results = new Map<string, { outcome: string; actual: number }>();
  for (const g of [...read<DayGrades>(`${DATA}/streak-grades/${date}.json`, { grades: [] } as never).grades ?? [], ...read<DayGrades>(`${DATA}/under-grades/${date}.json`, { grades: [] } as never).grades ?? []]) {
    results.set(g.pickId, { outcome: g.outcome, actual: g.actual });
  }
  const tickets = daily3.days.filter((d) => d.date === date).map((d) => ({ sport: d.sport ?? "nba", legIds: d.legs.map((l) => l.id) }));
  const { day, added, changed } = updateSnapshots(saved, date, [{ list: "streaks", picks: streaks }, { list: "unders", picks: unders }], tickets, results, ctx, now);
  const n = Object.keys(day.picks).length;
  if (n === 0) continue;
  console.log(`${date}: ${added} new snapshot(s), ${n} in all, ${Object.values(day.picks).filter((s) => s.result).length} with results`);
  if (!dry && changed) writeFileSync(file, JSON.stringify(day) + "\n");
}
if (dry) {
  const sample = Object.values(updateSnapshots(null, today, [{ list: "streaks", picks: read<{ picks: SnapshotPick[] }>(`${DATA}/streaks/${today}.json`, { picks: [] }).picks.slice(0, 2) }], [], new Map(), ctx, new Date(0)).day.picks)[0];
  console.log("Sample:", JSON.stringify(sample));
  console.log("Dry run: nothing written.");
}
