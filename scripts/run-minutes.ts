import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { loadNbaMinutes, loadNbaSeasonAverages, loadNflSeasonAverages } from "../src/data/espn";
import { fullNameKey } from "../src/data/names";
import { loadNhlSeasonAverages, loadNhlToi } from "../src/data/nhl";

const date = new Date().toLocaleDateString("en-CA", { timeZone: "America/New_York" });
// When the NHL stats site fails, keep the last NHL numbers we had rather than writing none.
const readOld = <T>(path: string): T | null => { try { return existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : null; } catch { return null; } };
const oldAvgs = readOld<{ nhl?: Record<string, unknown> }>("public/data/season-avgs.json");
const oldMinutes = readOld<{ nhl?: Record<string, number> }>("public/data/nba-minutes.json");
const nba = await loadNbaMinutes(date);
console.log(`NBA minutes: ${nba.size} players`, [...nba.entries()].slice(0, 3));
const nhl = await loadNhlToi(date).catch((e: unknown) => { console.log("NHL time on ice failed:", String(e)); return new Map<string, number>(); });
if (nhl.size === 0 && oldMinutes?.nhl && Object.keys(oldMinutes.nhl).length) {
  for (const [k, v] of Object.entries(oldMinutes.nhl)) nhl.set(k, v);
  console.log("NHL time on ice: kept the last saved numbers.");
}
console.log(`NHL time on ice: ${nhl.size} skaters`, [...nhl.entries()].slice(0, 3));
// Season per-game averages for every prop stat, so a row can show what the player averages for that prop.
try {
  const r1 = (n: number): number => Math.round(n * 10) / 10;
  const nbaAvg = await loadNbaSeasonAverages(date, 6);
  const nflAvg = await loadNflSeasonAverages(date, 6);
  const nhlAvg = await loadNhlSeasonAverages(date).catch((e: unknown) => { console.log("NHL season averages failed:", String(e)); return []; });
  console.log(`NHL season averages: ${nhlAvg.length} skaters`);
  const r2 = (n: number): number => Math.round(n * 100) / 100;
  console.log(`Season averages: ${nbaAvg.length} NBA (${nbaAvg.filter((a) => a.steals != null).length} with steals), ${nflAvg.length} NFL (${nflAvg.filter((a) => a.rushAtt != null).length} with carries, ${nflAvg.filter((a) => a.passAtt != null).length} with pass attempts)`);
  if (nbaAvg.length > 50 && nflAvg.length > 50 && !process.argv.includes("--dry-run")) {
    mkdirSync("public/data", { recursive: true });
    writeFileSync("public/data/season-avgs.json", JSON.stringify({
      date,
      nba: Object.fromEntries(nbaAvg.map((a) => [fullNameKey(a.name), { points: r1(a.points), rebounds: r1(a.rebounds), assists: r1(a.assists), threes: r1(a.threes), ...(a.steals != null ? { steals: r1(a.steals) } : {}), ...(a.blocks != null ? { blocks: r1(a.blocks) } : {}) }])),
      nhl: nhlAvg.length === 0 && oldAvgs?.nhl && Object.keys(oldAvgs.nhl).length
        ? (console.log("NHL season averages: kept the last saved numbers."), oldAvgs.nhl)
        : Object.fromEntries(nhlAvg.map((a) => [a.key, { sog: r2(a.sog), points: r2(a.points), goals: r2(a.goals), assists: r2(a.assists) }])),
      nfl: Object.fromEntries(nflAvg.map((a) => [fullNameKey(a.name), { passYds: r1(a.passYds), rushYds: r1(a.rushYds), recYds: r1(a.recYds), receptions: r1(a.receptions), ...Object.fromEntries((["rushAtt", "passAtt", "passCmp", "ints"] as const).filter((k) => a[k] != null).map((k) => [k, r1(a[k]!)])) }])),
    }) + "\n");
  }
} catch (e) { console.log("Season averages failed:", String(e)); }
if (nba.size < 50) throw new Error("Too few NBA players; keeping the old file");
if (process.argv.includes("--dry-run")) process.exit(0);
mkdirSync("public/data", { recursive: true });
writeFileSync("public/data/nba-minutes.json", JSON.stringify({ date, minutes: Object.fromEntries(nba), nhl: Object.fromEntries(nhl) }) + "\n");
