import { type Call, type Lean, callText, neighbors } from "./leans";
import type { LoggedLean } from "./leanlog";
import { type LineGame, type Rate, rate } from "./lines";

/** How many points the Buy 3 category moves a line. */
export const BUY = 3;
/** Leagues tracked in Buy 3. */
export const BUY_LEAGUES = ["nfl"];

type Side = Call["side"];

/** A bought line: the favorite's spread (it can fall below zero) or the game total. */
export interface BuyCall { side: Side; to: number; pct: number; n: number }
export interface BuyPlan { spread: BuyCall | null; total: BuyCall | null }
/** A Buy 3 call frozen with the line it was made against. */
export interface LoggedBuy { league: string; date: string; fav: string; dog: string; spread: number; total: number; buy: BuyPlan }

/** The side's line after buying 3 points toward the safer side. A favorite lays fewer, an underdog gets more, an over needs less, an under gets more. */
export const boughtLine = (side: Side, g: { spread: number; total: number }): number =>
  side === "favorite" ? g.spread - BUY : side === "underdog" ? g.spread + BUY : side === "over" ? g.total - BUY : g.total + BUY;
export const buyDir = (side: Side): "up" | "down" => (side === "favorite" || side === "over" ? "down" : "up");

/** Win, loss or push for a side at its bought line. Null until there is a final score. */
export function buyResult(side: Side, to: number, final: { favScore?: number | null; dogScore?: number | null }): "win" | "loss" | "push" | null {
  if (final.favScore == null || final.dogScore == null) return null;
  const v = side === "over" || side === "under" ? final.favScore + final.dogScore : final.favScore - final.dogScore;
  if (v === to) return "push";
  return (side === "favorite" || side === "over") === v > to ? "win" : "loss";
}

const regrade = (side: Side, games: LineGame[]): Rate => {
  let w = 0, l = 0;
  for (const x of games) {
    const r = buyResult(side, boughtLine(side, x), x);
    if (r === "win") w++; else if (r === "loss") l++;
  }
  return rate(w, l);
};

/** Win rate at the bought line among the finished games most like this one. */
export const buyRate = (side: Side, g: LineGame, history: LineGame[]): Rate => regrade(side, neighbors(g, history));
/** The same buy across every finished game: what a typical Buy 3 wins. */
export const typicalBuy = (side: Side, history: LineGame[]): Rate => regrade(side, history.filter((x) => x.favScore != null && x.dogScore != null));

/** The price at which a bet that wins this share breaks even, as American odds. */
export const fairOdds = (p: number): string => (p >= 0.5 ? `-${Math.round((100 * p) / (1 - p))}` : `+${Math.round((100 * (1 - p)) / p)}`);

const MIN_GAMES = 30;
const buyCall = (side: Side | undefined, g: LineGame, history: LineGame[], line: (s: Side) => number): BuyCall | null => {
  if (side == null) return null;
  const r = buyRate(side, g, history);
  return r.n >= MIN_GAMES ? { side, to: line(side), pct: Number(r.pct!.toFixed(4)), n: r.n } : null;
};

/** Buy 3 for one game, on the sides of its lean. */
export function planBuy(g: LineGame, lean: { spread: { side: Side } | null; total: { side: Side } | null }, history: LineGame[]): BuyPlan {
  const sp = lean.spread?.side, tt = lean.total?.side;
  return {
    spread: buyCall(sp === "favorite" || sp === "underdog" ? sp : undefined, g, history, (s) => boughtLine(s, g)),
    total: buyCall(tt === "over" || tt === "under" ? tt : undefined, g, history, (s) => boughtLine(s, g)),
  };
}

/** Freeze a Buy 3 call from a lean that was already logged before the game, using the line it was logged against. */
export function freezeBuy(g: LineGame, league: string, l: LoggedLean, history: LineGame[]): LoggedBuy {
  const listed = { ...g, spread: l.spread, total: l.total };
  return { league, date: l.date, fav: l.fav, dog: l.dog, spread: l.spread, total: l.total, buy: planBuy(listed, l.lean, history) };
}

export const gradeBuy = (b: LoggedBuy, kind: "spread" | "total", final: LineGame): "win" | "loss" | "push" | null => {
  const c = b.buy[kind];
  return c ? buyResult(c.side, c.to, final) : null;
};

export interface BuyRec { wins: number; losses: number; pushes: number; /** Average win rate the history gave these calls. */ expected: number | null }
export interface BuyBoard { spread: BuyRec; total: BuyRec }

/** Record on every finished logged Buy 3 call, next to what the history said they would win. */
export function buyBoard(logged: Record<string, LoggedBuy>, finals: Map<string, LineGame>): BuyBoard {
  const mk = (): BuyRec & { sum: number } => ({ wins: 0, losses: 0, pushes: 0, expected: null, sum: 0 });
  const out = { spread: mk(), total: mk() };
  for (const [id, b] of Object.entries(logged)) {
    const f = finals.get(id);
    if (!f) continue;
    for (const kind of ["spread", "total"] as const) {
      const r = gradeBuy(b, kind, f);
      if (!r) continue;
      const t = out[kind];
      if (r === "win") t.wins++; else if (r === "loss") t.losses++; else t.pushes++;
      t.sum += b.buy[kind]!.pct;
    }
  }
  for (const k of ["spread", "total"] as const) { const t = out[k]; const n = t.wins + t.losses + t.pushes; t.expected = n ? t.sum / n : null; }
  return { spread: out.spread, total: out.total };
}

/** What the card shows: the game with its lines moved to the bought lines, and a lean carrying the buy numbers. */
export function buyView(listed: LineGame, plan: BuyPlan, history: LineGame[]): { game: LineGame; lean: Lean } {
  const game: LineGame = { ...listed, spread: plan.spread?.to ?? listed.spread, total: plan.total?.to ?? listed.total };
  const toCall = (c: BuyCall | null, kind: "spread" | "total"): Call | null => {
    if (!c) return null;
    const base = typicalBuy(c.side, history);
    const lo = rate(Math.round(c.pct * c.n), c.n - Math.round(c.pct * c.n)).lo ?? 0;
    return { side: c.side, pct: c.pct, n: c.n, grade: base.pct != null && lo > base.pct ? "lean" : "slight", breakEven: base.pct ?? 0.5, buy: { dir: buyDir(c.side), was: callText({ side: c.side } as Call, listed, kind) } };
  };
  return { game, lean: { spread: toCall(plan.spread, "spread"), total: toCall(plan.total, "total") } };
}
