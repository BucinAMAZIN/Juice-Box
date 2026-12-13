/**
 * Kickoff weather for each NFL game on the Hard Rock board, written to public/data/weather.json.
 * Domes get no forecast. A failed lookup keeps the last saved forecast for that game and never stops the run.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { forecastAt, stadiumFor, type WeatherFile, type WeatherGame } from "../src/engine/weather";

const DATA = "public/data";
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);
const board = read<{ games: Array<{ home: string; away: string; start: string }> }>(`${DATA}/lines/nfl/hr.json`, { games: [] });
const before = read<WeatherFile>(`${DATA}/weather.json`, { updatedAt: "", games: [] });
const keep = (g: { home: string; start: string }): WeatherGame | undefined => before.games.find((b) => b.home === g.home && b.start === g.start);

const games: WeatherGame[] = [];
let ok = 0, failed = 0;
for (const g of board.games) {
  const s = stadiumFor(g.home);
  if (!s) { console.log(`  ${g.away} at ${g.home}: no stadium on file`); continue; }
  const entry: WeatherGame = { home: g.home, away: g.away, start: g.start, roof: s.roof };
  if (s.roof === "dome") { games.push(entry); continue; }
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${s.lat}&longitude=${s.lon}&hourly=temperature_2m,precipitation_probability,wind_speed_10m,wind_gusts_10m&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=UTC&forecast_days=4`;
    const res = await fetch(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const f = forecastAt(await res.json(), g.start);
    if (!f) throw new Error("kickoff hour not in the forecast");
    games.push({ ...entry, ...f });
    ok++;
  } catch (err) {
    failed++;
    console.log(`  ${g.away} at ${g.home}: ${err instanceof Error ? err.message : err}`);
    games.push(keep(g) ?? entry);
  }
}
console.log(`Weather: ${ok} forecast(s) read, ${failed} failed, ${games.length} game(s).`);
if (process.argv.includes("--dry-run")) process.exit(0);
writeFileSync(`${DATA}/weather.json`, JSON.stringify({ updatedAt: new Date().toISOString(), games } satisfies WeatherFile) + "\n");
