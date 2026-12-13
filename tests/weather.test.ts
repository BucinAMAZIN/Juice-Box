// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { forecastAt, stadiumFor, STADIUMS, weatherFlag, weatherFor, type WeatherFile } from "../src/engine/weather";
import { detailPanel } from "../src/ui/detail";
import { setAllowed } from "../src/ui/matchup";
import { setWeather } from "../src/ui/recent";

const hourly = { hourly: { time: ["2026-12-13T17:00", "2026-12-13T18:00"], temperature_2m: [79.6, 81.2], precipitation_probability: [5, 10], wind_speed_10m: [12, 20.4], wind_gusts_10m: [20, 28] } };

describe("NFL weather", () => {
  it("reads the kickoff hour from the forecast", () => {
    expect(forecastAt(hourly, "2026-12-13T18:00:00.000+00:00")).toEqual({ tempF: 81, precip: 10, windMph: 20, gustMph: 28 });
    expect(forecastAt(hourly, "2026-12-20T18:00:00.000+00:00")).toBeNull();
    expect(forecastAt({}, "2026-12-13T18:00:00.000+00:00")).toBeNull();
  });
  it("has a stadium for every home team on the board", () => {
    const board = JSON.parse(readFileSync("public/data/lines/nfl/hr.json", "utf8")) as { games: Array<{ home: string }> };
    for (const g of board.games) expect(stadiumFor(g.home), g.home).toBeDefined();
    expect(Object.keys(STADIUMS).length).toBe(32); // one entry per team
  });
  it("flags wind of 15+ and rain of 50%+", () => {
    const base = { home: "NYJ", away: "DEN", start: "x", roof: "open" as const };
    expect(weatherFlag({ ...base, windMph: 20, precip: 10, tempF: 81 })).toBe("windy");
    expect(weatherFlag({ ...base, windMph: 5, precip: 70, tempF: 30 })).toBe("rain likely, freezing");
    expect(weatherFlag({ ...base, windMph: 5, precip: 10, tempF: 60 })).toBeNull();
  });
  const file: WeatherFile = { updatedAt: "t", games: [
    { home: "MIA", away: "CHI", start: "2026-12-13T18:00:00.000+00:00", roof: "open", tempF: 81, precip: 10, windMph: 20, gustMph: 28 },
    { home: "DET", away: "TEN", start: "2026-12-13T18:00:00.000+00:00", roof: "dome" },
  ] };
  const pick = (over: object) => ({ sport: "nfl", market: "passYds", player: "Nobody", line: 249.5, side: "over", team: "CHI", opponent: "MIA", home: false, gameStart: "2026-12-13T18:00:00.000Z", ...over }) as never;
  it("finds the game by home team and kickoff", () => {
    expect(weatherFor(file, "MIA", "2026-12-13T18:00:00.000Z")?.away).toBe("CHI");
    expect(weatherFor(file, "MIA", "2026-12-20T18:00:00.000Z")).toBeUndefined();
  });
  it("shows weather and the opponent's defense on an NFL pick's details", () => {
    setWeather(file);
    setAllowed({ updatedAt: "t", nfl: Object.fromEntries(["MIA", "AAA", "BBB"].map((t, i) => [t, { games: 12, perGame: { passYds: 200 + i * 20, rushYds: 100, recYds: 200, receptions: 20 } }])) });
    const d = detailPanel(pick({}))!;
    document.body.append(d.panel);
    expect(d.panel.textContent).toContain("Weather at kickoff");
    expect(d.panel.textContent).toContain("20 mph");
    expect(d.panel.textContent).toContain("windy");
    expect(d.panel.textContent).toContain("MIA defense allows per game");
    expect(d.panel.querySelectorAll(".rk-row.on").length).toBe(1);
  });
  it("says a dome game is indoors", () => {
    setWeather(file);
    const d = detailPanel(pick({ team: "TEN", opponent: "DET", home: false }))!;
    expect(d.panel.textContent).toContain("Indoors");
  });
});
