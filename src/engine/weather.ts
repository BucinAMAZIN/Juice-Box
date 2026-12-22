/**
 * Game-day weather for NFL games, shown on a pick's details. Display only: nothing here picks or grades anything.
 * Stadium locations and roofs are fixed; the forecast comes from a free weather service at kickoff.
 */
export type Roof = "open" | "dome" | "retractable";
interface Stadium { lat: number; lon: number; roof: Roof }

/** Home team code to its stadium. Domes have no weather; retractable roofs may be closed, so the forecast carries a note. */
export const STADIUMS: Record<string, Stadium> = {
  ARI: { lat: 33.5276, lon: -112.2626, roof: "retractable" }, ATL: { lat: 33.7554, lon: -84.401, roof: "retractable" },
  BAL: { lat: 39.278, lon: -76.6227, roof: "open" }, BUF: { lat: 42.7738, lon: -78.787, roof: "open" },
  CAR: { lat: 35.2258, lon: -80.8528, roof: "open" }, CHI: { lat: 41.8623, lon: -87.6167, roof: "open" },
  CIN: { lat: 39.0955, lon: -84.5161, roof: "open" }, CLE: { lat: 41.5061, lon: -81.6995, roof: "open" },
  DAL: { lat: 32.7473, lon: -97.0945, roof: "retractable" }, DEN: { lat: 39.7439, lon: -105.0201, roof: "open" },
  DET: { lat: 42.34, lon: -83.0456, roof: "dome" }, GB: { lat: 44.5013, lon: -88.0622, roof: "open" },
  HOU: { lat: 29.6847, lon: -95.4107, roof: "retractable" }, IND: { lat: 39.7601, lon: -86.1639, roof: "retractable" },
  JAX: { lat: 30.3239, lon: -81.6373, roof: "open" }, KC: { lat: 39.0489, lon: -94.4839, roof: "open" },
  LV: { lat: 36.0909, lon: -115.1833, roof: "dome" }, LAC: { lat: 33.9535, lon: -118.3392, roof: "dome" },
  LAR: { lat: 33.9535, lon: -118.3392, roof: "dome" }, MIA: { lat: 25.958, lon: -80.2389, roof: "open" },
  MIN: { lat: 44.9735, lon: -93.2575, roof: "dome" }, NE: { lat: 42.0909, lon: -71.2643, roof: "open" },
  NO: { lat: 29.9511, lon: -90.0812, roof: "dome" }, NYG: { lat: 40.8135, lon: -74.0745, roof: "open" },
  NYJ: { lat: 40.8135, lon: -74.0745, roof: "open" }, PHI: { lat: 39.9008, lon: -75.1675, roof: "open" },
  PIT: { lat: 40.4468, lon: -80.0158, roof: "open" }, SF: { lat: 37.403, lon: -121.97, roof: "open" },
  SEA: { lat: 47.5952, lon: -122.3316, roof: "open" }, TB: { lat: 27.9759, lon: -82.5033, roof: "open" },
  TEN: { lat: 36.1665, lon: -86.7713, roof: "open" }, WAS: { lat: 38.9076, lon: -76.8645, roof: "open" },
};
const ALIAS: Record<string, string> = { LA: "LAR", WSH: "WAS", NOP: "NO", JAC: "JAX", LVR: "LV", OAK: "LV", SD: "LAC", STL: "LAR" };
export const stadiumFor = (home: string): Stadium | undefined => STADIUMS[ALIAS[home] ?? home];

export interface WeatherGame {
  home: string;
  away: string;
  start: string;
  roof: Roof;
  /** Missing for a dome, or when the forecast could not be read. */
  tempF?: number;
  precip?: number;
  windMph?: number;
  gustMph?: number;
}
export interface WeatherFile { updatedAt: string; games: WeatherGame[] }

/** The forecast hour that matches kickoff, from the service's hourly arrays (times in UTC). Null when the hour is not in the answer. */
export function forecastAt(json: unknown, startIso: string): Pick<WeatherGame, "tempF" | "precip" | "windMph" | "gustMph"> | null {
  const h = (json as { hourly?: Record<string, unknown[]> } | null)?.hourly;
  if (!h || !Array.isArray(h.time)) return null;
  const hour = new Date(startIso).toISOString().slice(0, 13);
  const i = (h.time as string[]).findIndex((t) => t.slice(0, 13) === hour);
  if (i < 0) return null;
  const num = (k: string): number | undefined => { const v = (h[k] as unknown[] | undefined)?.[i]; return typeof v === "number" && Number.isFinite(v) ? Math.round(v) : undefined; };
  const out: Pick<WeatherGame, "tempF" | "precip" | "windMph" | "gustMph"> = {};
  const t = num("temperature_2m"), p = num("precipitation_probability"), w = num("wind_speed_10m"), g = num("wind_gusts_10m");
  if (t != null) out.tempF = t;
  if (p != null) out.precip = p;
  if (w != null) out.windMph = w;
  if (g != null) out.gustMph = g;
  return Object.keys(out).length ? out : null;
}

/** The game this pick is in: the home team's entry whose kickoff is within 12 hours of the pick's game start. */
export function weatherFor(file: WeatherFile | null | undefined, home: string, startIso: string): WeatherGame | undefined {
  const t = Date.parse(startIso);
  return file?.games.find((g) => (ALIAS[g.home] ?? g.home) === (ALIAS[home] ?? home) && Math.abs(Date.parse(g.start) - t) < 12 * 3600 * 1000);
}

/** A short plain-words flag, or null when nothing stands out. Wind of 15+ mph and rain of 50%+ matter most for the passing game. */
export function weatherFlag(w: WeatherGame): string | null {
  const bits: string[] = [];
  if ((w.gustMph ?? w.windMph ?? 0) >= 20 || (w.windMph ?? 0) >= 15) bits.push("windy");
  if ((w.precip ?? 0) >= 50) bits.push("rain likely");
  if ((w.tempF ?? 99) <= 32) bits.push("freezing");
  return bits.length ? bits.join(", ") : null;
}
