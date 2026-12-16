import { readFileSync, readdirSync, existsSync } from "node:fs";
import { fit, gradedRows, ourChance, linemateChance, letter } from "../src/ui/grading";
import { gapOf } from "../src/engine/gap";
const dir = "public/data";
const history = readdirSync(`${dir}/streaks`).filter((f) => /^\d{4}-/.test(f)).map((f) => {
  const date = f.slice(0, 10);
  const g = `${dir}/streak-grades/${f}`;
  return { date, day: JSON.parse(readFileSync(`${dir}/streaks/${f}`, "utf8")), grades: existsSync(g) ? JSON.parse(readFileSync(g, "utf8")) : null };
});
const models = fit(gradedRows(history as never));
const today = history.find((h) => h.date === "2026-12-16")!.day.picks as any[];
const want: Array<[string, string, number, string]> = [
  ["Doncic", "points", 25, ""], ["Williamson", "points", 16, ""], ["Barnes", "points", 22, ""], ["Sengun", "points", 18, ""], ["Hartenstein", "rebounds", 11, ""], ["Bridges", "points", 11, "NYK"],
  ["Doncic", "assists", 6, ""], ["Sengun", "points", 15, ""], ["Barnes", "assists", 4, ""], ["Hyland", "points", 10, ""],
  ["Davis", "rebounds", 10, "WAS"], ["Acuff", "points", 20, ""], ["Stewart", "rebounds", 4, ""], ["Wembanyama", "points", 30, ""],
  ["Garland", "assists", 6, ""], ["Hartenstein", "rebounds", 10, ""], ["Bridges", "points", 10, "NYK"],
];
for (const [n, m, t, team] of want) {
  const p = today.find((x) => x.player.includes(n) && x.market === m && Math.abs(x.line - (t - 0.5)) < 0.01 && (!team || x.team === team));
  if (!p) { console.log(`${n} ${t}+ ${m}: NOT ON OUR LIST`); continue; }
  const o = ourChance(p, models), l = linemateChance(p);
  const be = p.price < 0 ? -p.price / (-p.price + 100) : 100 / (p.price + 100);
  const avg = p.seasonAvg;
  console.log([p.player, `${t}+ ${m}`, p.price, `streak ${p.streak}`, `avg ${avg}`, `ours ${o == null ? "-" : (o * 100).toFixed(0)}%`, `need ${(be * 100).toFixed(0)}%`, `edge ${o == null ? "-" : ((o - be) * 100).toFixed(1)}`, `lm ${(l * 100).toFixed(0)}%`, `gap ${avg != null ? Math.round(gapOf(p.line, avg) * 100) : "-"}%`, `inj ${p.note ?? ""}`].join(" | "));
}
