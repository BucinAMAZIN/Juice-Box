import { describe, expect, it } from "vitest";
import { summarize } from "../src/engine/allowed";
import { snapshotOf, updateSnapshots, type SnapshotContext, type SnapshotPick } from "../src/engine/snapshot";

const date = "2026-12-12";
const now = new Date("2026-12-12T15:00:00Z");
const totals = (d: string, a: string, b: string) => ({ date: d, teams: { [a]: { sog: 30, points: 3, goals: 1, assists: 2 }, [b]: { sog: 25, points: 2, goals: 1, assists: 1 } } });
const games = [totals("2026-12-11", "TBL", "BOS"), totals("2026-12-09", "TBL", "PIT"), totals("2026-12-08", "PIT", "BOS"), totals("2026-12-07", "PIT", "TBL"), totals("2026-12-05", "BOS", "TBL"), totals("2026-12-04", "PIT", "BOS")];
const ctx: SnapshotContext = {
  seasonAvgs: { nhl: { "jake guentzel": { sog: 2.73, points: 1.1, goals: 0.5, assists: 0.6 } } },
  minutes: { nba: new Map(), nhl: new Map([["jake guentzel", 19.4]]) },
  allowed: { updatedAt: "", nhl: summarize(games, ["sog", "points", "goals", "assists"]) },
  games: { nhl: games },
};
const pick: SnapshotPick = { id: "s1", sport: "nhl", market: "sog", player: "Jake Guentzel", team: "TBL", opponent: "PIT", gameId: 7, gameStart: "2026-12-13T00:00:00Z", line: 1.5, side: "over", price: -400, underPrice: 280, avg: 3.4, home: false, streak: 8 };

describe("pick snapshots", () => {
  it("records the numbers known on the day: averages, both prices, ice time, rest and the opponent", () => {
    expect(snapshotOf(pick, "streaks", date, ctx, now)).toEqual({
      takenAt: now.toISOString(), list: "streaks", sport: "nhl", player: "Jake Guentzel", team: "TBL", opponent: "PIT", market: "sog", side: "over", line: 1.5,
      overPrice: -400, underPrice: 280, seasonAvg: 2.73, recentAvg: 3.4, minutes: 19.4, home: false, backToBack: true, oppBackToBack: false,
      oppAllowed: { value: 26.3, rank: 3, of: 3, games: 4 }, streak: 8,
    });
  });

  it("takes each snapshot once, before the game, then adds Daily 3 use and the result without changing the rest", () => {
    const first = updateSnapshots(null, date, [{ list: "streaks", picks: [pick, { ...pick, id: "late", gameStart: "2026-12-12T14:00:00Z" }] }], [{ sport: "nhl", legIds: ["s1"] }], new Map(), ctx, now);
    expect(first.added).toBe(1);
    expect(Object.keys(first.day.picks)).toEqual(["s1"]);
    expect(first.day.picks.s1!.daily3).toEqual(["nhl"]);
    const later = new Date("2026-12-13T05:00:00Z");
    const again = updateSnapshots(first.day, date, [{ list: "streaks", picks: [{ ...pick, price: -500 }] }], [], new Map([["s1", { outcome: "win", actual: 3 }]]), ctx, later);
    expect(again.added).toBe(0);
    expect(again.day.picks.s1).toMatchObject({ overPrice: -400, daily3: ["nhl"], result: { outcome: "win", actual: 3 }, takenAt: now.toISOString() });
  });
});
