import { mkdirSync, writeFileSync } from "node:fs";

/** One-off probe, run from GitHub Actions: finds where Linemate's feed lists Hard Rock team-market lines (spread and total ladders with selection ids). */
const H = { "user-agent": "Mozilla/5.0", accept: "*/*", origin: "https://linemate.io", referer: "https://linemate.io/" };
const out: Record<string, unknown> = {};
const get = async (u: string): Promise<{ status: number; text: string }> => {
  try { const r = await fetch(u, { headers: H }); return { status: r.status, text: await r.text() }; } catch (e) { return { status: 0, text: String(e) }; }
};

const home = await get("https://linemate.io/");
const scripts = [...home.text.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => new URL(m[1]!, "https://linemate.io/").href);
out.homeStatus = home.status;
out.scripts = scripts.length;
const paths = new Set<string>(), markets = new Set<string>();
for (const s of scripts.slice(0, 25)) {
  const js = (await get(s)).text;
  for (const m of js.matchAll(/["'`](\/?(?:api\/)?[a-z]+\/v\d\/[A-Za-z0-9_\-\/{}$.?=&]+)["'`]/g)) paths.add(m[1]!);
  for (const m of js.matchAll(/\b([A-Z]{2,}(?:_[A-Z0-9]+){1,4})\b/g)) if (/TOTAL|SPREAD|MONEY|ALT|LINE|GAME/.test(m[1]!)) markets.add(m[1]!);
}
out.paths = [...paths].slice(0, 200);
out.markets = [...markets].slice(0, 100);

const B = "https://api.linemate.io/api/nfl/v1/trends/straights";
const variants = ["", "&lineTypes=MAIN", "&lineTypes=ALTERNATE&lineTypes=MAIN", "&lineTypes=ALTERNATE"];
const seen: Record<string, unknown> = {};
for (const market of ["GAME_TOTAL", "SPREAD", "TOTAL", "ALTERNATE_TOTAL"]) {
  for (const v of variants) {
    const rows: Array<Record<string, any>> = [];
    for (let p = 0; p < 20; p++) {
      const r = await get(`${B}?limit=50&offset=${p * 50}&markets=${market}${v}`);
      let j: unknown = null; try { j = JSON.parse(r.text); } catch { /* not json */ }
      if (!Array.isArray(j)) { seen[`${market}${v}`] = { status: r.status, note: r.text.slice(0, 120) }; break; }
      rows.push(...j);
      if (j.length < 50) break;
    }
    if (rows.length) {
      const carMin = rows.filter((x) => x.gameId === "20261206-CAR-MIN");
      seen[`${market}${v}`] = { rows: rows.length, games: new Set(rows.map((x) => x.gameId)).size, carMin: carMin.length, carMinOutcomes: carMin.map((x) => `${x.team?.code}:${x.outcome}:${x.line}:${Object.keys(x.market?.books ?? {}).join("+")}`) };
    }
  }
}
out.feed = seen;
mkdirSync("probe", { recursive: true });
writeFileSync("probe/linemate.json", JSON.stringify(out, null, 1) + "\n");
console.log(JSON.stringify(out).slice(0, 3000));
