import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { BUY_LEAGUES, freezeBuy, type LoggedBuy } from "../src/engine/buy3";
import type { LoggedLean } from "../src/engine/leanlog";
import { type LineGame, type LineRow, fromRow, withMoneyline } from "../src/engine/lines";

/**
 * Logs a Buy 3 call for every unfinished NFL game that has a logged lean, once. It is built only from the lean and the
 * line that were frozen before kickoff plus finished games, so a game already under way still gets an honest call.
 */
const dry = process.argv.includes("--dry-run");
const FILE = "public/data/lines/buy3.json";
const read = <T>(p: string, fb: T): T => (existsSync(p) ? (JSON.parse(readFileSync(p, "utf8")) as T) : fb);
const leans = read<{ leans: Record<string, LoggedLean> }>("public/data/lines/leans.json", { leans: {} }).leans;
const buys = read<{ buys: Record<string, LoggedBuy> }>(FILE, { buys: {} }).buys;
let added = 0;
for (const league of BUY_LEAGUES) {
  const hist = read<{ rows: LineRow[] }>(`public/data/lines/${league}/history.json`, { rows: [] }).rows.map(fromRow);
  const tracked = read<{ games: LineGame[] }>(`public/data/lines/${league}/tracked.json`, { games: [] }).games.map(withMoneyline);
  const seen = new Set(hist.map((g) => g.id));
  const all = [...hist, ...tracked.filter((g) => g.status === "post" && !seen.has(g.id))];
  for (const g of tracked.filter((x) => x.status !== "post" && !(x.id in buys) && x.id in leans)) {
    buys[g.id] = freezeBuy(g, league, leans[g.id]!, all);
    added++;
  }
}
console.log(`Buy 3: ${added} new logged, ${Object.keys(buys).length} total.`);
if (!dry) writeFileSync(FILE, JSON.stringify({ updatedAt: new Date().toISOString(), buys }) + "\n");
