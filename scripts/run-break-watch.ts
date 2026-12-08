import { existsSync, readFileSync, readdirSync } from "node:fs";
import { watchReport } from "../src/engine/breakwatch";
import type { DayFile, DayGrades } from "../src/engine/types";

const DATA = "public/data";
const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const days = readdirSync(`${DATA}/streaks`)
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
  .filter((f) => existsSync(`${DATA}/streak-grades/${f}`))
  .map((f) => ({ picks: read<DayFile>(`${DATA}/streaks/${f}`).picks, grades: read<DayGrades>(`${DATA}/streak-grades/${f}`).grades }));
// Only streaks tagged as they were saved count: the games that suggested the idea cannot also test it.
const since = days.flatMap((d) => d.picks.filter((p) => p.watch || p.seasonAvg != null).map((p) => p.createdAt)).sort()[0];
if (!since) console.log("No tagged streaks have been graded yet.");
else {
  console.log(`Break watch since ${since.slice(0, 10)} (one row per player, game and stat)`);
  for (const r of watchReport(days, since)) console.log(`  ${r.label.padEnd(28)} n=${String(r.n).padStart(5)}  hit ${(r.hit * 100).toFixed(1)}%  priced ${(r.priced * 100).toFixed(1)}%`);
}
