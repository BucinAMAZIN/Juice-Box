/** Pure helpers for listing a team's finished games from ESPN's team schedule. A field that is missing skips the game. */
export interface BackfillGame { id: string; date: string }
type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);

/** Finished games in one team schedule response. The date is the Eastern calendar day, like the rest of the logs. */
export function backfillGames(json: unknown): BackfillGame[] {
  if (!isObj(json) || !Array.isArray(json.events)) return [];
  const out: BackfillGame[] = [];
  for (const e of json.events) {
    if (!isObj(e) || typeof e.id !== "string" || typeof e.date !== "string") continue;
    const comp = Array.isArray(e.competitions) ? e.competitions[0] : null;
    const type = isObj(comp) && isObj(comp.status) && isObj(comp.status.type) ? comp.status.type : null;
    if (type?.completed !== true) continue;
    const t = Date.parse(e.date);
    if (!Number.isFinite(t)) continue;
    const date = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(t));
    out.push({ id: e.id, date });
  }
  return out;
}

/** Every team's latest `keep` games, all teams together, one entry per game, newest first. */
backfillGames.merge = (byTeam: BackfillGame[][], keep: number): BackfillGame[] => {
  const seen = new Map<string, BackfillGame>();
  for (const games of byTeam) for (const g of [...games].sort((a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id)).slice(-keep)) seen.set(g.id, g);
  return [...seen.values()].sort((a, b) => b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
};
