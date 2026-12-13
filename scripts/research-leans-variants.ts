// Read-only: base rates and a few simple variants of the lean rule, tested walk-forward on each league's last games.
import { readFileSync } from "node:fs";
import { coverResult, fromRow, totalResult, type LineGame } from "../src/engine/lines";
import { neighbors } from "../src/engine/leans";

const EVAL = 600;
const pct = (w: number, n: number) => (n ? `${w}-${n - w} ${((100 * w) / n).toFixed(1)}%` : "none");
for (const id of ["nfl", "nba", "nhl", "ncaaf", "ncaab"]) {
  const all: LineGame[] = JSON.parse(readFileSync(`public/data/lines/${id}/history.json`, "utf8")).rows.map(fromRow).sort((a: LineGame, b: LineGame) => a.start.localeCompare(b.start));
  const from = Math.max(300, all.length - EVAL);
  const test = all.slice(from);
  const over = test.filter((g) => totalResult(g) === "over").length, under = test.filter((g) => totalResult(g) === "under").length;
  const cov = test.filter((g) => coverResult(g) === "cover").length, miss = test.filter((g) => coverResult(g) === "miss").length;
  console.log(`\n${id.toUpperCase()} last ${test.length}: overs ${pct(over, over + under)} | favorites cover ${pct(cov, cov + miss)}`);
  // Variants for totals: nearest-neighbour share, with a cutoff on how far from 50% it must be, and optional recent-only history.
  const variants: Array<[string, number, number | null]> = [["current rule (any edge)", 0, null], ["only if 53%+", 0.03, null], ["only if 56%+", 0.06, null], ["recent 2 seasons only, 53%+", 0.03, 2]];
  for (const [name, margin, recentYears] of variants) {
    let w = 0, n = 0;
    for (let i = from; i < all.length; i++) {
      const g = all[i]!;
      let hist = all.slice(0, i);
      if (recentYears) { const cut = new Date(Date.parse(g.start) - recentYears * 365 * 864e5).toISOString(); hist = hist.filter((x) => x.start >= cut); }
      const near = neighbors(g, hist);
      if (near.length < 30) continue;
      const o = near.filter((x) => totalResult(x) === "over").length, u = near.filter((x) => totalResult(x) === "under").length;
      if (o + u < 30) continue;
      const p = o / (o + u);
      if (Math.abs(p - 0.5) < margin) continue;
      const side = p >= 0.5 ? "over" : "under";
      const r = totalResult(g);
      if (!r || r === "push") continue;
      n++; if (r === side) w++;
    }
    console.log(`  totals, ${name.padEnd(30)} ${pct(w, n)} (needs 52.4%)`);
  }
}
