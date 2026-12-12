// NHL unders: list today's under bets on the higher lines, priced at Hard Rock. Separate from the Daily 3.
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { loadRowOffers } from "../src/data/linemate";
import { loadSchedule } from "../src/data/nhl";
import { UNDER_MARKETS_LM, appendUnders, buildUnders, type UnderDay, type UnderMarket } from "../src/engine/unders";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const now = new Date();
const date = easternDate(now.toISOString());

const avgFile = `${DATA}/season-avgs.json`;
const nhlAvgs = existsSync(avgFile) ? ((JSON.parse(readFileSync(avgFile, "utf8")) as { nhl?: Record<string, Partial<Record<UnderMarket, number>>> }).nhl ?? {}) : {};
const [offers, games] = await Promise.all([loadRowOffers("nhl", Object.keys(UNDER_MARKETS_LM)), loadSchedule(date)]);
const { picks, log } = buildUnders(offers, games, new Map(Object.entries(nhlAvgs)), now, date);
for (const l of log) console.log(l);
for (const p of picks) console.log(`  ${p.team} ${p.player} under ${p.line} ${p.market} ${p.price}${p.aboveAvg ? "  above season avg" : ""}${p.underStreak ? `  under streak ${p.underStreak}` : ""}${p.overStreak ? `  over streak ${p.overStreak}` : ""}`);
if (dry) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}
if (picks.length === 0) {
  console.log("No NHL unders to save.");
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
