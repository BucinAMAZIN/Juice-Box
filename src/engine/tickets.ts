/**
 * My plays: the tickets the user actually bets, kept on their phone apart from everything the app tracks.
 * A ticket is read from a Hard Rock slip picture (or typed in), each leg is matched to a tracked pick when one
 * fits, and the app grades it from that pick's grade. A leg that is not a tracked pick is marked by hand.
 */
import { americanToDecimal, decimalToAmerican } from "../core/odds";
import { fullNameKey } from "../data/names";
import { boxNameKey } from "../data/linemate";

export type LegResult = "win" | "loss" | "push";
export type TicketState = "pending" | "win" | "loss" | "void";

/** The parts of a tracked pick kept on a leg, enough to match it, grade it and track it live. */
export interface PickRef {
  id: string;
  sport: "nba" | "nfl" | "nhl" | "mlb";
  gameId: number;
  team: string;
  opponent: string;
  gameStart: string;
  /** "streak" picks grade in streak-grades, "under" picks in under-grades. */
  source: "streak" | "under";
}
export interface TicketLeg {
  player: string;
  market: string;
  /** Half-point line: 2.5 is "3+" as an over. */
  line: number;
  side: "over" | "under";
  /** American price on the slip, when it was read or typed. */
  price?: number;
  pick?: PickRef;
  /** Set by hand for a leg that is not a tracked pick. */
  manual?: LegResult;
  /** Saved once the game is under way and the player is out or never played: Hard Rock voids the leg. Holds the reason. */
  voided?: string;
}
export interface Ticket {
  id: string;
  createdAt: string;
  /** Eastern date of the games, which picks the day files the legs are matched in. */
  date: string;
  stake: number;
  /** Profit if every leg wins. */
  toWin: number;
  legs: TicketLeg[];
}

export const MARKETS: Array<[string, string, RegExp]> = [
  // Prop types added Dec 20. These come first: "KICKING POINTS" and "EXTRA POINTS" must not read as points, nor "FIELD GOALS" as goals.
  ["stocks", "Steals + Blocks", /steals?\s*(\+|and|&)\s*blocks?|\bstocks\b/i],
  ["steals", "Steals", /\bsteals?\b/i],
  ["dd", "Double-Double", /double\s*-?\s*double/i],
  ["kickPts", "Kicking Points", /kicking\s*points?/i],
  ["fgm", "Field Goals Made", /field\s*goals?(\s*made)?/i],
  ["xpm", "Extra Points Made", /extra\s*points?(\s*made)?/i],
  ["passAtt", "Passing Attempts", /pass(ing)?\s*att(empt)?s?/i],
  ["passCmp", "Completions", /completions?|pass(ing)?\s*comp/i],
  ["ints", "Interceptions Thrown", /interceptions?|\bints?\b/i],
  ["saves", "Saves", /\bsaves?\b/i],
  // Read so the leg is named right, though no free box score grades it (no power-play assists): it is marked by hand.
  ["ppp", "Power Play Points", /power\s*-?\s*play\s*points?|\bppp\b/i],
  // The stats of a combo can come in any order on a slip (Points + Assists + Rebounds is still PRA), so these look for each stat anywhere in the text.
  ["pra", "Points + Rebounds + Assists", /^(?=.*\b(?:pts?|points?)\b)(?=.*\b(?:reb|rebs|rebounds?)\b)(?=.*\b(?:ast|asts|assists?)\b)|\bpra\b/i],
  ["pr", "Points + Rebounds", /^(?=.*\b(?:pts?|points?)\b)(?=.*\b(?:reb|rebs|rebounds?)\b)|\bpr\b/i],
  ["pa", "Points + Assists", /^(?=.*\b(?:pts?|points?)\b)(?=.*\b(?:ast|asts|assists?)\b)/i],
  ["ra", "Rebounds + Assists", /^(?=.*\b(?:reb|rebs|rebounds?)\b)(?=.*\b(?:ast|asts|assists?)\b)/i],
  ["passTds", "Passing TDs", /pass(ing)?\s*(td|touchdown)s?/i],
  // Hard Rock: "BREECE HALL - TO RECORD 9+ RUSHING ATTEMPTS" (Dec 20). Read before "points", which an unknown prop falls back to.
  ["rushAtt", "Rushing Attempts", /rush(ing)?\s*att(empt)?s?|\bcarries\b/i],
  ["tds", "Anytime TD", /any\s*-?\s*time\s*(td|touchdown)|(td|touchdown)\s*scorer|to\s*score\s*(a|an|\d\+?)?\s*(td|touchdown)/i],
  ["rushRecYds", "Rush + Rec Yards", /rush(ing)?\s*\+\s*rec(eiving)?\s*yards?/i],
  ["passYds", "Passing Yards", /pass(ing)?\s*yards?/i],
  ["rushYds", "Rushing Yards", /rush(ing)?\s*yards?/i],
  ["recYds", "Receiving Yards", /rec(eiving)?\s*yards?/i],
  ["receptions", "Receptions", /receptions?/i],
  ["threes", "Threes", /three|3\s*-?\s*(pt|point)|3pm/i],
  ["sog", "Shots on Goal", /shots?(\s+on\s+goal)?|\bsog\b/i],
  ["goals", "Goals", /\bgoals?\b/i],
  ["rebounds", "Rebounds", /rebounds?/i],
  ["assists", "Assists", /assists?/i],
  ["points", "Points", /points?|\bpts\b/i],
];
// Team bets on a slip. These match a whole line only ("SPREAD"), so no player prop's wording can match them.
MARKETS.push(
  ["spread", "Spread", /^\s*(point\s*)?spread\s*$/i],
  ["teamTotal", "Team total", /^\s*team\s+total(\s+points)?\s*$/i],
  ["total", "Total points", /^\s*(game\s*)?total(\s+points)?\b.*$/i],
  ["moneyline", "Moneyline", /^\s*money\s*line\s*$/i],
);
export const TEAM_MARKETS: ReadonlySet<string> = new Set(["spread", "total", "teamTotal", "moneyline"]);
export const isTeamLeg = (l: Pick<TicketLeg, "market">): boolean => TEAM_MARKETS.has(l.market);
export const MARKET_NAME: Record<string, string> = Object.fromEntries(MARKETS.map(([k, n]) => [k, n]));

