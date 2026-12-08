/**
 * Daily 3: one three-leg NBA parlay a day, chosen by a fixed rule, saved before the games and never changed.
 * The rule came from looking at about two weeks of graded streaks and is not proven. Keeping it fixed
 * is what lets its record test it.
 */
import { americanToDecimal, decimalToAmerican } from "../core/odds";
import { lookupByName } from "../data/names";
import type { GradedPick, HandedPick } from "./types";

export const PRICE_SHORTEST = -450;
export const PRICE_LONGEST = -250;
/** Players averaging at least the first and under the second are left out. */
export const SKIP_MINUTES: [number, number] = [24, 28];
export const CLOSE_SPREAD = 4.5;
export const LEGS = 3;
/** A leg still ungraded this long after its game counts as void (the player did not play). */
const VOID_AFTER_HOURS = 48;

export interface Daily3Day { date: string; lockedAt: string; legs: HandedPick[] }
export interface Daily3File { days: Daily3Day[] }

export interface Daily3Inputs {
  /** Season minutes per game by player name. */
  minutes: Map<string, number>;
  /** Point spread by game id. */
  spreads: Map<number, number>;
  /** Whether the player is on the game's injury list. */
  listed: (p: HandedPick) => boolean;
  now: Date;
}

/** Three legs from three games, or null when fewer than three games have a qualifying leg. */
export function selectDaily3(picks: HandedPick[], x: Daily3Inputs): HandedPick[] | null {
  const soon = x.now.getTime() + 10 * 60_000;
  const fits = picks.filter((p) => {
    if (p.sport !== "nba" || p.price == null || p.price < PRICE_SHORTEST || p.price > PRICE_LONGEST) return false;
    // A parlay is placed at one book, so every leg must be one Hard Rock lists.
    if (!p.sid || Date.parse(p.gameStart) <= soon || x.listed(p)) return false;
    const m = lookupByName(x.minutes, p.player);
    return m == null || m < SKIP_MINUTES[0] || m >= SKIP_MINUTES[1];
  });
  const liked = (p: HandedPick): number => Number(p.market === "assists") + Number((x.spreads.get(p.gameId) ?? Infinity) < CLOSE_SPREAD);
  fits.sort((a, b) => liked(b) - liked(a) || (b.streak ?? 0) - (a.streak ?? 0) || a.price! - b.price! || a.id.localeCompare(b.id));
  const legs: HandedPick[] = [];
  for (const p of fits) {
    if (legs.some((l) => l.gameId === p.gameId)) continue;
    legs.push(p);
    if (legs.length === LEGS) return legs;
  }
  return null;
}

export const parlayOdds = (legs: HandedPick[]): number => decimalToAmerican(legs.reduce((d, p) => d * americanToDecimal(p.price!), 1));

export type Daily3Result = { state: "pending" | "win" | "loss" | "void"; units: number };

/** One unit on the parlay. A void or pushed leg drops out and the rest still count, as sportsbooks settle it. */
export function settleDaily3(day: Daily3Day, grades: GradedPick[], now: Date): Daily3Result {
  const byId = new Map(grades.map((g) => [g.pickId, g.outcome]));
  if (day.legs.some((p) => byId.get(p.id) === "loss")) return { state: "loss", units: -1 };
  const waiting = day.legs.some((p) => !byId.has(p.id) && now.getTime() - Date.parse(p.gameStart) < VOID_AFTER_HOURS * 3_600_000);
  if (waiting) return { state: "pending", units: 0 };
  const won = day.legs.filter((p) => byId.get(p.id) === "win");
  if (won.length === 0) return { state: "void", units: 0 };
  return { state: "win", units: won.reduce((d, p) => d * americanToDecimal(p.price!), 1) - 1 };
}
