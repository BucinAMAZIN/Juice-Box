import { describe, expect, it } from "vitest";
import { recordBoard, sumRec, type LoggedLean } from "../src/engine/leanlog";
import type { LineGame } from "../src/engine/lines";

const final = (id: string, fav: number, dog: number): LineGame => ({ id, start: "2026-11-22T18:00Z", date: "2026-11-22", fav: "A", dog: "B", favHome: true, spread: 3, total: 40, status: "post", favScore: fav, dogScore: dog });
const lean = (league: string, spread: LoggedLean["lean"]["spread"], total: LoggedLean["lean"]["total"], extra: Partial<LoggedLean> = {}): LoggedLean => ({ league, date: "2026-11-22", fav: "A", dog: "B", spread: 3, total: 40, lean: { spread, total }, ...extra });

describe("record board", () => {
  it("splits spreads and totals by tier and keeps moneyline and puck apart", () => {
    const logged = {
      a: lean("nfl", { side: "favorite", grade: "lean", pct: 0.58, n: 100 }, { side: "over", grade: "slight", pct: 0.52, n: 100 }),
      b: lean("nfl", { side: "underdog", grade: "slight", pct: 0.53, n: 100 }, { side: "under", grade: "slight", pct: 0.52, n: 100 }),
      c: lean("nhl", { side: "underdog", grade: "slight", pct: 0.4, n: 100, note: "moneyline" }, null),
    };
    const finals = new Map([["a", final("a", 30, 20)], ["b", final("b", 30, 20)], ["c", final("c", 4, 2)]]);
    const r = recordBoard(logged, finals);
    expect(r.spread.lean).toMatchObject({ wins: 1, losses: 0 });
    expect(r.spread.slight).toMatchObject({ wins: 0, losses: 1 });
    expect(r.total.slight).toMatchObject({ wins: 1, losses: 1 });
    expect(r.moneyline).toMatchObject({ wins: 0, losses: 1 });
    expect(sumRec(r.spread)).toMatchObject({ wins: 1, losses: 1 });
    expect(recordBoard(logged, finals, "nhl").moneyline.losses).toBe(1);
    expect(recordBoard(logged, finals, "nhl").spread.slight.losses).toBe(0);
  });
});