const WORDS = new Set(["over", "under", "to", "record", "total", "player", "shots", "shot", "points", "point", "assists", "rebounds", "parlay", "bet", "slip", "wager", "stake", "payout", "win", "odds", "hard", "rock", "the", "of", "on", "goal", "made", "pts", "reb", "ast", "pra"]);

const signed = (n: number): string => (n > 0 ? `+${n}` : String(n));
export const legLabel = (l: Pick<TicketLeg, "market" | "line" | "side">): string =>
  l.market === "spread" ? `${signed(l.line)} spread` : l.market === "total" ? `${l.side} ${l.line} total points` : l.market === "teamTotal" ? `${l.side} ${l.line} team points` : l.market === "moneyline" ? "moneyline" :
  `${l.side === "over" ? `${Math.floor(l.line) + 1}+` : `under ${l.line}`} ${MARKET_NAME[l.market] ?? l.market}`;

export interface Draft { /** Legs the slip says it has ("4-Bet Parlay"), when that was read. */ expected?: number; /** Legs kept with a guessed prop (points) because the prop was not recognised. */ unsureLegs?: number; stake?: number; toWin?: number; /** American odds of the whole ticket, as printed on the slip. */ odds?: number; legs: TicketLeg[] }

const money = (s: string | undefined): number | undefined => {
  const n = s == null ? NaN : Number(s.replace(/,/g, ""));
  return Number.isFinite(n) && n > 0 ? n : undefined;
};
const titleCase = (s: string): string => s.toLowerCase().replace(/(^|[\s'-])([a-z])/g, (_m, a: string, b: string) => a + b.toUpperCase());
/** Profit on a stake at American odds. */
export const profitAt = (stake: number, odds: number): number => Math.round(stake * (odds > 0 ? odds / 100 : 100 / -odds) * 100) / 100;

/**
 * Best-effort read of the text a picture gave. The user checks and fixes everything before it is saved.
 * Hard Rock's slip prints each leg as "Over 1.5 -250" on one line and "PLAYER - TO RECORD 2+ SHOTS" under it.
 */
export function parseSlip(text: string): Draft {
  const lines = text.split(/\r?\n/).map((l) => l.replace(/[|]/g, " ").trim()).filter(Boolean);
  const legs: TicketLeg[] = [];
  let pending: { side: "over" | "under"; line: number; price?: number } | undefined;
  let name: string | undefined;
  let unsureLegs = 0;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!;
    const next = lines[i + 1] ?? "";
    // Team bets: "Over 44.5" over "TOTAL", "49ers -8.5" over "SPREAD", "49ers -250" over "MONEYLINE". The label sits on the next line.
    const total = /^\W{0,3}\w{0,2}\W{0,2}\s*(over|under)\s*(\d+(?:\.\d)?)\s*([+-]\d{3,4})?\s*$/i.exec(line);
    if (total && /^\s*(game\s*)?total\b/i.test(next)) {
      legs.push({ player: "Game total", market: "total", line: Number(total[2]), side: total[1]!.toLowerCase() === "under" ? "under" : "over", ...(total[3] ? { price: Number(total[3]) } : {}) });
      pending = undefined;
      i++;
      continue;
    }
    // A team total: "Over 24.5" over "49ers TOTAL POINTS" or "TEAM TOTAL - 49ers".
    const tt = total ? (/^(.+?)\s+(?:team\s+)?total(?:\s+points)?$/i.exec(next) ?? /^team\s+total(?:\s+points)?\s*[-:]?\s*(.+)$/i.exec(next)) : null;
    if (total && tt && !/^\s*game\s*$/i.test(tt[1]!)) {
      legs.push({ player: tt[1]!.trim(), market: "teamTotal", line: Number(total[2]), side: total[1]!.toLowerCase() === "under" ? "under" : "over", ...(total[3] ? { price: Number(total[3]) } : {}) });
      pending = undefined;
      i++;
      continue;
    }
    const spread = /^(.*?[A-Za-z][A-Za-z .'&-]*?)\s+([+-])\s?(\d{1,2}(?:\.\d)?)\s*([+-]\d{3,4})?\s*$/.exec(line);
    if (spread && /^\s*(point\s*)?spread\s*$/i.test(next)) {
      legs.push({ player: spread[1]!.trim(), market: "spread", line: Number(`${spread[2]}${spread[3]}`), side: "over", ...(spread[4] ? { price: Number(spread[4]) } : {}) });
      pending = undefined;
      i++;
      continue;
    }
    const ml = /^([A-Za-z][A-Za-z .'&-]*?)\s*([+-]\d{3,4})?\s*$/.exec(line);
    if (ml && /^\s*money\s*line\s*$/i.test(next)) {
      legs.push({ player: ml[1]!.trim(), market: "moneyline", line: 0, side: "over", ...(ml[2] ? { price: Number(ml[2]) } : {}) });
      pending = undefined;
      i++;
      continue;
    }
    const head = /^\W{0,3}\w{0,2}\W{0,2}\s*(over|under)\s*(\d+(?:\.\d)?)\s*([+-]\d{3,4})?\s*$/i.exec(line);
    if (head) {
      pending = { side: head[1]!.toLowerCase() === "under" ? "under" : "over", line: Number(head[2]), ...(head[3] ? { price: Number(head[3]) } : {}) };
      continue;
    }
    // The picture reader adds stray marks to a name now and then ("VJ) EDGECOMBE"); keep only letters, spaces and name punctuation.
    const dash0 = /^(.+?)\s+[-–—]\s+(.+)$/.exec(line);
    const dash = dash0 ? [dash0[0], dash0[1]!.replace(/[^A-Za-z .'-]/g, " ").replace(/\s+/g, " ").trim(), dash0[2]!] as unknown as RegExpExecArray : null;
    const rest = dash ? dash[2]! : line;
    let market = MARKETS.find(([, , re]) => re.test(rest));
    // An "Over 2.5" line followed by "NAME - something we do not recognise": keep the leg (prop to be checked) rather than lose it.
    if (dash && !market && pending && /^[A-Za-z][A-Za-z .'-]+$/.test(dash[1]!.trim()) && !/wager|payout|parlay|stake/i.test(line)) { market = MARKETS.find(([k]) => k === "points"); unsureLegs++; }
    if (dash && market && /^[A-Za-z][A-Za-z .'-]+$/.test(dash[1]!.trim())) {
      const plus = /(\d+(?:\.\d)?)\s*\+/.exec(rest);
      const side = pending?.side ?? "over";
      // An anytime touchdown has no number on the slip: it is "1 or more".
      const lineNo = pending?.line ?? (plus ? Number(plus[1]) - 0.5 : market[0] === "tds" ? 0.5 : undefined);
      if (lineNo != null) legs.push({ player: titleCase(dash[1]!.trim()), market: market[0], line: lineNo, side, ...(pending?.price != null ? { price: pending.price } : {}) });
      pending = undefined;
      continue;
    }
    // Other layouts: the player on one line and the prop with its line on the next, or all on one line.
    const over = /(\d+(?:\.\d)?)\s*\+/.exec(line);
    const ou = /\b(over|under|o|u)\s*(\d+(?:\.\d)?)/i.exec(line);
    const nm = [...line.matchAll(/[A-Z][a-zA-Z'.-]+(?:\s+[A-Z][a-zA-Z'.-]+){1,3}/g)].map((m) => {
      const w = m[0].split(/\s+/);
      while (w.length && WORDS.has(w[0]!.toLowerCase())) w.shift();
      while (w.length && WORDS.has(w[w.length - 1]!.toLowerCase())) w.pop();
      return w.length >= 2 && w.length <= 3 ? w.join(" ") : "";
    }).find(Boolean);
    if (nm) name = nm;
    const mk = MARKETS.find(([, , re]) => re.test(line));
    if (!mk || (!over && !ou) || !name) continue;
    const side: "over" | "under" = over ? "over" : /^(u|under)$/i.test(ou![1]!) ? "under" : "over";
    const raw = over ? Number(over[1]) : Number(ou![2]);
    const price = /(^|\s)([+-]\d{3,4})(\s|$)/.exec(line);
    legs.push({ player: name, market: mk[0], line: over ? raw - 0.5 : raw, side, ...(price ? { price: Number(price[2]) } : {}) });
  }
  const odds = /(?:parlay|single)\s*([+-]\d{3,5})\b/i.exec(text)?.[1];
  // Hard Rock prints "Wager  Payout" on one line and "$10  $19.35" under it, so the amounts follow the labels.
  const after = /wager([\s\S]{0,80})/i.exec(text)?.[1] ?? "";
  // A "$" can come back as "S" from the picture reader ("S20").
  let amounts = [...after.matchAll(/(?:\$|\bS)\s?(\d[\d,]*(?:\.\d{1,2})?)\b/g)].map((m) => money(m[1]));
  // The picture reader sometimes drops the dollar signs: take a line of just two numbers right under the labels.
  const bare = amounts.length === 0 ? /wager[^\n]*payout[^\n]*\n\s*(\d[\d,]*(?:\.\d{1,2})?)\s+(\d[\d,]*(?:\.\d{1,2})?)\s*(?:\n|$)/i.exec(text) : null;
  if (bare) amounts = [money(bare[1]), money(bare[2])];
  const wonText = /won on hard rock bet/i.test(text);
  const paired = wonText || /^[^\n]*payout/i.test(after);
  const oddsNum = odds ? Number(odds) : undefined;
  const dec = oddsNum != null && Math.abs(oddsNum) >= 100 ? (oddsNum > 0 ? 1 + oddsNum / 100 : 1 + 100 / -oddsNum) : undefined;
  let found = paired ? amounts.filter((x): x is number => x != null) : [];
  // Wager is always the smaller of the two; a slip read out of order is put back.
  if (found.length >= 2 && found[0]! > found[1]!) found = [found[1]!, found[0]!, ...found.slice(2)];
  // Only one amount read (Dec 20: "$20" was lost and "$37.47" read alone). A wager is whole dollars and a payout has cents:
  // when the one amount has cents and dividing it by the odds gives a whole wager, it is the payout.
  if (found.length === 1 && dec != null) {
    const x = found[0]!;
    const asStake = x / dec;
    if (Math.round(x * 100) % 100 !== 0 && Math.abs(asStake - Math.round(asStake)) <= 0.05 && Math.round(asStake) > 0) found = [Math.round(asStake), x];
  }
  const stake = money(/(?:wager|stake|risk)[^\d$\n]{0,20}\$\s?(\d[\d,]*(?:\.\d{1,2})?)/i.exec(text)?.[1]) ?? found[0];
  const returned = found.length >= 2 && found[1]! > stake! ? found[1] : undefined;
  let toWin: number | undefined;
  if (stake != null && oddsNum != null) {
    toWin = profitAt(stake, oddsNum);
    // The slip's own payout is exact when it was read cleanly; a lost decimal point ("2053" for 20.53) is put back.
    for (const c of returned != null ? [returned, returned / 100] : []) if (Math.abs(c - stake * (1 + toWin / stake)) <= 0.02 * c) toWin = Math.round((c - stake) * 100) / 100;
  } else if (stake != null && returned != null && returned > stake) toWin = Math.round((returned - stake) * 100) / 100;
  else {
    const win = money(/to\s*win\D{0,10}\$?\s*(\d[\d,]*(?:\.\d{1,2})?)/i.exec(text)?.[1]);
    const back = money(/(?:payout|returns?)\D{0,10}\$?\s*(\d[\d,]*(?:\.\d{1,2})?)/i.exec(text)?.[1]);
    toWin = win ?? (back != null && stake != null && back > stake ? Math.round((back - stake) * 100) / 100 : undefined);
  }
  const expectedM = /\b(\d{1,2})\s*-?\s*(?:bet|leg|pick)\b/i.exec(text);
  const expected = expectedM ? Number(expectedM[1]) : undefined;
  return { ...(expected != null && expected >= 1 && expected <= 20 ? { expected } : {}), ...(unsureLegs ? { unsureLegs } : {}), ...(stake != null ? { stake } : {}), ...(toWin != null ? { toWin } : {}), ...(oddsNum != null ? { odds: oddsNum } : {}), legs };
}

/** American odds of the whole ticket from its stake and profit. */
export const ticketOdds = (t: Pick<Ticket, "stake" | "toWin">): number => decimalToAmerican(1 + t.toWin / t.stake);
/** Profit if every leg with a price wins, when the slip did not give one. */
export const profitFromLegs = (stake: number, legs: TicketLeg[]): number | undefined =>
  legs.length > 0 && legs.every((l) => l.price != null) ? Math.round(stake * (legs.reduce((d, l) => d * americanToDecimal(l.price!), 1) - 1) * 100) / 100 : undefined;

const sameLine = (a: number, b: number): boolean => Math.abs(a - b) < 0.01 || (a < 1 && b < 1 && a >= 0 && b >= 0);
export interface Candidate { id: string; player: string; market: string; line: number; side: "over" | "under"; sport: PickRef["sport"]; gameId: number; team: string; opponent: string; gameStart: string; source: PickRef["source"]; home?: boolean; teamName?: string }

/** The tracked pick a leg is, when exactly one fits: the same player, prop, side and line. */
export function matchLeg(leg: TicketLeg, picks: Candidate[]): PickRef | undefined {
  const full = fullNameKey(leg.player);
  const same = picks.filter((p) => p.market === leg.market && p.side === leg.side && sameLine(p.line, leg.line));
  let hit = same.filter((p) => fullNameKey(p.player) === full);
  if (hit.length === 0) {
    const short = boxNameKey(leg.player);
    hit = same.filter((p) => boxNameKey(p.player) === short);
  }
  // The same prop can be tracked twice (a streak and an under never share a side, but two days' files might): take the first source.
  const p = hit[0];
  return p ? { id: p.id, sport: p.sport, gameId: p.gameId, team: p.team, opponent: p.opponent, gameStart: p.gameStart, source: p.source } : undefined;
}

/** "SF 27 - DAL 20" (away - home) into the two scores, or null before a game has a score. */
export function parseScore(s: string | undefined): { away: number; home: number } | null {
  const m = s ? /^\S+\s+(\d+)\s*-\s*\S+\s+(\d+)$/.exec(s.trim()) : null;
  return m ? { away: Number(m[1]), home: Number(m[2]) } : null;
}
/** Grade a spread, total or moneyline leg from a final score. teamIsHome says which side the named team is on. */
export function gradeTeamLeg(leg: Pick<TicketLeg, "market" | "line" | "side">, score: { away: number; home: number }, teamIsHome: boolean): LegResult {
  const mine = teamIsHome ? score.home : score.away;
  const theirs = teamIsHome ? score.away : score.home;
  const sign = (x: number): LegResult => (x > 1e-9 ? "win" : x < -1e-9 ? "loss" : "push");
  if (leg.market === "teamTotal") return sign(leg.side === "over" ? mine - leg.line : leg.line - mine);
  if (leg.market === "total") return sign(leg.side === "over" ? mine + theirs - leg.line : leg.line - (mine + theirs));
  if (leg.market === "moneyline") return sign(mine - theirs);
  return sign(mine - theirs + leg.line);
}

export interface Settled { state: TicketState; profit: number; approx?: boolean }

/** Grade a ticket. Any lost leg loses it; a pushed leg drops out and the rest still count, as a sportsbook settles it. */
export function settleTicket(t: Ticket, result: (leg: TicketLeg) => LegResult | undefined): Settled {
  const rs = t.legs.map((l) => ({ l, r: result(l) }));
  if (rs.some((x) => x.r === "loss")) return { state: "loss", profit: -t.stake };
  if (rs.some((x) => x.r == null)) return { state: "pending", profit: 0 };
  const won = rs.filter((x) => x.r === "win");
  if (won.length === 0) return { state: "void", profit: 0 };
  if (won.length === rs.length) return { state: "win", profit: t.toWin };
  const p = profitFromLegs(t.stake, won.map((x) => x.l));
  return { state: "win", profit: p ?? t.toWin, ...(p == null ? { approx: true } : {}) };
}

/**
 * What a ticket pays once its void legs drop out: Hard Rock reprices it on the legs that are left.
 * null when no leg is void. toWin is missing when a leg left has no saved price. estimate is true when the slip's own
 * price was lower than its legs multiplied (a same-game parlay), so Hard Rock's new price will be a little lower too.
 */
export function repriceVoid(t: Pick<Ticket, "stake" | "toWin" | "legs">, isVoid: (l: TicketLeg) => boolean): { left: TicketLeg[]; odds?: number; toWin?: number; estimate: boolean } | null {
  const left = t.legs.filter((l) => !isVoid(l));
  if (left.length === t.legs.length) return null;
  if (left.length === 0) return { left, toWin: 0, estimate: false };
  const p = profitFromLegs(t.stake, left);
  if (p == null) return { left, estimate: true };
  const all = profitFromLegs(t.stake, t.legs);
  const sgp = all != null && Math.abs((1 + all / t.stake) / (1 + t.toWin / t.stake) - 1) > 0.03;
  return { left, odds: decimalToAmerican(1 + p / t.stake), toWin: p, estimate: sgp };
}

export interface TicketRecord { won: number; lost: number; voided: number; open: number; staked: number; profit: number; units: number }
export function recordOf(list: Array<{ ticket: Ticket; settled: Settled }>): TicketRecord {
  const r: TicketRecord = { won: 0, lost: 0, voided: 0, open: 0, staked: 0, profit: 0, units: 0 };
  for (const { ticket, settled } of list) {
    if (settled.state === "pending") { r.open++; continue; }
    if (settled.state === "void") { r.voided++; continue; }
    if (settled.state === "win") r.won++; else r.lost++;
    r.staked += ticket.stake;
    r.profit += settled.profit;
    r.units += settled.profit / ticket.stake;
  }
  r.profit = Math.round(r.profit * 100) / 100;
  return r;
}

const KEY = "juicebox.tickets.v1";
export function loadTickets(store: Pick<Storage, "getItem"> = localStorage): Ticket[] {
  try {
    const list = JSON.parse(store.getItem(KEY) ?? "[]") as unknown;
    return Array.isArray(list) ? (list as Ticket[]).filter((t) => t && Array.isArray(t.legs) && t.stake > 0) : [];
  } catch {
    return [];
  }
}
export function saveTickets(list: Ticket[], store: Pick<Storage, "setItem"> = localStorage): void {
  try { store.setItem(KEY, JSON.stringify(list)); if (typeof window !== "undefined") window.dispatchEvent(new Event("jb-changed")); } catch { /* storage full or blocked */ }
}
/** A backup file's text back into tickets, or null when it is not one. */
export function parseBackup(text: string): Ticket[] | null {
  try {
    const d = JSON.parse(text) as { tickets?: Ticket[] };
    return Array.isArray(d.tickets) ? d.tickets.filter((t) => t && Array.isArray(t.legs) && t.stake > 0) : null;
  } catch {
    return null;
  }
}
