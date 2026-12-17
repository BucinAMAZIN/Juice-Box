// Grade the On Fire list from final box scores. Grades are write-once, like the streak grades.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { loadNbaBox, loadNflBox } from "../src/data/espn";
import { loadBoxscore, loadClubSchedule, loadSchedule } from "../src/data/nhl";
import { gradePending } from "../src/engine/daily";
import type { DayFile, DayGrades } from "../src/engine/types";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const files = existsSync(`${DATA}/onfire`) ? readdirSync(`${DATA}/onfire`).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
// The shared grader settles by each pick's side and line.
const days = files.map((f) => read<DayFile>(`${DATA}/onfire/${f}`));
const existing = new Map<string, DayGrades>();
for (const d of days) {
  const path = `${DATA}/onfire-grades/${d.date}.json`;
  if (existsSync(path)) existing.set(d.date, read<DayGrades>(path));
}
const { updated, log } = await gradePending({ loadSchedule, loadClubSchedule, loadBoxscore, loadNbaBox, loadNflBox }, days, existing, new Date());
for (const l of log) console.log(l);
if (log.length === 0) console.log("No On Fire rows to grade yet.");
if (dry) process.exit(0);
mkdirSync(`${DATA}/onfire-grades`, { recursive: true });
for (const [date, g] of updated) writeFileSync(`${DATA}/onfire-grades/${date}.json`, JSON.stringify(g, null, 2) + "\n");
