/**
 * Test Daily 3 "by the numbers" (Dec 12, the user's yes): legs chosen by how far the player's season average
 * clears what the leg needs, then by how much the opponent allows in that stat. Tracked and graded beside the
 * live Daily 3, which it never changes. Same price limits (-250 to -550), Hard Rock only, NBA 28+ minutes,
 * NHL shots only at 1+. From Dec 20 the ticket pays -115 or better (NHL: no minimum, from Dec 14).
 * Why: in graded streak history (Nov 21 to Dec 11) NBA legs whose season average was 35%+ above the need hit
 * 85% when priced at 78%; legs only 0-25% above hit 67%. What the opponent allows mattered far less.
 */
import { americanToDecimal } from "../core/odds";
import { lookupByName } from "../data/names";
import { LEGS, MIN_MINUTES, MIN_TICKET_DECIMAL, NHL_SOG_MAX_LINE, PRICE_LONGEST, PRICE_SHORTEST, daySport, parlayOdds, type Daily3Day, type Daily3Inputs, type Daily3Sport } from "./daily3";
import type { HandedPick } from "./types";

export const MATCHUP_RULE = 1;
/** NHL test tickets drawn from the wider pool (every Hard Rock NHL 1+ shot and 1+ point line), from Dec 15. */
export const MATCHUP_RULE_NHL_WIDE = 2;
/** NHL test tickets with no +100 minimum on what the ticket pays (the user's pick, Dec 14). */
export const MATCHUP_RULE_NHL_NO_MIN = 3;
/** Sports whose test ticket has no +100 minimum. */
export const NO_MINIMUM_SPORTS: ReadonlySet<Daily3Sport> = new Set(["nhl"]);
/** Test tickets need only pay -115 or better, in place of +100: NBA first, then every test ticket but NHL (the user's picks, Dec 20). */
export const MATCHUP_RULE_MINUS_115 = 4;
/** Sports whose test ticket has its own minimum on what the ticket pays, in American odds. Others keep +100. */
export const TICKET_MINIMUM: Partial<Record<Daily3Sport, number>> = { nba: -115, nfl: -115, mlb: -115, multi: -115 };
/** The minimum a sport's test ticket must pay, as decimal odds. */
export const minTicketDecimal = (sport: Daily3Sport): number => (TICKET_MINIMUM[sport] != null ? americanToDecimal(TICKET_MINIMUM[sport]!) : MIN_TICKET_DECIMAL);
/** The rule number a test ticket was built under. */
export const matchupRule = (sport: Daily3Sport, wide: boolean): number =>
  NO_MINIMUM_SPORTS.has(sport) ? MATCHUP_RULE_NHL_NO_MIN : TICKET_MINIMUM[sport] != null ? MATCHUP_RULE_MINUS_115 : wide ? MATCHUP_RULE_NHL_WIDE : MATCHUP_RULE;
/** The season average must clear what the leg needs by this share: 0.35 means 35% above. */
export const MIN_CUSHION = 0.35;

export interface MatchupInputs extends Daily3Inputs {
  seasonAvg(p: HandedPick): number | undefined;
  /** Where the opponent ranks in allowing this stat: 1 allows the most. */
  oppRank(p: HandedPick): number | undefined;
  /** Build after games have started: games that began up to LATE_HOURS ago still count. */
  late?: boolean;
  /** No +100 minimum on what the ticket pays (the NHL test ticket, from Dec 14). */
  noMinimum?: boolean;
  /** The least the ticket must pay, as decimal odds; +100 (2.0) when not set. */
  minDecimal?: number;
}
/** A late ticket only uses games that began this recently, so a game already decided is not picked from. */
export const LATE_HOURS = 3;

/** How far the season average clears what the over needs (line + 0.5), as a share of the need. */
export function cushion(p: HandedPick, avg: number | undefined): number | undefined {
  if (avg == null) return undefined;
  const need = p.line + 0.5;
  return need > 0 ? (avg - need) / need : undefined;
}

