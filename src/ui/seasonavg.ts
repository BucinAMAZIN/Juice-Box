import { lookupByName } from "../data/names";
import { statOf as nbaStat } from "../engine/nba";
import { statOf as nflStat } from "../engine/nfl";
import type { HandedPick, NbaMarket, NflMarket } from "../engine/types";

type NbaLine = { points: number; rebounds: number; assists: number; threes: number };
type NflLine = { passYds: number; rushYds: number; recYds: number; receptions: number };
type NhlLine = { sog: number; points: number; goals: number; assists: number };
let nba = new Map<string, NbaLine>();
let nfl = new Map<string, NflLine>();
let nhl = new Map<string, NhlLine>();

export function setSeasonAvgs(j: { nba?: Record<string, NbaLine>; nfl?: Record<string, NflLine>; nhl?: Record<string, NhlLine> }): void {
  nba = new Map(Object.entries(j.nba ?? {}));
  nfl = new Map(Object.entries(j.nfl ?? {}));
  nhl = new Map(Object.entries(j.nhl ?? {}));
}

/** What this player averages per game this season for this prop's stat, or null when we have no number. */
export function seasonAvgOf(p: HandedPick): number | null {
  if (p.sport === "nba") { const l = lookupByName(nba, p.player); return l ? Math.round(nbaStat(l, p.market as NbaMarket) * 10) / 10 : null; }
  // No season touchdown averages are kept yet, so touchdown props show no per-game number.
  if (p.sport === "nfl" && (p.market === "tds" || p.market === "passTds")) return null;
  if (p.sport === "nfl") { const l = lookupByName(nfl, p.player); return l ? Math.round(nflStat(l, p.market as NflMarket) * 10) / 10 : null; }
  if (p.sport === "nhl") { const l = lookupByName(nhl, p.player); const v = l ? (l as Record<string, number>)[p.market] : undefined; return v == null ? null : Math.round(v * 100) / 100; }
  return null;
}
