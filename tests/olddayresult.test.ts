// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { loadFilters } from "../src/ui/filters";

describe("older day results on pick cards", () => {
  it("keeps the finished progress bar on a graded pick", async () => {
    const { renderStreakDay } = await import("../src/ui/streaks");
    const pick = { id: "x1", createdAt: "2026-12-10T10:00Z", gameStart: "2026-12-10T23:00Z", gameId: 1, sport: "nba", kind: "streak", player: "A B", team: "PHI", opponent: "DET", market: "assists", line: 3.5, side: "over", modelProb: 0.7, limitOdds: -300, mean: 3.5, price: -300, book: "Hard Rock", streak: 5, home: true, alt: true, teamName: "76ers", note: "" } as never;
    const view = document.createElement("div");
    renderStreakDay(view, { date: "2026-12-10", generatedAt: "", modelVersion: "t", picks: [pick], tickets: [], notes: [] } as never, { chosen: new Map(), tab: "multi", filters: loadFilters(), results: new Map([["x1", { pickId: "x1", actual: 7, outcome: "win", profitAtLimit: 0.33 }]]) });
    expect(view.querySelector(".s-live")?.hasAttribute("hidden")).toBe(false);
    expect(view.querySelector(".s-live")?.textContent).toContain("7");
  });
});
