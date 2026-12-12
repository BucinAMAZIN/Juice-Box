/**
 * Build "picks like this hit X%" from every graded pick: streak picks (overs) and the unders lists.
 * Past days use the season average saved with the pick when there is one (from Dec 12 on); before that,
 * today's season average stands in, which flatters the numbers a little. Opponent ranks use only games
 * played before the pick's day. Display and tracking only.
 */
import { existsSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { opponentAllowed, summarize, ALLOWED_STATS, type AllowedFile, type GameTotals } from "../src/engine/allowed";
import { buildCells, type HitRateFile, type HitRow } from "../src/engine/hitrate";
import { seasonAvgOfPick, type SnapshotContext, type SnapshotDay, type SnapshotPick } from "../src/engine/snapshot";
import { lookupByName } from "../src/data/names";
import type { DayGrades } from "../src/engine/types";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const now = new Date();
const today = easternDate(now.toISOString());
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);
const dated = (dir: string): string[] => (existsSync(`${DATA}/${dir}`) ? readdirSync(`${DATA}/${dir}`).filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f)).map((f) => f.slice(0, 10)) : []);

const minutes = read<{ minutes?: Record<string, number>; nhl?: Record<string, number> }>(`${DATA}/nba-minutes.json`, {});
const ctx: SnapshotContext = {
  seasonAvgs: read(`${DATA}/season-avgs.json`, {}),
  minutes: { nba: new Map(Object.entries(minutes.minutes ?? {})), nhl: new Map(Object.entries(minutes.nhl ?? {})) },
  allowed: read<AllowedFile | null>(`${DATA}/allowed.json`, null),
  games: {},
};
const games: Record<"nba" | "nhl", GameTotals[]> = {
  nba: Object.values(read<{ games: Record<string, GameTotals> }>(`${DATA}/allowed/nba-games.json`, { games: {} }).games),
  nhl: Object.values(read<{ games: Record<string, GameTotals> }>(`${DATA}/allowed/nhl-games.json`, { games: {} }).games),
};
/** What each team allowed in games before this day. */
const allowedBefore = new Map<string, AllowedFile>();
const tableOn = (date: string): AllowedFile => {
  let t = allowedBefore.get(date);
  if (!t) {
    t = { updatedAt: date, nba: summarize(games.nba.filter((g) => g.date < date), ALLOWED_STATS.nba), nhl: summarize(games.nhl.filter((g) => g.date < date), ALLOWED_STATS.nhl) };
    allowedBefore.set(date, t);
  }
  return t;
};

const rows = new Map<string, HitRow>();
let savedOnDay = 0;
const days = [...new Set([...dated("streak-grades"), ...dated("under-grades")])].filter((d) => d < today).sort();
for (const date of days) {
  const snaps = read<SnapshotDay | null>(`${DATA}/snapshots/${date}.json`, null)?.picks ?? {};
  const picks = new Map<string, SnapshotPick>();
  for (const dir of ["streaks", "unders"]) for (const p of read<{ picks: SnapshotPick[] }>(`${DATA}/${dir}/${date}.json`, { picks: [] }).picks ?? []) picks.set(p.id, p);
  const grades = [...(read<DayGrades>(`${DATA}/streak-grades/${date}.json`, { grades: [] } as never).grades ?? []), ...(read<DayGrades>(`${DATA}/under-grades/${date}.json`, { grades: [] } as never).grades ?? [])];
  for (const g of grades) {
    if (g.outcome !== "win" && g.outcome !== "loss") continue;
    const p = picks.get(g.pickId);
    if (!p) continue;
    const side = p.side ?? "over";
    const s = snaps[g.pickId];
    const opp = s?.oppAllowed ?? (p.sport === "nba" || p.sport === "nhl" ? opponentAllowed(tableOn(date)[p.sport], p.sport, p.market, p.opponent) : null);
    const row: HitRow = {
      sport: p.sport,
      market: p.market,
      line: p.line,
      seasonAvg: s?.seasonAvg ?? seasonAvgOfPick({ ...p, seasonAvg: undefined }, ctx),
      minutes: s?.minutes ?? (p.sport === "nba" ? lookupByName(ctx.minutes.nba, p.player) : undefined),
      oppRank: opp?.rank,
      oppOf: opp?.of,
      wentOver: side === "over" ? g.outcome === "win" : g.outcome === "loss",
    };
    if (s?.seasonAvg != null) savedOnDay++;
    // One row per player, stat, line and day, whichever list it came from.
    rows.set(`${date}|${p.sport}|${p.player}|${p.market}|${p.line}`, row);
  }
}
const list = [...rows.values()];
const out: HitRateFile = { updatedAt: now.toISOString(), from: days[0] ?? today, to: days.at(-1) ?? today, rows: list.length, savedOnDay, cells: buildCells(list) };
console.log(`Hit rates: ${list.length} graded picks from ${out.from} to ${out.to} (${savedOnDay} with the season average saved on the day), ${Object.keys(out.cells).length} categories`);
const big = Object.entries(out.cells).filter(([k, c]) => k.split("|").length === 2 && c.n >= 30).sort((a, b) => b[1].over / b[1].n - a[1].over / a[1].n);
for (const [k, c] of big.slice(0, 8)) console.log(`  ${k}: ${c.over}/${c.n} over (${Math.round((100 * c.over) / c.n)}%)`);
if (dry) console.log("Dry run: nothing written.");
else writeFileSync(`${DATA}/hitrates.json`, JSON.stringify(out) + "\n");
