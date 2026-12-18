import { describe, expect, it } from "vitest";
import { gradeTeamLeg, legLabel, parseScore, parseSlip } from "../src/engine/tickets";

const SLIP = `Hard Rock BET
SGP 3-Bet Parlay +154
Wager Payout
$10 $25.40
Over 209.5
BROCK PURDY - PASSING YARDS
49ers -8.5
SPREAD
Over 44.5
CHRISTIAN MCCAFFREY - RUSHING YARDS`;

describe("team legs on a slip", () => {
  it("reads the spread leg along with both player props", () => {
    const d = parseSlip(SLIP);
    expect(d.legs.map((l) => [l.player, l.market, l.line, l.side])).toEqual([
      ["Brock Purdy", "passYds", 209.5, "over"],
      ["49ers", "spread", -8.5, "over"],
      ["Christian Mccaffrey", "rushYds", 44.5, "over"],
    ]);
    expect(d.odds).toBe(154);
  });
  it("reads a game total and a moneyline", () => {
    const d = parseSlip("Over 47.5 -110\nTOTAL POINTS\nChiefs -250\nMONEYLINE");
    expect(d.legs.map((l) => [l.market, l.line, l.side, l.price])).toEqual([["total", 47.5, "over", -110], ["moneyline", 0, "over", -250]]);
  });
  it("labels them", () => {
    expect(legLabel({ market: "spread", line: -8.5, side: "over" })).toBe("-8.5 spread");
    expect(legLabel({ market: "total", line: 44.5, side: "under" })).toBe("under 44.5 total points");
  });
});

describe("grading team legs", () => {
  const score = { away: 20, home: 30 }; // home wins by 10, 50 total
  it("spread", () => {
    expect(gradeTeamLeg({ market: "spread", line: -8.5, side: "over" }, score, true)).toBe("win");
    expect(gradeTeamLeg({ market: "spread", line: -10, side: "over" }, score, true)).toBe("push");
    expect(gradeTeamLeg({ market: "spread", line: -10.5, side: "over" }, score, true)).toBe("loss");
    expect(gradeTeamLeg({ market: "spread", line: 10.5, side: "over" }, score, false)).toBe("win");
  });
  it("total and moneyline", () => {
    expect(gradeTeamLeg({ market: "total", line: 44.5, side: "over" }, score, true)).toBe("win");
    expect(gradeTeamLeg({ market: "total", line: 44.5, side: "under" }, score, true)).toBe("loss");
    expect(gradeTeamLeg({ market: "moneyline", line: 0, side: "over" }, score, false)).toBe("loss");
  });
  it("reads a score string", () => {
    expect(parseScore("SF 27 - DAL 20")).toEqual({ away: 27, home: 20 });
    expect(parseScore(undefined)).toBeNull();
  });
});

describe("team totals", () => {
  it("reads a team total from the slip", () => {
    const d = parseSlip("Over 24.5 -115\n49ers TOTAL POINTS");
    expect(d.legs.map((l) => [l.player, l.market, l.line, l.side, l.price])).toEqual([["49ers", "teamTotal", 24.5, "over", -115]]);
    const d2 = parseSlip("Under 20.5\nTEAM TOTAL - Cowboys");
    expect(d2.legs.map((l) => [l.player, l.market])).toEqual([["Cowboys", "teamTotal"]]);
  });
  it("a game total still wins its own label", () => {
    expect(parseSlip("Over 44.5\nTOTAL POINTS").legs[0]!.market).toBe("total");
  });
  it("grades the named team's points only", () => {
    const score = { away: 20, home: 30 };
    expect(gradeTeamLeg({ market: "teamTotal", line: 24.5, side: "over" }, score, true)).toBe("win");
    expect(gradeTeamLeg({ market: "teamTotal", line: 24.5, side: "over" }, score, false)).toBe("loss");
    expect(gradeTeamLeg({ market: "teamTotal", line: 30, side: "under" }, score, true)).toBe("push");
  });
});

describe("touchdown legs", () => {
  it("reads passing TDs and an anytime TD", () => {
    const d = parseSlip("Over 1.5 -140\nBROCK PURDY - PASSING TOUCHDOWNS\nCHRISTIAN MCCAFFREY - ANYTIME TOUCHDOWN SCORER");
    expect(d.legs.map((l) => [l.player, l.market, l.line, l.side])).toEqual([["Brock Purdy", "passTds", 1.5, "over"], ["Christian Mccaffrey", "tds", 0.5, "over"]]);
  });
  it("does not mistake passing yards for touchdowns", () => {
    expect(parseSlip("Over 209.5\nBROCK PURDY - PASSING YARDS").legs[0]!.market).toBe("passYds");
  });
});

describe("picture-reader noise", () => {
  it("keeps a leg whose name came back with a stray mark", () => {
    const d = parseSlip("Hard Rock\n3 4-Bet Parlay -100\nWager Payout\nOver 2.5\nVJ) EDGECOMBE - TO RECORD 3+ ASSISTS\nOver 4.5\nCOOPER FLAGG - TO RECORD 5+ REBOUNDS\nOver 0.5\nLEBRON JAMES - TO RECORD 1+ THREES MADE\nOver 11.5\nLEBRON JAMES - POINTS");
    expect(d.legs.map((l) => [l.player, l.market, l.line])).toEqual([["Vj Edgecombe", "assists", 2.5], ["Cooper Flagg", "rebounds", 4.5], ["Lebron James", "threes", 0.5], ["Lebron James", "points", 11.5]]);
    expect(d.odds).toBe(-100);
  });
});

describe("never lose a leg", () => {
  it("keeps a leg with a prop it does not recognise, and reads how many the slip has", () => {
    const d = parseSlip("SGP 3-Bet Parlay +300\nOver 2.5\nA PLAYER - TO RECORD 3+ ASSISTS\nOver 1.5\nSOME GUY - WEIRD STAT\nOver 4.5\nTHIRD ONE - REBOUNDS");
    expect(d.expected).toBe(3);
    expect(d.legs.map((l) => l.player)).toEqual(["A Player", "Some Guy", "Third One"]);
    expect(d.unsureLegs).toBe(1);
  });
});
