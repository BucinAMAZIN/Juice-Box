import { describe, expect, it } from "vitest";
import { bestWindow, hotBucket, hotCounts, qualifies } from "../src/engine/onfire";
import { passes, defaultFilters } from "../src/ui/filters";
import type { RecentGame } from "../src/engine/gamelog";
import type { HandedPick } from "../src/engine/types";

const g = (points: number, i: number): RecentGame => ({ d: `2026-12-${String(i + 1).padStart(2, "0")}`, tm: "X", min: 30, points, rebounds: 0, assists: 0, threes: 0 });
const log = (vals: number[]) => vals.map(g);

describe("On Fire counts", () => {
  it("counts hits per window and the current run", () => {
    const r = hotCounts(log([5, 20, 20, 20, 5, 20, 20, 20, 20, 20, 20, 20]), "points", 10)!;
    expect(r.counts["5"]).toEqual({ games: 5, hits: 5 });
    expect(r.counts["10"]).toEqual({ games: 10, hits: 9 });
    expect(r.counts["15"]).toBeUndefined();
    expect(r.run).toBe(7);
  });
  it("needs at least five logged games", () => expect(hotCounts(log([20, 20, 20]), "points", 10)).toBeNull());
  it("qualifies at 80% over 10+, or a perfect 5", () => {
    expect(qualifies({ "10": { games: 10, hits: 8 } })).toBe(true);
    expect(qualifies({ "10": { games: 10, hits: 7 }, "5": { games: 5, hits: 4 } })).toBe(false);
    expect(qualifies({ "5": { games: 5, hits: 5 } })).toBe(true);
  });
  it("picks the best window and buckets by hit rate", () => {
    expect(bestWindow({ "10": { games: 10, hits: 8 }, "20": { games: 20, hits: 19 } })).toEqual({ games: 20, hits: 19 });
    const p = (hits: number) => ({ hot: { "10": { games: 10, hits } } }) as unknown as HandedPick;
    expect(hotBucket(p(10))).toBe("All of the last 10");
    expect(hotBucket(p(9))).toBe("90-99% of the last 10");
    expect(hotBucket(p(8))).toBe("80-89% of the last 10");
  });
  it("the Games and Hit rate filters apply to On Fire rows only", () => {
    const hot = { id: "a", hot: { "10": { games: 10, hits: 8 }, "5": { games: 5, hits: 5 } } } as unknown as HandedPick;
    expect(passes(hot, { ...defaultFilters(), hotGames: 10, hotRate: 0.9 })).toBe(false);
    expect(passes(hot, { ...defaultFilters(), hotGames: 5, hotRate: 1 })).toBe(true);
    expect(passes({ id: "b" } as unknown as HandedPick, { ...defaultFilters(), hotGames: 10, hotRate: 1 })).toBe(true);
  });
});

import { hotChance, letter } from "../src/ui/grading";
describe("On Fire grade", () => {
  const mk = (hot: HandedPick["hot"], price: number, extra: Partial<HandedPick> = {}) => ({ id: "x", price, hot, line: 2, ...extra }) as unknown as HandedPick;
  it("rises with the recent hit rate and stays near the price", () => {
    const a = hotChance(mk({ "10": { games: 10, hits: 10 } }, -300));
    const b = hotChance(mk({ "10": { games: 10, hits: 8 } }, -300));
    expect(a).toBeGreaterThan(b);
    expect(a).toBeLessThan(0.95);
    expect(Math.abs(b - 0.73)).toBeLessThan(0.06);
  });
  it("does not use the streak", () => {
    expect(hotChance(mk({ "10": { games: 10, hits: 9 } }, -250, { streak: 1 }))).toBe(hotChance(mk({ "10": { games: 10, hits: 9 } }, -250, { streak: 9 })));
  });
  it("gets a letter", () => expect(letter(hotChance(mk({ "10": { games: 10, hits: 10 }, "20": { games: 20, hits: 19 } }, -649)))).toBe("A"));
});
