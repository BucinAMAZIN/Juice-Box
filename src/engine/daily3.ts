/**
 * Daily 3: one three-leg parlay a day per sport (NBA, NFL, NHL, MLB) plus a Multi one that draws from every sport,
 * chosen by a fixed rule. It is refreshed through the day: a leg
 * stays unless it stops qualifying (injury list, price, no longer at Hard Rock). Once any leg's game
 * starts it never changes, and that last version is the one the record counts.
 * The rule came from looking at about two weeks of graded streaks and is not proven.
 * Version 3 came from about three weeks of graded streaks (Nov 21 to Dec 10): NHL 2+ shots on goal hit 69%
 * when priced at 77%, while 1+ shot hit its price; assists and rebounds from 34+ minute NBA players hit 90%+.
 * Version 4 (Dec 12, the user's call): legs may be priced down to -550, and the whole ticket must still pay +100 or more.
 */
import { isLast10Only } from "./streaks";
import { americanToDecimal, decimalToAmerican } from "../core/odds";
import { lookupByName } from "../data/names";
import type { GradedPick, HandedPick } from "./types";

export const PRICE_SHORTEST = -550;
export const PRICE_LONGEST = -250;
/**
 * Rule version saved with each day. 1: skipped 24-28 minute players. 2: needs 28+ average minutes and prefers 34+.
 * 3: also no NHL shots-on-goal leg above 1+ shot, and NBA assists and rebounds from 34+ minute players go first.
 * 4: legs priced down to -550 (was -450), and the three legs together must pay at least +100.
 */
export const RULE = 4;
/**
 * NHL goes back to the original rules (Dec 12, the user's call): legs priced -250 to -450, 2+ shots on goal allowed,
 * no minimum on what the ticket pays. Saved NHL days carry this number; the other tabs carry RULE.
 */
export const NHL_ORIGINAL_RULE = 2;
export const NHL_PRICE_SHORTEST = -450;
export const ruleFor = (sport: Daily3Sport): number => (sport === "nhl" ? NHL_ORIGINAL_RULE : RULE);
/** Shortest price the whole ticket may pay, as a decimal: 2.0 is +100. */
export const MIN_TICKET_DECIMAL = 2;
export const MIN_MINUTES = 28;
export const PREFER_MINUTES = 34;
export const CLOSE_SPREAD = 4.5;
/** Highest NHL shots-on-goal line the test Daily 3 allows: 0.5 is "1+ shot". The live Daily 3 allows 2+ shots again. */
export const NHL_SOG_MAX_LINE = 0.5;
/** NBA markets that go first when the player averages PREFER_MINUTES or more. */
export const FAVORED_MARKETS: ReadonlySet<string> = new Set(["assists", "rebounds"]);
export const LEGS = 3;
/** A leg still ungraded this long after its game counts as void (the player did not play). */
const VOID_AFTER_HOURS = 48;

export type Daily3Sport = "nba" | "nfl" | "nhl" | "mlb" | "multi";
export const DAILY3_SPORTS: Array<[Daily3Sport, string]> = [["nba", "NBA"], ["nfl", "NFL"], ["multi", "Multi"], ["mlb", "MLB"], ["nhl", "NHL"]];
/** A saved day with no sport is an NBA day, from before the other sports were added. */
export const daySport = (d: Daily3Day): Daily3Sport => d.sport ?? "nba";

export interface Daily3Day {
  date: string;
  /** Which Daily 3 this is. Missing means NBA. */
  sport?: Daily3Sport;
  lockedAt: string;
  legs: HandedPick[];
  /** Legs that were in an earlier version today and were swapped out. */
  swapped?: string[];
  /** Which version of the selection rule picked this day. Missing means version 1. */
  rule?: number;
  /** Built after a leg's game had already started, from the rows and prices saved before it. Only the test Daily 3 does this. */
  late?: boolean;
}
export interface Daily3File { days: Daily3Day[] }

