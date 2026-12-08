/**
 * Matching a player's name across Linemate, ESPN and the NHL.
 * First initial plus last name is not enough: Donovan and Davion Mitchell share it. So the full
 * name is tried first, and a shorter form counts only when the first names can be the same person
 * and exactly one player fits. When in doubt there is no match.
 */
import { boxNameKey, normalizeTeam } from "./linemate";

const SUFFIX = new Set(["jr", "sr", "ii", "iii", "iv", "v"]);
const NICKNAMES = [["mike", "michael"], ["nick", "nicholas", "nicolas"], ["jake", "jacob"], ["kenny", "kenneth"], ["danny", "daniel"], ["joey", "joseph"], ["tommy", "thomas"], ["jimmy", "james"], ["steve", "stephen"], ["zack", "zachary"]];

/** Case-, accent- and punctuation-insensitive full name without a Jr. or III, such as "donovan mitchell". */
export function fullNameKey(name: string): string {
  const parts = name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z ]/g, "").split(/\s+/).filter(Boolean);
  while (parts.length > 2 && SUFFIX.has(parts[parts.length - 1]!)) parts.pop();
  return parts.join(" ");
}

function sameFirst(a: string, b: string): boolean {
  const x = fullNameKey(a).split(" ")[0] ?? "";
  const y = fullNameKey(b).split(" ")[0] ?? "";
  // A box score that writes only "S." can be any first name starting with that letter.
  if (x.length === 1 || y.length === 1) return x.charAt(0) === y.charAt(0);
  return x.startsWith(y) || y.startsWith(x) || NICKNAMES.some((g) => g.includes(x) && g.includes(y));
}

/**
 * The one row that is this player. "unsure" means a row shares the initial and last name but may be
 * somebody else, so nothing should be read from it. "none" means no row is even close.
 */
export function matchPlayer<T extends { name: string; team?: string }>(rows: T[], name: string, team?: string): T | "none" | "unsure" {
  const narrow = (list: T[]): T[] => (list.length > 1 && team ? list.filter((r) => normalizeTeam(r.team ?? "") === normalizeTeam(team)) : list);
  const full = fullNameKey(name);
  const exact = rows.filter((r) => fullNameKey(r.name) === full);
  if (exact.length > 0) {
    const one = narrow(exact);
    return one.length === 1 ? one[0]! : "unsure";
  }
  const short = boxNameKey(name);
  const close = rows.filter((r) => boxNameKey(r.name) === short);
  if (close.length === 0) return "none";
  const fits = narrow(close.filter((r) => sameFirst(r.name, name)));
  return fits.length === 1 ? fits[0]! : "unsure";
}

const byShort = new WeakMap<Map<string, unknown>, Map<string, string[]>>();

/** The value saved for this player in a table keyed by name (season averages, minutes). */
export function lookupByName<V>(table: Map<string, V>, name: string): V | undefined {
  const exact = table.get(fullNameKey(name));
  if (exact !== undefined) return exact;
  let index = byShort.get(table);
  if (!index) {
    index = new Map();
    for (const key of table.keys()) index.set(boxNameKey(key), [...(index.get(boxNameKey(key)) ?? []), key]);
    byShort.set(table, index);
  }
  const hit = matchPlayer((index.get(boxNameKey(name)) ?? []).map((key) => ({ name: key })), name);
  return typeof hit === "string" ? undefined : table.get(hit.name);
}
