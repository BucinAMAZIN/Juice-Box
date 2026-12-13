import { describe, expect, it } from "vitest";
import { matchLeg, parseBackup, parseSlip, profitFromLegs, recordOf, settleTicket, ticketOdds, type Candidate, type Ticket, type TicketLeg } from "../src/engine/tickets";

const leg = (player: string, over: Partial<TicketLeg> = {}): TicketLeg => ({ player, market: "sog", line: 1.5, side: "over", ...over });
const ticket = (legs: TicketLeg[], over: Partial<Ticket> = {}): Ticket => ({ id: "t", createdAt: "", date: "2026-12-12", stake: 10, toWin: 26.2, legs, ...over });
const cand = (id: string, player: string, over: Partial<Candidate> = {}): Candidate => ({ id, player, market: "sog", line: 1.5, side: "over", sport: "nhl", gameId: 1, team: "NJD", opponent: "BOS", gameStart: "", source: "streak", ...over });

describe("slip reading", () => {
  it("reads legs, stake and what it pays from slip text", () => {
    const d = parseSlip("PARLAY\nJake Guentzel\nTo Record 2+ Shots on Goal -450\nDarren Raddysh\nOver 1.5 Shots on Goal -275\nWager $10.00\nTo Win $26.20");
    expect(d.legs).toEqual([{ player: "Jake Guentzel", market: "sog", line: 1.5, side: "over", price: -450 }, { player: "Darren Raddysh", market: "sog", line: 1.5, side: "over", price: -275 }]);
    expect(d.stake).toBe(10);
    expect(d.toWin).toBe(26.2);
  });
  it("takes a payout as the total back and works out the profit; reads an under", () => {
    const d = parseSlip("Cole Caufield Under 3.5 Shots on Goal\nStake $20\nPayout $31.00");
    expect(d.legs[0]).toMatchObject({ side: "under", line: 3.5 });
    expect(d.toWin).toBe(11);
  });
  it("reads nothing from text with no legs", () => {
    expect(parseSlip("Welcome to Hard Rock Bet").legs).toEqual([]);
  });
});

describe("matching and grading", () => {
  it("matches a leg to the tracked pick with the same player, prop, side and line, even with a first initial", () => {
    expect(matchLeg(leg("Jake Guentzel"), [cand("a", "Jake Guentzel")])?.id).toBe("a");
    expect(matchLeg(leg("J. Guentzel"), [cand("a", "Jake Guentzel")])?.id).toBe("a");
    expect(matchLeg(leg("Jake Guentzel", { line: 2.5 }), [cand("a", "Jake Guentzel")])).toBeUndefined();
    expect(matchLeg(leg("Jake Guentzel", { side: "under" }), [cand("a", "Jake Guentzel")])).toBeUndefined();
  });
  it("loses on any lost leg, waits on open ones, wins when all win", () => {
    const t = ticket([leg("a"), leg("b")]);
    expect(settleTicket(t, (l) => (l.player === "a" ? "loss" : undefined))).toEqual({ state: "loss", profit: -10 });
    expect(settleTicket(t, (l) => (l.player === "a" ? "win" : undefined)).state).toBe("pending");
    expect(settleTicket(t, () => "win")).toEqual({ state: "win", profit: 26.2 });
  });
  it("drops a pushed leg and re-prices the rest from the leg prices", () => {
    const t = ticket([leg("a", { price: -200 }), leg("b", { price: -200 })]);
    const s = settleTicket(t, (l) => (l.player === "a" ? "push" : "win"));
    expect(s.state).toBe("win");
    expect(s.profit).toBe(5);
    expect(settleTicket(ticket([leg("a"), leg("b")]), (l) => (l.player === "a" ? "push" : "win")).approx).toBe(true);
    expect(settleTicket(t, () => "push").state).toBe("void");
  });
  it("totals finished tickets only, with profit and units", () => {
    const w = ticket([leg("a")]);
    const l = ticket([leg("b")], { id: "l" });
    const o = ticket([leg("c")], { id: "o" });
    const r = recordOf([{ ticket: w, settled: { state: "win", profit: 26.2 } }, { ticket: l, settled: { state: "loss", profit: -10 } }, { ticket: o, settled: { state: "pending", profit: 0 } }]);
    expect(r).toMatchObject({ won: 1, lost: 1, open: 1, staked: 20, profit: 16.2 });
    expect(r.units).toBeCloseTo(1.62);
  });
  it("works out ticket odds and a profit from leg prices", () => {
    expect(ticketOdds(ticket([]))).toBe(262);
    expect(profitFromLegs(10, [leg("a", { price: -200 }), leg("b", { price: -200 })])).toBe(12.5);
    expect(profitFromLegs(10, [leg("a")])).toBeUndefined();
  });
  it("reads a backup file and refuses anything else", () => {
    expect(parseBackup(JSON.stringify({ tickets: [ticket([leg("a")])] }))).toHaveLength(1);
    expect(parseBackup("nope")).toBeNull();
    expect(parseBackup(JSON.stringify({ x: 1 }))).toBeNull();
  });
});