export interface Daily3Inputs {
  /** Season minutes per game by player name. */
  minutes: Map<string, number>;
  /** Point spread by game id. */
  spreads: Map<number, number>;
  /** Whether the player is on the game's injury list. */
  listed: (p: HandedPick) => boolean;
  now: Date;
  /** Which Daily 3 to build. NBA when missing; "multi" takes legs from any sport. */
  sport?: Daily3Sport;
}

/**
 * Three legs, one per game where possible. With only two qualifying games a second player from one of them
 * fills the third spot. Null when that still cannot be done. Legs named in keep are chosen first.
 * When the three would pay less than +100, the shortest-priced leg is set aside and the pick is made again,
 * until the ticket pays +100 or no ticket can be built.
 */
export function selectDaily3(picks: HandedPick[], x: Daily3Inputs, keep: ReadonlySet<string> = new Set()): HandedPick[] | null {
  let pool = picks.filter((p) => !isLast10Only(p));
  // The original NHL rule has no minimum on what the ticket pays.
  if ((x.sport ?? "nba") === "nhl") return pickLegs(pool, x, keep);
  for (;;) {
    const legs = pickLegs(pool, x, keep);
    if (!legs || ticketDecimal(legs) >= MIN_TICKET_DECIMAL - 1e-9) return legs;
    const steepest = legs.reduce((a, b) => (b.price! < a.price! ? b : a));
    pool = pool.filter((p) => p.id !== steepest.id);
  }
}

const ticketDecimal = (legs: HandedPick[]): number => legs.reduce((d, p) => d * americanToDecimal(p.price!), 1);

/** One pass of the pick, with no check on what the whole ticket pays. */
function pickLegs(picks: HandedPick[], x: Daily3Inputs, keep: ReadonlySet<string>): HandedPick[] | null {
  const soon = x.now.getTime() + 10 * 60_000;
  const sport = x.sport ?? "nba";
  const fits = picks.filter((p) => {
    if ((sport !== "multi" && p.sport !== sport) || p.price == null || p.price < (sport === "nhl" ? NHL_PRICE_SHORTEST : PRICE_SHORTEST) || p.price > PRICE_LONGEST) return false;
    // A parlay is placed at one book, so every leg must be one Hard Rock lists.
    if (!p.sid || Date.parse(p.gameStart) <= soon || x.listed(p)) return false;
    // The minutes rule is an NBA one. A player missing from the minutes table averages well under 20, so he does not qualify.
    if (p.sport !== "nba") return true;
    const m = lookupByName(x.minutes, p.player);
    return m != null && m >= MIN_MINUTES;
  });
  const heavy = (p: HandedPick): number => Number(p.sport === "nba" && (lookupByName(x.minutes, p.player) ?? 0) >= PREFER_MINUTES);
  // A priority, not a filter, so a thin night still gets a ticket.
  const favored = (p: HandedPick): number => heavy(p) * Number(FAVORED_MARKETS.has(p.market));
  const liked = (p: HandedPick): number => Number(p.sport === "nba" && p.market === "assists") + Number((x.spreads.get(p.gameId) ?? Infinity) < CLOSE_SPREAD);
  fits.sort((a, b) => favored(b) - favored(a) || heavy(b) - heavy(a) || Number(keep.has(b.id)) - Number(keep.has(a.id)) || liked(b) - liked(a) || (b.streak ?? 0) - (a.streak ?? 0) || a.price! - b.price! || a.id.localeCompare(b.id));
  const legs: HandedPick[] = [];
  const fill = (allowed: (p: HandedPick) => boolean): void => {
    for (const p of fits) if (legs.length < LEGS && !legs.some((l) => l.player === p.player) && allowed(p)) legs.push(p);
  };
  fill((p) => !legs.some((l) => l.gameId === p.gameId));
  if (new Set(legs.map((l) => l.gameId)).size < 2) return null;
  // Short nights: a teammate's numbers move together most, so try the other team first.
  fill((p) => !legs.some((l) => l.team === p.team));
  fill(() => true);
  return legs.length === LEGS ? legs : null;
}

export const sharesGame = (legs: HandedPick[]): boolean => new Set(legs.map((p) => p.gameId)).size < legs.length;

export const parlayOdds = (legs: HandedPick[]): number => decimalToAmerican(ticketDecimal(legs));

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
