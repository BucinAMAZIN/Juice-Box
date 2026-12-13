// Does the NFL total edge hold by season and by total level? Read-only research.
import { readFileSync } from "node:fs";
import { fromRow, type LineGame } from "../src/engine/lines";
import { leanFor } from "../src/engine/leans";
import { freeze, gradeLean } from "../src/engine/leanlog";
const id = process.argv[2] ?? "nfl";
const all: LineGame[] = JSON.parse(readFileSync(`public/data/lines/${id}/history.json`, "utf8")).rows.map(fromRow).sort((a: LineGame, b: LineGame) => a.start.localeCompare(b.start));
type R = { date: string; total: number; side: string; pct: number; n: number; win: boolean; sweet: boolean };
const rows: R[] = [];
for (let i = 300; i < all.length; i++) {
  const g = all[i]!;
  const l = freeze(g, id, leanFor(g, all.slice(0, i), id, false));
  const c = l.lean.total; if (!c) continue;
  const r = gradeLean(l, "total", g); if (r !== "win" && r !== "loss") continue;
  rows.push({ date: g.date, total: g.total, side: c.side, pct: c.pct, n: c.n, win: r === "win", sweet: c.grade === "sweet spot" });
}
const earned = (r: R) => r.sweet || (r.n >= 60 && r.pct - 110 / 210 >= 0.035);
const f = (xs: R[]) => { const w = xs.filter((x) => x.win).length; return xs.length ? `${w}-${xs.length - w} ${((100 * w) / xs.length).toFixed(1)}%` : "none"; };
const e = rows.filter(earned);
console.log(id, "all", f(rows), "earned", f(e));
const season = (d: string) => (Number(d.slice(5, 7)) >= 8 ? d.slice(0, 4) : String(Number(d.slice(0, 4)) - 1));
for (const s of [...new Set(rows.map((r) => season(r.date)))].sort()) console.log(" season", s, "all", f(rows.filter((r) => season(r.date) === s)).padEnd(14), "earned", f(e.filter((r) => season(r.date) === s)));
for (const side of ["over", "under"]) console.log(" side", side, f(e.filter((r) => r.side === side)));
for (const [a, b] of ([[0, 40], [40, 44], [44, 48], [48, 52], [52, 99]] as Array<[number, number]>)) console.log(` total ${a}-${b}`, f(e.filter((r) => r.total >= a && r.total < b)));
for (const [a, b] of ([[0.55, 0.6], [0.6, 0.65], [0.65, 1]] as Array<[number, number]>)) console.log(` pct ${a}-${b}`, f(e.filter((r) => r.pct >= a && r.pct < b)));
