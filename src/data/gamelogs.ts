/**
 * One finished game's player lines for the charts on a pick's details (hockey and football). Pure parsers over ESPN's
 * game summary; a field that is missing or oddly shaped gives 0 or a skipped row, never a crash.
 */
import { toiToMinutes } from "./nhl";
import { parseNflBox } from "./espn";
import type { SportRow } from "../engine/gamelog";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** Skaters in an ESPN hockey summary: shots, goals, assists, points and time on ice. Goalies are left out. */
export function parseNhlLog(json: unknown): { final: boolean; rows: SportRow[] } | null {
  if (!isObj(json) || !isObj(json.boxscore)) return null;
  const header = isObj(json.header) ? arr(json.header.competitions)[0] : null;
  const type = isObj(header) && isObj(header.status) && isObj(header.status.type) ? header.status.type : null;
  const rows: SportRow[] = [];
  for (const t of arr(json.boxscore.players).filter(isObj)) {
    const team = isObj(t.team) && typeof t.team.abbreviation === "string" ? t.team.abbreviation : undefined;
    for (const g of arr(t.statistics).filter(isObj)) {
      if (g.name !== "forwards" && g.name !== "defenses") continue;
      const keys = arr(g.keys).map(String);
      const labels = arr(g.labels).map(String);
      const at = (k: string) => keys.indexOf(k);
      const toiAt = keys.findIndex((k) => /^timeOnIce$/i.test(k)) >= 0 ? keys.findIndex((k) => /^timeOnIce$/i.test(k)) : labels.indexOf("TOI");
      for (const a of arr(g.athletes).filter(isObj)) {
        if (!isObj(a.athlete) || !Array.isArray(a.stats)) continue;
        const stats = a.stats as unknown[];
        const n = (k: string): number => { const v = Number(stats[at(k)]); return Number.isFinite(v) ? v : 0; };
        const goals = n("goals"), assists = n("assists");
        const name = String(a.athlete.displayName ?? "");
        if (!name) continue;
        rows.push({ name, ...(team ? { team } : {}), minutes: toiAt >= 0 ? toiToMinutes(stats[toiAt]) : 0, sog: n("shotsTotal"), goals, assists, points: goals + assists });
      }
    }
  }
  return rows.length ? { final: type?.completed === true, rows } : null;
}

/** Football: yards and catches for everyone with a passing, rushing or receiving line. */
export function parseNflLog(json: unknown): { final: boolean; rows: SportRow[] } | null {
  const box = parseNflBox(json, 0);
  if (!box) return null;
  return { final: box.final, rows: box.players.map((p) => ({ name: p.name, ...(p.team ? { team: p.team } : {}), passYds: p.passYds, rushYds: p.rushYds, recYds: p.recYds, receptions: p.receptions, passTds: p.passTds, rushTds: p.rushTds, recTds: p.recTds })) };
}
