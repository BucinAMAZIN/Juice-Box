/**
 * The matchup line under a pick: his season and recent averages, tonight's line, and what the opponent
 * allows per game in that stat. Display only.
 */
import { opponentAllowed, type AllowedFile } from "../engine/allowed";
import type { HandedPick } from "../engine/types";
import { h } from "./dom";
import { seasonAvgOf, setSeasonAvgs } from "./seasonavg";

let allowed: AllowedFile | null = null;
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
    const [avgs, allow] = await Promise.all([get<Parameters<typeof setSeasonAvgs>[0]>("season-avgs.json"), get<AllowedFile>("allowed.json")]);
    if (avgs) setSeasonAvgs(avgs);
    if (allow) setAllowed(allow);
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
