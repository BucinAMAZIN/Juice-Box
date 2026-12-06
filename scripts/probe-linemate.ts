import { mkdirSync, writeFileSync } from "node:fs";

/** One-off probe, run from GitHub Actions: reads the code around Linemate's betslip link calls, to see what they send. Read-only, no calls to those endpoints. */
const H = { "user-agent": "Mozilla/5.0", accept: "*/*", origin: "https://linemate.io", referer: "https://linemate.io/" };
const get = async (u: string): Promise<string> => { try { return await (await fetch(u, { headers: H })).text(); } catch (e) { return String(e); } };
const home = await get("https://linemate.io/");
const scripts = [...home.matchAll(/(?:src|href)="([^"]+\.js)"/g)].map((m) => new URL(m[1]!, "https://linemate.io/").href);
const snippets: Record<string, string[]> = {};
for (const s of scripts.slice(0, 25)) {
  const js = await get(s);
  for (const key of ["betslip/v1/operatorLinks", "betslip/v2/details"]) {
    let i = -1;
    while ((i = js.indexOf(key, i + 1)) >= 0 && (snippets[key]?.length ?? 0) < 4) (snippets[key] ??= []).push(js.slice(Math.max(0, i - 600), i + 900));
  }
}
mkdirSync("probe", { recursive: true });
writeFileSync("probe/betslip.json", JSON.stringify(snippets, null, 1) + "\n");
console.log(Object.keys(snippets));
