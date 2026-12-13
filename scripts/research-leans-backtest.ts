// Walk-forward test of the Lines leans: each game is called using only the games before it, then graded. Read-only research.
import { readFileSync } from "node:fs";
import { fromRow, type LineGame } from "../src/engine/lines";
import { leanFor } from "../src/engine/leans";
import { freeze, gradeLean } from "../src/engine/leanlog";

const EVAL = Number(process.argv[2] ?? 700);
for (const id of ["nfl", "nba", "nhl", "ncaaf", "ncaab", "mlb"]) {
  const all: LineGame[] = JSON.parse(readFileSync(`public/data/lines/${id}/history.json`, "utf8")).rows.map(fromRow).sort((a: LineGame, b: LineGame) => a.start.localeCompare(b.start));
  const ml = all.some((g) => g.ml != null);
  const from = Math.max(300, all.length - EVAL);
  type T = { w: number; l: number; p: number };
  const tally = new Map<string, T>();
  const add = (k: string, r: string | null) => { if (!r) return; const t = tally.get(k) ?? { w: 0, l: 0, p: 0 }; if (r === "win") t.w++; else if (r === "loss") t.l++; else t.p++; tally.set(k, t); };
  for (let i = from; i < all.length; i++) {
    const g = all[i]!;
    const lean = leanFor(g, all.slice(0, i), id, ml);
    const l = freeze(g, id, lean);
    for (const kind of ["total", "spread", "puck"] as const) {
      const c = l.lean[kind];
      if (!c) continue;
      const r = gradeLean(l, kind, g);
      add(`${kind}:${c.grade}`, r);
      add(`${kind}:ALL`, r);
    }
  }
  console.log(`\n${id.toUpperCase()} (${all.length} games, tested on the last ${all.length - from}${ml ? ", moneyline league" : ""})`);
  for (const [k, t] of [...tally.entries()].sort()) {
    const n = t.w + t.l;
    const pct = n ? (100 * t.w) / n : 0;
    const roi = n ? ((t.w * (100 / 110) - t.l) / n) * 100 : 0;
    console.log(`  ${k.padEnd(18)} ${t.w}-${t.l}${t.p ? `-${t.p}` : ""}  ${pct.toFixed(1)}%${k.startsWith("spread") && ml ? "" : `  ROI at -110 ${roi >= 0 ? "+" : ""}${roi.toFixed(1)}%`}`);
  }
}
