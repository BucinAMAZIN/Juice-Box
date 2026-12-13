// Grade the unders list (NHL, NBA and NFL) from final box scores. Grades are write-once, like the streak grades.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { loadNbaBox, loadNflBox } from "../src/data/espn";
import { loadBoxscore, loadClubSchedule, loadSchedule } from "../src/data/nhl";
import { gradePending } from "../src/engine/daily";
import type { DayFile, DayGrades } from "../src/engine/types";
import type { UnderDay } from "../src/engine/unders";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string): T => JSON.parse(readFileSync(path, "utf8")) as T;
const files = existsSync(`${DATA}/unders`) ? readdirSync(`${DATA}/unders`).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).sort() : [];
// The shared grader settles by each pick's side and line, so an under grades as an under.
const days = files.map((f) => read<UnderDay>(`${DATA}/unders/${f}`)).map((d) => ({ ...d, modelVersion: "unders", tickets: [], notes: [] }) as unknown as DayFile);
const existing = new Map<string, DayGrades>();
for (const d of days) {
  const path = `${DATA}/under-grades/${d.date}.json`;
  if (existsSync(path)) existing.set(d.date, read<DayGrades>(path));
}
const { updated, log } = await gradePending({ loadSchedule, loadClubSchedule, loadBoxscore, loadNbaBox, loadNflBox }, days, existing, new Date());
for (const l of log) console.log(l);
if (log.length === 0) console.log("No unders to grade yet.");
if (dry) process.exit(0);
mkdirSync(`${DATA}/under-grades`, { recursive: true });
for (const [date, g] of updated) writeFileSync(`${DATA}/under-grades/${date}.json`, JSON.stringify(g, null, 2) + "\n");
