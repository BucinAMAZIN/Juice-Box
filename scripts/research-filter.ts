// Walk-forward test of the "earned" filter and nearby values. Read-only research.
import { readFileSync } from "node:fs";
import { fromRow, type LineGame } from "../src/engine/lines";
import { leanFor } from "../src/engine/leans";
import { freeze, gradeLean } from "../src/engine/leanlog";

const EVAL = Number(process.argv[2] ?? 1500);
type R = { id: string; kind: string; pct: number; n: number; be: number; sweet: boolean; win: boolean };
const rows: R[] = [];
for (const id of ["nfl", "nba", "nhl", "ncaaf", "ncaab"]) {
  const all: LineGame[] = JSON.parse(readFileSync(`public/data/lines/${id}/history.json`, "utf8")).rows.map(fromRow).sort((a: LineGame, b: LineGame) => a.start.localeCompare(b.start));
  const ml = all.some((g) => g.ml != null);
  const from = Math.max(300, all.length - EVAL);
  for (let i = from; i < all.length; i++) {
    const g = all[i]!;
    const l = freeze(g, id, leanFor(g, all.slice(0, i), id, ml));
    for (const kind of ["total", "spread"] as const) {
      const c = l.lean[kind];
      if (!c) continue;
      const r = gradeLean(l, kind, g);
      if (r !== "win" && r !== "loss") continue;
      rows.push({ id, kind, pct: c.pct, n: c.n, be: 110 / 210, sweet: c.grade === "sweet spot", win: r === "win" });
    }
  }
  console.log(id, all.length, "games, tested", all.length - from, ml ? "(ML)" : "");
}

const fmt = (xs: R[]) => { const w = xs.filter((x) => x.win).length, n = xs.length; return n ? `${w}-${n - w} ${((100 * w) / n).toFixed(1)}% ROI ${(((w * 100) / 110 - (n - w)) / n * 100).toFixed(1)}%` : "none"; };
for (const kind of ["total", "spread"]) {
  console.log(`\n== ${kind} (-110 leagues only) ==`);
  const base = rows.filter((r) => r.kind === kind && Math.abs(r.be - 110 / 210) < 1e-6);
  console.log("all calls      ", fmt(base));
  for (const edge of [0.02, 0.035, 0.05, 0.07]) for (const mn of [30, 60, 100, 150]) console.log(`edge>=${edge} n>=${mn}`.padEnd(22), fmt(base.filter((r) => r.sweet || (r.n >= mn && r.pct - r.be >= edge))));
  console.log("sweet only     ", fmt(base.filter((r) => r.sweet)));
  console.log("by league, filter 3.5/60:");
  for (const id of ["nfl", "nba", "ncaaf", "ncaab", "nhl"]) console.log("  ", id.padEnd(6), "all", fmt(base.filter((r) => r.id === id)).padEnd(28), "| earned", fmt(base.filter((r) => r.id === id && (r.sweet || (r.n >= 60 && r.pct - r.be >= 0.035)))));
}
