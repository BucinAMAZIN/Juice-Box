import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { loadHrLines } from "../src/data/hrlines";
import type { HrGame } from "../src/engine/hrlines";

/**
 * Saves Hard Rock's spread and total ladders (main and alternate lines, with bet-link ids) for upcoming NFL games, so a Buy 3 call
 * can open a bet at its bought line. Games already started keep their last saved ladder; games long gone are dropped.
 */
const dry = process.argv.includes("--dry-run");
const FILE = "public/data/lines/nfl/hr.json";
const keep = (existsSync(FILE) ? (JSON.parse(readFileSync(FILE, "utf8")) as { games: HrGame[] }).games : []).filter((g) => Date.parse(g.start) > Date.now() - 2 * 86_400_000);
const byId = new Map(keep.map((g) => [g.gameId, g]));
const fresh = await loadHrLines("nfl");
for (const g of fresh) if (Date.parse(g.start) > Date.now()) byId.set(g.gameId, g);
console.log(`Hard Rock lines: ${fresh.length} NFL games read, ${byId.size} saved.`);
if (!dry) writeFileSync(FILE, JSON.stringify({ updatedAt: new Date().toISOString(), games: [...byId.values()].sort((a, b) => a.start.localeCompare(b.start)) }) + "\n");