export function selectMatchupDaily3(picks: HandedPick[], x: MatchupInputs, keep: ReadonlySet<string> = new Set()): HandedPick[] | null {
  const soon = x.now.getTime() + 10 * 60_000;
  const sport = x.sport ?? "nba";
  const cush = new Map<string, number>();
  let pool = picks.filter((p) => {
    if ((sport !== "multi" && p.sport !== sport) || p.price == null || p.price < PRICE_SHORTEST || p.price > PRICE_LONGEST) return false;
    if (!p.sid || x.listed(p)) return false;
    if (x.late ? Date.parse(p.gameStart) <= x.now.getTime() - LATE_HOURS * 3_600_000 : Date.parse(p.gameStart) <= soon) return false;
    if (p.sport === "nhl" && p.market === "sog" && p.line > NHL_SOG_MAX_LINE) return false;
    if (p.sport === "nba" && (lookupByName(x.minutes, p.player) ?? 0) < MIN_MINUTES) return false;
    const c = cushion(p, x.seasonAvg(p));
    if (c == null || c < MIN_CUSHION) return false;
    cush.set(p.id, c);
    return true;
  });
  const rank = (p: HandedPick): number => x.oppRank(p) ?? 99;
  pool.sort((a, b) => Number(keep.has(b.id)) - Number(keep.has(a.id)) || cush.get(b.id)! - cush.get(a.id)! || rank(a) - rank(b) || (b.streak ?? 0) - (a.streak ?? 0) || a.price! - b.price! || a.id.localeCompare(b.id));
  for (;;) {
    const legs: HandedPick[] = [];
    const fill = (allowed: (p: HandedPick) => boolean): void => {
      for (const p of pool) if (legs.length < LEGS && !legs.some((l) => l.player === p.player) && allowed(p)) legs.push(p);
    };
    fill((p) => !legs.some((l) => l.gameId === p.gameId));
    if (new Set(legs.map((l) => l.gameId)).size < 2) return null;
    fill((p) => !legs.some((l) => l.team === p.team));
    fill(() => true);
    if (legs.length < LEGS) return null;
    if (x.noMinimum) return legs;
    if (legs.reduce((d, p) => d * americanToDecimal(p.price!), 1) >= (x.minDecimal ?? MIN_TICKET_DECIMAL) - 1e-9) return legs;
    const steepest = legs.reduce((a, b) => (b.price! < a.price! ? b : a));
    pool = pool.filter((p) => p.id !== steepest.id);
  }
}

/**
 * Rebuild today's test tickets the way the live Daily 3 is refreshed: a ticket whose first game has started
 * is final; otherwise it is rebuilt from the current prices, keeping legs that still qualify.
 */
export function refreshMatchupDays(days: Daily3Day[], date: string, current: HandedPick[], sports: Daily3Sport[], x: Omit<MatchupInputs, "sport">, saved_rows: HandedPick[] = [], extra: Partial<Record<Daily3Sport, HandedPick[]>> = {}): { days: Daily3Day[]; log: string[] } {
  const log: string[] = [];
  let out = [...days];
  for (const sport of sports) {
    const saved = out.find((d) => d.date === date && daySport(d) === sport);
    if (saved && saved.legs.some((p) => Date.parse(p.gameStart) <= x.now.getTime())) continue;
    const more = extra[sport] ?? [];
    const pool = [...(sport === "multi" ? current : current.filter((p) => p.sport === sport)), ...more];
    let legs = pool.length ? selectMatchupDaily3(pool, { ...x, sport, noMinimum: NO_MINIMUM_SPORTS.has(sport), minDecimal: minTicketDecimal(sport) }, new Set((saved?.legs ?? []).map((p) => p.id))) : null;
    // No ticket yet and the day is under way: build it late from the rows saved before the games, and say so.
    let late = false;
    if (!legs && !saved) {
      const rows = saved_rows.filter((p) => sport === "multi" || p.sport === sport);
      legs = rows.length ? selectMatchupDaily3(rows, { ...x, sport, late: true, noMinimum: NO_MINIMUM_SPORTS.has(sport), minDecimal: minTicketDecimal(sport) }) : null;
      late = legs != null;
    }
    if (!legs) {
      log.push(`Test Daily 3 ${sport}: no ticket by the numbers for ${date}${saved ? "; keeping the earlier one" : ""}.`);
      continue;
    }
    const same = saved && saved.legs.length === legs.length && saved.legs.every((p) => legs.some((l) => l.id === p.id && l.price === p.price));
    if (same) continue;
    const kept = new Set(legs.map((p) => p.id));
    const swapped = [...(saved?.swapped ?? []), ...(saved?.legs ?? []).filter((p) => !kept.has(p.id)).map((p) => `${p.player} ${p.line + 0.5}+ ${p.market}`)];
    out = out.filter((d) => d !== saved);
    out.push({ date, ...(sport === "nba" ? {} : { sport }), lockedAt: x.now.toISOString(), rule: matchupRule(sport, more.length > 0), ...(late ? { late: true } : {}), legs, ...(swapped.length ? { swapped: [...new Set(swapped)] } : {}) });
    log.push(`Test Daily 3 ${sport} ${date}: ${legs.map((p) => `${p.player} ${p.line + 0.5}+ ${p.market} ${p.price}`).join(", ")} = ${parlayOdds(legs)}`);
  }
  return { days: out, log };
}
