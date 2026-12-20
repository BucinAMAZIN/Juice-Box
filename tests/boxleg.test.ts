import { describe, expect, it } from "vitest";
import { parseNflBox } from "../src/data/espn";
import { findInDay, NFL_BOX_MARKETS } from "../src/data/boxleg";
import { statOf } from "../src/engine/nfl";
import { parseSlip } from "../src/engine/tickets";
import { fixLegs } from "../src/ui/myplays";

const box = parseNflBox({
  header: { competitions: [{ status: { type: { completed: true } } }] },
  boxscore: { players: [{ team: { abbreviation: "NYJ" }, statistics: [{ name: "rushing", keys: ["rushingAttempts", "rushingYards", "rushingTouchdowns"], athletes: [{ athlete: { displayName: "Breece Hall" }, stats: ["14", "61", "0"] }] }] }] },
}, 1)!;

describe("football slip legs graded from the box score (Dec 20)", () => {
  it("reads rushing attempts from the box score", () => {
    expect(statOf(box.players[0]!, "rushAtt")).toBe(14);
    expect(NFL_BOX_MARKETS.has("rushAtt")).toBe(true);
  });
  it("finds the player in the day's games", () => {
    const status = { state: "post" as const, detail: "Final", frac: 1 };
    expect(findInDay([{ gameId: "1", status, players: box.players }], "Breece Hall")?.line.rushAtt).toBe(14);
    expect(findInDay([{ gameId: "1", status, players: box.players }], "Garrett Wilson")).toBeNull();
  });
  it("reads rushing attempts off a Hard Rock slip", () => {
    expect(parseSlip("Over 8.5 -350\nBREECE HALL - TO RECORD 9+ RUSHING ATTEMPTS").legs[0]).toMatchObject({ player: "Breece Hall", market: "rushAtt", line: 8.5 });
  });
  it("fixes the Dec 20 Breece Hall leg the reader saved as Points, once", () => {
    const t = { id: "t", date: "2026-12-20", createdAt: "", stake: 5, toWin: 5.05, legs: [{ player: "Breece Hall", market: "points", line: 8.5, side: "over" as const, price: -350 }, { player: "Pat Bryant", market: "recYds", line: 24.5, side: "over" as const }] };
    expect(fixLegs([t as never])).toBe(true);
    expect(t.legs[0]!.market).toBe("rushAtt");
    expect(t.legs[1]!.market).toBe("recYds");
    expect(fixLegs([t as never])).toBe(false);
  });
});
