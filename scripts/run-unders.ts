// Unders: today's NHL unders on the higher lines, plus NBA and NFL unders on lines above the season average, priced at Hard Rock. Separate from the Daily 3.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { loadNbaScoreboard, loadNflWeek } from "../src/data/espn";
import { loadRowOffers } from "../src/data/linemate";
import { loadSchedule } from "../src/data/nhl";
import { UNDER_MARKETS, appendUnders, buildUnders, type UnderDay, type UnderPick, type UnderSport } from "../src/engine/unders";
import type { GameRef } from "../src/engine/streaks";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const now = new Date();
const date = easternDate(now.toISOString());

const avgFile = `${DATA}/season-avgs.json`;
const allAvgs = existsSync(avgFile) ? (JSON.parse(readFileSync(avgFile, "utf8")) as Partial<Record<UnderSport, Record<string, Partial<Record<string, number>>>>>) : {};
const slates: Record<UnderSport, () => Promise<GameRef[]>> = { nhl: () => loadSchedule(date), nba: () => loadNbaScoreboard(date), nfl: async () => (await loadNflWeek()).games };
const picks: UnderPick[] = [];
for (const sport of ["nhl", "nba", "nfl"] as const) {
  try {
    const [offers, games] = await Promise.all([loadRowOffers(sport, Object.keys(UNDER_MARKETS[sport])), slates[sport]()]);
    const { picks: p, log } = buildUnders(offers, games, new Map(Object.entries(allAvgs[sport] ?? {})), now, date, sport);
    for (const l of log) console.log(l);
    picks.push(...p);
  } catch (err) {
    console.log(`${sport.toUpperCase()} unders: skipped (${err instanceof Error ? err.message : err})`);
  }
}
for (const p of picks) console.log(`  ${p.sport} ${p.team} ${p.player} under ${p.line} ${p.market} ${p.price}${p.aboveAvg ? "  above season avg" : ""}${p.underStreak ? `  under streak ${p.underStreak}` : ""}${p.overStreak ? `  over streak ${p.overStreak}` : ""}`);
if (dry) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}
if (picks.length === 0) {
  console.log("No unders to save.");
  process.exit(0);
}
mkdirSync(`${DATA}/unders`, { recursive: true });
const file = `${DATA}/unders/${date}.json`;
const saved = existsSync(file) ? (JSON.parse(readFileSync(file, "utf8")) as UnderDay) : null;
const { day, added } = appendUnders(saved, date, picks, now);
if (added > 0 || !saved) writeFileSync(file, JSON.stringify(day, null, 2) + "\n");
console.log(`${file}: ${added} new under(s) added.`);
const dates = readdirSync(`${DATA}/unders`).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.replace(".json", "")).sort();
writeFileSync(`${DATA}/unders/index.json`, JSON.stringify({ dates, updatedAt: now.toISOString() }, null, 2) + "\n");
