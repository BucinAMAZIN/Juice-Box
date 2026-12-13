// Read-only: does playing on the second night of a back-to-back change how a team covers or how totals land?
import { readFileSync } from "node:fs";
import { coverResult, fromRow, totalResult, type LineGame } from "../src/engine/lines";
const day = (s: string) => Math.floor(Date.parse(s) / 864e5 - 0.2); // ET evening games stay on their own day
for (const id of ["nba", "nhl", "ncaab"]) {
  const all: LineGame[] = JSON.parse(readFileSync(`public/data/lines/${id}/history.json`, "utf8")).rows.map(fromRow).sort((a: LineGame, b: LineGame) => a.start.localeCompare(b.start));
  const last = new Map<string, number>();
  const rows: Array<{ g: LineGame; favB2B: boolean; dogB2B: boolean; favRest: number; dogRest: number }> = [];
  for (const g of all) {
    const d = day(g.start);
    const fr = last.has(g.fav) ? d - last.get(g.fav)! : 9, dr = last.has(g.dog) ? d - last.get(g.dog)! : 9;
    rows.push({ g, favB2B: fr === 1, dogB2B: dr === 1, favRest: fr, dogRest: dr });
    last.set(g.fav, d); last.set(g.dog, d);
  }
  const pct = (w: number, n: number) => (n ? `${w}-${n - w} ${((100 * w) / n).toFixed(1)}%` : "none");
  const sub = (name: string, f: (r: (typeof rows)[number]) => boolean) => {
    const rs = rows.filter(f);
    const cov = rs.filter((r) => coverResult(r.g) === "cover").length, miss = rs.filter((r) => coverResult(r.g) === "miss").length;
    const over = rs.filter((r) => totalResult(r.g) === "over").length, under = rs.filter((r) => totalResult(r.g) === "under").length;
    console.log(`  ${name.padEnd(34)} n=${String(rs.length).padStart(5)} | favorite covers ${pct(cov, cov + miss)} | overs ${pct(over, over + under)}`);
  };
  console.log(id.toUpperCase());
  sub("all games", () => true);
  sub("favorite on a back-to-back", (r) => r.favB2B && !r.dogB2B);
  sub("underdog on a back-to-back", (r) => r.dogB2B && !r.favB2B);
  sub("both on a back-to-back", (r) => r.favB2B && r.dogB2B);
  sub("fav 2+ days more rest than dog", (r) => r.favRest !== 9 && r.dogRest !== 9 && r.favRest - r.dogRest >= 2);
  sub("dog 2+ days more rest than fav", (r) => r.favRest !== 9 && r.dogRest !== 9 && r.dogRest - r.favRest >= 2);
}
