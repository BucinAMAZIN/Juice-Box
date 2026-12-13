import { describe, expect, it } from "vitest";
import type { RecentGame } from "../src/engine/gamelog";
import { minutesTrend, stateOf, watchSigns } from "../src/engine/watch";

const g = (d: string, min: number, assists = 5): RecentGame => ({ d, min, points: 10, rebounds: 4, assists, threes: 1 });
const steady = ["01", "03", "05", "07", "09", "11"].map((n) => g(`2026-12-${n}`, 35));

describe("streak watch", () => {
  it("flags nothing for a steady player", () => {
    expect(watchSigns(steady, "assists", 5, "2026-12-13")).toEqual([]);
    expect(stateOf([])).toBe("ok");
  });
  it("flags minutes down 10%+ over the last 3 games", () => {
    const games = [...steady.slice(0, 3), g("2026-12-07", 31), g("2026-12-09", 30), g("2026-12-11", 29)];
    const s = watchSigns(games, "assists", 5, "2026-12-13");
    expect(s.map((x) => x.id)).toEqual(["minutes"]);
    expect(s[0]!.label).toBe("Minutes down 14%");
    expect(stateOf(s)).toBe("watch");
  });
  it("needs 6 games before it reads minutes", () => {
    expect(minutesTrend(steady.slice(0, 5))).toBeNull();
  });
  it("flags running hot when the last 5 games are 25%+ over the season average", () => {
    const games = steady.map((x) => ({ ...x, assists: 8 }));
    expect(watchSigns(games, "assists", 5, "2026-12-13").map((x) => x.id)).toEqual(["hot"]);
  });
  it("flags a back-to-back, and two signs make it risky", () => {
    const games = [...steady.slice(0, 3), g("2026-12-07", 31), g("2026-12-09", 30), g("2026-12-11", 29)];
    const s = watchSigns(games, "assists", 5, "2026-12-12");
    expect(s.map((x) => x.id)).toEqual(["minutes", "b2b"]);
    expect(stateOf(s)).toBe("risky");
  });
  it("says nothing without a game log", () => {
    expect(watchSigns(undefined, "assists", 5, "2026-12-13")).toEqual([]);
  });
});
