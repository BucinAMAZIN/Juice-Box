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

// Text exactly as the phone-side reader gave it for four real Hard Rock slip pictures (Dec 12).
const SLIP_LOST = "Hard Rock\nSle) ¢§ 3-Bet Parlay +103\nWager Paid\n© EB) Spurs @ Grizzlies\n¥ SA 109 Final Score 91 MEM C)\n© Over 1.5\nDEVIN VASSELL - TO RECORD 2+ ASSISTS\n5\nttt tS)\n15\n© Over 2.5\nISAIAH STEWART - TO RECORD 3+ REBOUNDS\n6\nLe EC EG PG | Pm\n2.5\n® Over 0.5 -300\nZUBY EJIOFOR - TO RECORD 1+ ASSISTS\n0\n0.5";
const SLIP_NHL = "Hard Rock\nNCJ\nHeird Rock\n3-Bet Parlay +178\nWager Won on Hard Rock Bet\nSS $13.88\n@ Over 1.5 -250\nNICO HISCHIER - TO RECORD 2+ SHOTS\n3\n| EASA TATA\n15\n@ Over 1.5 -275\nDARREN RADDYSH - TO RECORD 2+ SHOTS\n3\nEE\n15\n@ Over 0.5 -220\nADRIAN KEMPE - POINTS\n1\n| | EASA ATA\n05";
const SLIP_NBA = "Hard Rock\nNCJ\nHaird Rock\n3-Bet Parlay +134\nWager Won on Hard Rock Bet\n$8.88 $20.76\n@ Over 3.5 -300\nTYRESE MAXEY - TO RECORD 4+ ASSISTS\n4\na pseu a)\n35\n@ Over 14.5 -275\nAJ DYBANTSA - TO RECORD 15+ POINTS\n16\nee\n14.5\n@ Over 0.5 -350\nNIKOLA JOKIC - TO RECORD 1+ THREES MADE\n2\na pseu a)\n05";
const SLIP_SGP = "Hard Rock\nNCJ\nHeird Rock\nStig) g 3-Bet Parlay -110\nWager Won on Hard Rock Bet\n$10.76 $2053\n(] & Flames @ Flyers\nCGY o Final Score 4 PHI 3\n@ Over 0.5\nMORGAN FROST - TO RECORD 1+ SHOTS\n3\nEe RR ee a\n0.5\n@ Over 0.5\nADAM KLAPKA - TO RECORD 1+ SHOTS\n2\nCE RTE | [FRB BRST)\n0.5\n@ Over 1.5 -400\nSETH JARVIS - TO RECORD 2+ SHOTS\n3\nFE BE RT) [CSB BATES)\n15";

describe("real Hard Rock slips", () => {
  it("reads a lost slip: legs, odds, and a profit from the odds when the stake is missed", () => {
    const d = parseSlip(SLIP_LOST);
    expect(d.legs.map((l) => [l.player, l.market, l.line, l.side])).toEqual([["Devin Vassell", "assists", 1.5, "over"], ["Isaiah Stewart", "rebounds", 2.5, "over"], ["Zuby Ejiofor", "assists", 0.5, "over"]]);
    expect(d.odds).toBe(103);
    expect(d.stake).toBeUndefined();
  });
  it("reads the Kempe points leg, which has no N+ on its line, and a missed $5", () => {
    const d = parseSlip(SLIP_NHL);
    expect(d.legs.map((l) => [l.player, l.market, l.line, l.price])).toEqual([["Nico Hischier", "sog", 1.5, -250], ["Darren Raddysh", "sog", 1.5, -275], ["Adrian Kempe", "points", 0.5, -220]]);
    expect(d.odds).toBe(178);
  });
  it("reads stake and payout when both were read, and threes made", () => {
    const d = parseSlip(SLIP_NBA);
    expect(d.legs.map((l) => [l.player, l.market, l.line])).toEqual([["Tyrese Maxey", "assists", 3.5], ["Aj Dybantsa", "points", 14.5], ["Nikola Jokic", "threes", 0.5]]);
    expect(d.stake).toBe(8.88);
    expect(d.toWin).toBeCloseTo(11.88, 1);
    expect(d.odds).toBe(134);
  });
  it("puts back a payout's lost decimal point and keeps legs without a printed price", () => {
    const d = parseSlip(SLIP_SGP);
    expect(d.legs).toHaveLength(3);
    expect(d.legs[0]).toMatchObject({ player: "Morgan Frost", market: "sog", line: 0.5 });
    expect(d.legs[0]!.price).toBeUndefined();
    expect(d.stake).toBe(10.76);
    expect(d.toWin).toBeCloseTo(9.77, 2);
    expect(d.odds).toBe(-110);
  });
});

describe("wager and payout off a Hard Rock slip (Dec 20)", () => {
  const slip = (amounts: string) => `Hard Rock BET\nPARLAY 3-Bet Parlay -107\nWager Payout\n${amounts}\nOver 1.5 -375\nTYLER HERRO - TO RECORD 2+ THREES MADE\nOver 3.5 -400\nBRANDON INGRAM - TO RECORD 4+ REBOUNDS\nOver 3.5 -450\nLAURI MARKKANEN - TO RECORD 4+ REBOUNDS`;
  it("fills the stake and to win from the amounts under the labels", () => {
    const d = parseSlip(slip("$10 $19.35"));
    expect(d).toMatchObject({ stake: 10, toWin: 9.35, odds: -107, expected: 3 });
    expect(d.legs).toHaveLength(3);
  });
  it("still reads them when the dollar signs are lost", () => {
    expect(parseSlip(slip("10 19.35"))).toMatchObject({ stake: 10, toWin: 9.35 });
  });
  it("does not take a leg's line for the stake", () => {
    expect(parseSlip("Hard Rock\n3 4-Bet Parlay -100\nWager Payout\nOver 2.5\nVJ) EDGECOMBE - TO RECORD 3+ ASSISTS").stake).toBeUndefined();
  });
});

describe("wager and payout on a Hard Rock same-game parlay (Dec 20)", () => {
  const slip = (amounts: string) => `Hard Rock BET\nSGP 3-Bet Parlay -114\nWager Payout\n${amounts}\nOver 19.5\nSAM LAPORTA - RECEIVING YARDS\nOver 24.5\nT.J. HOCKENSON - RECEIVING YARDS\nOver 214.5\nKIRK COUSINS - PASSING YARDS`;
  it.each(["$20 $37.47", "S20 $37.47", "$37.47", "$37.47 $20"])("takes the wager as stake and the payout for to win (%s)", (amounts) => {
    const d = parseSlip(slip(amounts));
    expect(d).toMatchObject({ stake: 20, toWin: 17.47, odds: -114, expected: 3 });
    expect(d.legs.map((l) => [l.player, l.market, l.line])).toEqual([["Sam Laporta", "recYds", 19.5], ["T.j. Hockenson", "recYds", 24.5], ["Kirk Cousins", "passYds", 214.5]]);
  });
  it("keeps a whole-dollar amount read alone as the stake", () => {
    expect(parseSlip(slip("$20"))).toMatchObject({ stake: 20, toWin: 17.54 });
  });
});
