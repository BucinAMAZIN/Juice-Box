/**
 * The matchup line under a pick: his season and recent averages, tonight's line, and what the opponent
 * allows per game in that stat. Display only.
 */
import { ALLOWED_STATS, opponentAllowed, type AllowedFile } from "../engine/allowed";
import { breakEven, hitRateFor, type HitRateFile } from "../engine/hitrate";
import { lookupByName } from "../data/names";
import type { HandedPick } from "../engine/types";
import { h } from "./dom";
import { setRecent, setWeather } from "./recent";
import { seasonAvgOf, setSeasonAvgs } from "./seasonavg";

let allowed: AllowedFile | null = null;
let hitRates: HitRateFile | null = null;
let nbaMinutes = new Map<string, number>();

export function setHitRates(j: HitRateFile | null, minutes?: Record<string, number>): void {
  hitRates = j;
  if (minutes) nbaMinutes = new Map(Object.entries(minutes));
}
let loading: Promise<void> | null = null;

export function setAllowed(j: AllowedFile | null): void {
  allowed = j;
}

/** Fetch the season averages and the allowed table once per page load. A failed fetch only hides the numbers. */
export function loadMatchupData(): Promise<void> {
  loading ??= (async () => {
    if (typeof fetch !== "function") return;
    const base = import.meta.env.BASE_URL;
    const get = async <T>(path: string): Promise<T | null> => {
      try { const r = await fetch(`${base}data/${path}`); return r.ok ? ((await r.json()) as T) : null; } catch { return null; }
    };
    const [avgs, allow, rates, mins, recent, weather] = await Promise.all([get<Parameters<typeof setSeasonAvgs>[0]>("season-avgs.json"), get<AllowedFile>("allowed.json"), get<HitRateFile>("hitrates.json"), get<{ minutes?: Record<string, number> }>("nba-minutes.json"), get<Parameters<typeof setRecent>[0]>("recent-games.json"), get<Parameters<typeof setWeather>[0]>("weather.json")]);
    setRecent(recent);
    void Promise.all([get<Parameters<typeof setRecent>[0]>("nhl-recent-games.json"), get<Parameters<typeof setRecent>[0]>("nfl-recent-games.json")]).then(([nhl, nfl]) => { setRecent(nhl, "nhl"); setRecent(nfl, "nfl"); });
    setWeather(weather);
    if (avgs) setSeasonAvgs(avgs);
    if (allow) setAllowed(allow);
    if (rates) setHitRates(rates, mins?.minutes);
  })();
  return loading;
}

/** Plain words for each market's allowed number. */
const ALLOW_WORD: Record<string, string> = {
  sog: "shots", points: "points", assists: "assists", goals: "goals", rebounds: "rebounds", threes: "threes",
  pr: "points + rebounds", pa: "points + assists", ra: "rebounds + assists", pra: "points + rebounds + assists",
  passYds: "passing yards", rushYds: "rushing yards", recYds: "receiving yards", receptions: "catches", rushRecYds: "rushing + receiving yards",
};

const ordinal = (n: number): string => {
  const v = n % 100;
  return `${n}${v >= 11 && v <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
};

type MatchupPick = Pick<HandedPick, "sport" | "market" | "player" | "opponent" | "line"> & { side?: string; avg?: number; recentAvg?: number; seasonAvg?: number };

/** "Season 2.7 · recent 3.4 · line 2+ · WAS allow 31.2 shots a game (4th most of 32)", or null when nothing is known. */
export function matchupText(p: MatchupPick): string | null {
  const season = p.seasonAvg ?? seasonAvgOf(p as HandedPick);
  const recent = p.recentAvg ?? p.avg;
  const line = p.side === "under" ? `line under ${p.line}` : `line ${p.line + 0.5}+`;
  const opp = opponentAllowed(allowed?.[p.sport as "nba" | "nhl" | "nfl"], p.sport, p.market, p.opponent);
  const bits = [
    season != null ? `season avg ${season}` : "",
    recent != null ? `recent avg ${Math.round(recent * 10) / 10}` : "",
    line,
    opp ? `${p.opponent} allow ${opp.value} ${ALLOW_WORD[p.market] ?? p.market} a game (${ordinal(opp.rank)} most of ${opp.of})` : "",
  ].filter(Boolean);
  return season == null && recent == null && !opp ? null : bits.join(" · ");
}

export function matchupLine(p: MatchupPick): HTMLElement | null {
  const text = matchupText(p);
  return text ? h("div", { class: "signals matchup", title: "His averages, tonight's line, and what the opponent allows per game in this stat this season" }, text) : null;
}

type RatePick = MatchupPick & { price?: number };

/** "Picks like this hit 88% (45 of 51) · this price needs 78% · NBA rebounds overs · avg 50%+ over the line", or null. */
export function hitRateText(p: RatePick): string | null {
  const side = p.side === "under" ? "under" : "over";
  const season = p.seasonAvg ?? seasonAvgOf(p as HandedPick) ?? undefined;
  const opp = opponentAllowed(allowed?.[p.sport as "nba" | "nhl" | "nfl"], p.sport, p.market, p.opponent);
  const minutes = p.sport === "nba" ? lookupByName(nbaMinutes, p.player) : undefined;
  const r = hitRateFor(hitRates?.cells, { sport: p.sport, market: p.market, line: p.line, seasonAvg: season, minutes, oppRank: opp?.rank, oppOf: opp?.of }, side);
  if (!r) return null;
  const need = p.price != null ? ` · this price needs ${Math.round(100 * breakEven(p.price))}%` : "";
  return `Picks like this hit ${Math.round(100 * r.rate)}% (${r.hits} of ${r.n})${need} · ${r.label}`;
}

export function hitRateLine(p: RatePick): HTMLElement | null {
  const text = hitRateText(p);
  if (!text) return null;
  const note = hitRates && hitRates.savedOnDay < hitRates.rows ? " Days before Dec 12 use today's season averages, which flatters these a little." : "";
  return h("div", { class: "signals hitrate", title: `How often graded picks in the same category actually hit, ${hitRates?.from} to ${hitRates?.to}.${note}` }, text);
}

/** What the opponent allows in every stat the sport tracks, with its rank, for the table on a pick's details. */
export function allowedRows(p: Pick<HandedPick, "sport" | "opponent">): Array<{ market: string; label: string; value: number; rank: number; of: number }> {
  const stats = ALLOWED_STATS[p.sport as "nba" | "nhl" | "nfl"] ?? [];
  const out: Array<{ market: string; label: string; value: number; rank: number; of: number }> = [];
  for (const m of stats) {
    const o = opponentAllowed(allowed?.[p.sport as "nba" | "nhl" | "nfl"], p.sport, m, p.opponent);
    if (o) out.push({ market: m, label: ALLOW_WORD[m] ?? m, value: o.value, rank: o.rank, of: o.of });
  }
  return out;
}
export { ordinal };
