/**
 * What each team allows per game (points, rebounds, assists and threes in the NBA; shots, points, goals and
 * assists in the NHL; passing, rushing and receiving yards and catches in the NFL), added up from final box
 * scores of this regular season. Box scores already read are kept, so each run only reads new games, and
 * the first runs catch up a few hundred games at a time. Display only: no pick reads this.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { loadNbaBox, loadNbaScoreboard, loadNflBox, loadNflWeek, nflSeason } from "../src/data/espn";
import { loadBoxscore, loadSchedule } from "../src/data/nhl";
import { ALLOWED_STATS, summarize, totalsFromPlayers, type AllowedFile, type AllowedSport, type GameTotals } from "../src/engine/allowed";

const DATA = "public/data";
const DIR = `${DATA}/allowed`;
const dry = process.argv.includes("--dry-run");
const PER_RUN = dry ? 3 : 400;
const now = new Date();
const today = easternDate(now.toISOString());
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);

/** Box scores read so far, by game id, and the days whose every game is already in. */
interface Cache { games: Record<string, GameTotals>; doneDays: string[] }

/** First regular-season day per sport for a season starting in the given year. */
const seasonStart = (sport: "nba" | "nhl", date: string): string => {
  const y = Number(date.slice(0, 4)) - (Number(date.slice(5, 7)) >= 9 ? 0 : 1);
  return sport === "nba" ? `${y}-10-19` : `${y}-10-06`;
};
const days = (from: string, to: string): string[] => {
  const out: string[] = [];
  for (let d = new Date(`${from}T12:00:00Z`); easternDate(d.toISOString()) < to; d = new Date(d.getTime() + 86_400_000)) out.push(d.toISOString().slice(0, 10));
  return out;
};

async function mapLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>): Promise<void> {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (i < items.length) await fn(items[i++]!); }));
}

type Box = { final: boolean; players: Array<{ team: string } & Record<string, unknown>> } | null;
/** One day (or NFL week): its finished games, and whether every game on it has finished. */
type Slate = { date: string; finished: number[]; complete: boolean };

async function catchUp(sport: AllowedSport, cache: Cache, slates: Slate[], box: (id: number) => Promise<Box>): Promise<void> {
  const pending = slates.flatMap((s) => s.finished.filter((id) => !cache.games[String(id)]).map((id) => ({ id, date: s.date })));
  let added = 0;
  await mapLimit(pending.slice(0, PER_RUN), 6, async ({ id, date }) => {
    try {
      const b = await box(id);
      if (!b || !b.final) return;
      const t = totalsFromPlayers(date, b.players, ALLOWED_STATS[sport]);
      if (t) { cache.games[String(id)] = t; added++; }
    } catch { /* tried again next run */ }
  });
  const done = new Set(cache.doneDays);
  for (const s of slates) if (s.complete && s.finished.every((id) => cache.games[String(id)])) done.add(s.date);
  cache.doneDays = [...done].sort();
  console.log(`${sport.toUpperCase()} allowed: ${Object.keys(cache.games).length} games counted, ${added} added this run, ${pending.length - added} still to read`);
}

const isFinal = (state: string) => /^(post|final|off)$/i.test(state);
const out: AllowedFile = { updatedAt: now.toISOString() };
mkdirSync(DIR, { recursive: true });

for (const sport of ["nba", "nhl", "nfl"] as const) {
  const path = `${DIR}/${sport}-games.json`;
  const cache = read<Cache>(path, { games: {}, doneDays: [] });
  try {
    const slates: Slate[] = [];
    if (sport === "nfl") {
      const season = nflSeason(today);
      const current = await loadNflWeek();
      for (let w = 1; w <= current.week; w++) {
        const date = `week-${season}-${w}`;
        if (cache.doneDays.includes(date)) continue;
        const games = (await loadNflWeek(w)).games;
        slates.push({ date, finished: games.filter((g) => isFinal(g.state)).map((g) => g.id), complete: games.every((g) => isFinal(g.state)) });
      }
      await catchUp(sport, cache, slates, async (id) => (await loadNflBox(id)) as Box);
    } else {
      const todo = days(seasonStart(sport, today), today).filter((d) => !cache.doneDays.includes(d));
      await mapLimit(todo, 6, async (date) => {
        try {
          // NHL ids carry the game type: 02 is the regular season.
          const games = sport === "nba" ? await loadNbaScoreboard(date) : (await loadSchedule(date)).filter((g) => String(g.id).slice(4, 6) === "02");
          slates.push({ date, finished: games.filter((g) => isFinal(g.state)).map((g) => g.id), complete: games.every((g) => isFinal(g.state)) });
        } catch { /* tried again next run */ }
      });
      await catchUp(sport, cache, slates, async (id) => (sport === "nba" ? ((await loadNbaBox(id)) as Box) : ((await loadBoxscore(id)) as Box)));
    }
  } catch (err) {
    console.log(`${sport.toUpperCase()} allowed: skipped (${err instanceof Error ? err.message : err})`);
  }
  out[sport] = summarize(Object.values(cache.games), ALLOWED_STATS[sport]);
  if (!dry) writeFileSync(path, JSON.stringify(cache) + "\n");
}
for (const sport of ["nba", "nhl", "nfl"] as const) {
  const t = out[sport] ?? {};
  const top = Object.entries(t).sort(([, a], [, b]) => (b.perGame[ALLOWED_STATS[sport][0]!] ?? 0) - (a.perGame[ALLOWED_STATS[sport][0]!] ?? 0)).slice(0, 3);
  console.log(`  ${sport}: ${Object.keys(t).length} teams; most ${ALLOWED_STATS[sport][0]} allowed: ${top.map(([k, v]) => `${k} ${v.perGame[ALLOWED_STATS[sport][0]!]} (${v.games} games)`).join(", ")}`);
}
if (dry) {
  console.log("Dry run: nothing written.");
  process.exit(0);
}
writeFileSync(`${DATA}/allowed.json`, JSON.stringify(out) + "\n");
