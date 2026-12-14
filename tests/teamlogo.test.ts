// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { teamLogo, teamMark } from "../src/ui/detail";

describe("team logo on pick cards", () => {
  it("maps feed codes to ESPN's logo codes", () => {
    expect(teamLogo("nba", "PHI")).toBe("https://a.espncdn.com/i/teamlogos/nba/500/phi.png");
    expect(teamLogo("nba", "SAS")).toBe("https://a.espncdn.com/i/teamlogos/nba/500/sa.png");
    expect(teamLogo("nba", "UTA")).toBe("https://a.espncdn.com/i/teamlogos/nba/500/utah.png");
    expect(teamLogo("nhl", "NJD")).toBe("https://a.espncdn.com/i/teamlogos/nhl/500/nj.png");
    expect(teamLogo("nhl", "WAS")).toBe("https://a.espncdn.com/i/teamlogos/nhl/500/wsh.png");
    expect(teamLogo("nfl", "LA")).toBe("https://a.espncdn.com/i/teamlogos/nfl/500/lar.png");
  });
  it("shows the logo, and the team code when the logo will not load", () => {
    const el = teamMark("nba", "PHI", "76ers")!;
    const img = el.querySelector("img")!;
    expect(img.alt).toBe("76ers");
    img.dispatchEvent(new Event("error"));
    expect(el.querySelector("img")).toBeNull();
    expect(el.querySelector(".team-code")!.textContent).toBe("PHI");
  });
  it("uses the code badge for sports without logos, and nothing without a team", () => {
    expect(teamMark("epl", "ARS")!.querySelector(".team-code")!.textContent).toBe("ARS");
    expect(teamMark("nba", undefined)).toBeNull();
  });
});
