// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { applyInjury, gameInjuries, watchInjuries } from "../src/ui/injuries";
import { parseInjuries } from "../src/data/injuries";
import type { HandedPick } from "../src/engine/types";
import { isStar } from "../src/engine/injury";
import { setRecent } from "../src/ui/recent";

const pick = { id: "x", sport: "nba", gameId: "77", team: "PHI", teamName: "76ers", opponent: "ORL", player: "VJ Edgecombe" } as unknown as HandedPick;
const feed = { injuries: [
  { team: { abbreviation: "PHI" }, injuries: [{ athlete: { displayName: "Guard A" }, status: "Out", details: { type: "Knee" } }, { athlete: { displayName: "Forward B" }, status: "Questionable" }, { athlete: { displayName: "Healthy C" }, status: "Probable" }] },
  { team: { abbreviation: "ORL" }, injuries: [{ athlete: { displayName: "Big D" }, status: "Out", details: { type: "Illness" } }] },
] };

describe("injuries in this game", () => {
  it("lists both teams, his team first, and skips probable players", async () => {
    const root = document.createElement("div");
    const row = document.createElement("article");
    row.dataset.pickId = "x";
    row.innerHTML = '<div class="s-main"></div><a class="hr-bar"></a><div class="s-live"></div>';
    root.append(row);
    document.body.append(root);
    const stop = watchInjuries(root, () => [pick], async () => parseInjuries(feed));
    await new Promise((r) => setTimeout(r, 10));
    stop();
    const g = gameInjuries(pick);
    expect(g.mine.map((i) => i.name)).toEqual(["Guard A", "Forward B"]);
    expect(g.other.map((i) => i.name)).toEqual(["Big D"]);
    applyInjury(row, pick);
    expect(row.querySelector("details.inj-strip summary")?.textContent).toContain("2 OUT");
    expect(row.querySelector("details.inj-strip summary")?.textContent).toContain("Injuries in this game · 3");
    expect(row.querySelector(".hr-bar")?.nextElementSibling?.className).toBe("inj-strip");
  });
});

describe("when an injury may help", () => {
  it("flags a star teammate who is out, for NBA usage props only", async () => {
    const games = Array.from({ length: 10 }, (_, i) => ({ d: `2026-12-0${i}`, min: 33, points: 24, rebounds: 4, assists: 5, threes: 2 }));
    setRecent({ updatedAt: "", players: { "guard a": games } } as never, "nba");
    expect(isStar(games)).toBe(true);
    expect(isStar(games.map((g) => ({ ...g, points: 9 })))).toBe(false);
    const run = async (market: string) => {
      const p = { ...pick, id: "y", gameId: "78", market } as unknown as HandedPick;
      const root = document.createElement("div");
      const row = document.createElement("article");
      row.dataset.pickId = "y";
      row.innerHTML = '<div class="s-main"></div><a class="hr-bar"></a><div class="s-live"></div>';
      root.append(row);
      document.body.append(root);
      watchInjuries(root, () => [p], async () => parseInjuries(feed))();
      await new Promise((r) => setTimeout(r, 10));
      applyInjury(row, p);
      return row;
    };
    expect((await run("assists")).querySelector(".inj-may")).not.toBeNull();
    expect((await run("threes")).querySelector(".inj-may")).toBeNull();
  });
});
