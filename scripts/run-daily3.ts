import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { easternDate } from "../src/data/autograde";
import { hardRockUrl } from "../src/data/hardrock";
import { loadInjuries } from "../src/data/injuries";
import { hrRungAt, loadRowOffers } from "../src/data/linemate";
import { fullNameKey, lookupByName } from "../src/data/names";
import { DAILY3_SPORTS, ruleFor, daySport, parlayOdds, selectDaily3, type Daily3Day, type Daily3File } from "../src/engine/daily3";
import { STREAK_MARKETS_LM } from "../src/engine/streaks";
import { opponentAllowed, type AllowedFile } from "../src/engine/allowed";
import { MIN_CUSHION, cushion, refreshMatchupDays } from "../src/engine/daily3matchup";
import { WIDE_NHL_MARKETS, nhlWidePool } from "../src/engine/widepool";
import { loadSchedule } from "../src/data/nhl";
import { seasonAvgOfPick } from "../src/engine/snapshot";
import type { Injury } from "../src/engine/injury";
import type { DayFile, HandedPick } from "../src/engine/types";

const DATA = "public/data";
const dry = process.argv.includes("--dry-run");
const read = <T>(path: string, fallback: T): T => (existsSync(path) ? (JSON.parse(readFileSync(path, "utf8")) as T) : fallback);
const now = new Date();
const date = easternDate(now.toISOString());

const day = read<DayFile | null>(`${DATA}/streaks/${date}.json`, null);
const tracked = read<{ games: Array<{ id: string; date: string; start: string; fav: string; dog: string; spread: number }> }>(`${DATA}/lines/nba/tracked.json`, { games: [] });
const upcoming = (day?.picks ?? []).filter((p) => Date.parse(p.gameStart) > now.getTime());
type Lm = keyof typeof STREAK_MARKETS_LM;
const hasFeed = (sport: string): sport is Lm => sport in STREAK_MARKETS_LM;

// Injury lists per game. They cannot be looked up afterwards, so they are saved as they stood before the game.
// Only NBA and NFL have a list to read; legs in other sports are not checked for injuries.
const injuries = new Map<number, Map<string, Injury>>();
const failed = new Set<number>();
for (const id of new Set(upcoming.filter((p) => p.sport === "nba" || p.sport === "nfl").map((p) => `${p.sport}:${p.gameId}`))) {
  const [sport, gameId] = id.split(":") as ["nba" | "nfl", string];
  try {
    injuries.set(Number(gameId), await loadInjuries(sport, Number(gameId)));
  } catch (err) {
    failed.add(Number(gameId));
    console.log(`Injuries for ${sport} game ${gameId} could not be read (${err instanceof Error ? err.message : err}); its legs are left out.`);
  }
}

// Saved streak rows keep the first price seen, so read what Hard Rock offers right now, one sport at a time.
const current: HandedPick[] = [];
for (const sport of [...new Set(upcoming.map((p) => p.sport))]) {
  const rows = upcoming.filter((p) => p.sport === sport);
  try {
    if (!hasFeed(sport)) throw new Error("no feed for this sport");
    const offers = await loadRowOffers(sport, Object.keys(STREAK_MARKETS_LM[sport]));
    if (offers.length === 0) throw new Error("no offers");
    const fresh = rows.flatMap((p) => {
      for (const o of offers) {
        if (o.side !== "over" || STREAK_MARKETS_LM[sport][o.marketName] !== p.market || o.team !== p.team || fullNameKey(o.fullName) !== fullNameKey(p.player)) continue;
        const hr = hrRungAt(o, p.line);
        if (hr?.sid) return [{ ...p, price: hr.american, sid: hr.sid, url: hardRockUrl([hr.sid]), book: "Hard Rock" }];
      }
      return [];
    });
    console.log(`${sport}: current Hard Rock prices for ${fresh.length} of ${rows.length} streak rows.`);
    current.push(...fresh);
  } catch (err) {
    console.log(`${sport}: current prices could not be read (${err instanceof Error ? err.message : err}); using the saved ones.`);
    current.push(...rows);
  }
}

const path = `${DATA}/daily3.json`;
const file = read<Daily3File>(path, { days: [] });
const minutes = new Map(Object.entries(read<{ minutes: Record<string, number> }>(`${DATA}/nba-minutes.json`, { minutes: {} }).minutes));
const entries: Daily3Day[] = [];
const dropped: Daily3Day[] = [];
for (const [sport, label] of DAILY3_SPORTS) {
  const saved = file.days.find((d) => d.date === date && daySport(d) === sport);
  const pool = sport === "multi" ? current : current.filter((p) => p.sport === sport);
  if (saved && saved.legs.some((p) => Date.parse(p.gameStart) <= now.getTime())) { console.log(`${label} Daily 3 for ${date} is final: a leg's game has started.`); continue; }
  if (pool.length === 0) { console.log(`${label}: no upcoming games with streaks for ${date}.`); continue; }
  const before = new Set((saved?.legs ?? []).map((p) => p.id));
  const legs = selectDaily3(pool, {
    sport,
    minutes,
    spreads: new Map(tracked.games.map((g) => [Number(g.id), g.spread])),
    listed: (p) => { if (p.sport !== "nba" && p.sport !== "nfl") return false; const list = injuries.get(p.gameId); return failed.has(p.gameId) || !list || lookupByName(list, p.player) !== undefined; },
    now,
  }, before);
  if (!legs) {
    // A ticket picked under an older rule is not kept when today's rule cannot rebuild it: better no ticket than one the rule now rejects.
    if (saved && (saved.rule ?? 1) !== ruleFor(sport)) {
      dropped.push(saved);
      console.log(`${label}: no rule v${ruleFor(sport)} Daily 3 can be built for ${date} right now; removing the earlier rule v${saved.rule ?? 1} one.`);
    } else console.log(`${label}: no Daily 3 can be built for ${date} right now${saved ? "; keeping the earlier one" : ""}.`);
    continue;
  }
  const kept = new Set(legs.map((p) => p.id));
  const swapped = [...(saved?.swapped ?? []), ...(saved?.legs ?? []).filter((p) => !kept.has(p.id)).map((p) => `${p.player} ${p.line + 0.5}+ ${p.market}`)];
  const same = saved && saved.rule === ruleFor(sport) && saved.legs.length === legs.length && saved.legs.every((p) => legs.some((l) => l.id === p.id && l.price === p.price && l.sid === p.sid));
  if (!same) entries.push({ date, ...(sport === "nba" ? {} : { sport }), lockedAt: now.toISOString(), rule: ruleFor(sport), legs, ...(swapped.length ? { swapped: [...new Set(swapped)] } : {}) });
  for (const p of legs) console.log(`  ${p.player} ${p.line + 0.5}+ ${p.market} ${p.price} streak ${p.streak}`);
  console.log(`${label} Daily 3 ${date}: ${parlayOdds(legs)}`);
}
// Test Daily 3 by the numbers: its own file, built after the live one and never feeding it.
let matchupDays: Daily3Day[] | null = null;
try {
  const testPath = `${DATA}/daily3-matchup.json`;
  const seasonAvgs = read(`${DATA}/season-avgs.json`, {});
  const allowed = read<AllowedFile | null>(`${DATA}/allowed.json`, null);
  // NHL only: every Hard Rock 1+ shot and 1+ point line tonight joins the test pool, not just streak picks.
  let wide: HandedPick[] = [];
  try {
    const [offers, games] = await Promise.all([loadRowOffers("nhl", Object.keys(WIDE_NHL_MARKETS)), loadSchedule(date)]);
    wide = nhlWidePool(offers, games, date, now, current);
    console.log(`Test Daily 3 nhl: ${wide.length} more Hard Rock 1+ lines in the wider pool.`);
  } catch (err) {
    console.log(`Test Daily 3 nhl: wider pool could not be read (${err instanceof Error ? err.message : err}); streak picks only.`);
  }
  const avgCtx = { seasonAvgs, minutes: { nba: minutes, nhl: new Map<string, number>() }, allowed, games: {} };
  const { days: next, log } = refreshMatchupDays(read<Daily3File>(testPath, { days: [] }).days, date, current, DAILY3_SPORTS.map(([s]) => s), {
    minutes,
    spreads: new Map(),
    listed: (p) => { if (p.sport !== "nba" && p.sport !== "nfl") return false; const list = injuries.get(p.gameId); return failed.has(p.gameId) || !list || lookupByName(list, p.player) !== undefined; },
    now,
    seasonAvg: (p) => seasonAvgOfPick(p, avgCtx),
    oppRank: (p) => opponentAllowed(allowed?.[p.sport as "nba" | "nhl" | "nfl"], p.sport, p.market, p.opponent)?.rank,
  }, day?.picks ?? [], { nhl: wide });
  for (const l of log) console.log(l);
  // Why wider-pool NHL legs did or didn't make it: price window, a season average, then the 35% bar.
  if (wide.length) {
    const inPrice = wide.filter((p) => p.price! >= -550 && p.price! <= -250);
    const withAvg = inPrice.filter((p) => seasonAvgOfPick(p, avgCtx) != null);
    const clear = withAvg.filter((p) => (cushion(p, seasonAvgOfPick(p, avgCtx)) ?? -1) >= MIN_CUSHION);
    const prices = wide.map((p) => p.price!).sort((a, b) => a - b);
    console.log(`Test Daily 3 nhl wider pool: ${wide.length} lines (prices ${prices[0]} to ${prices[prices.length - 1]}), ${inPrice.length} priced -250 to -550, ${withAvg.length} with a season average, ${clear.length} clear 35% across ${new Set(clear.map((p) => p.gameId)).size} games: ${clear.map((p) => `${p.player} ${p.market} ${p.price}`).join(", ")}`);
  }
  matchupDays = next;
  if (!dry) writeFileSync(testPath, JSON.stringify({ days: next }, null, 2) + "\n");
  // Legs from the wider pool are not on the streak list, so keep them for their own grading.
  const used = next.filter((d) => d.date === date).flatMap((d) => d.legs).filter((p) => p.id.includes("-w-nhl-"));
  if (used.length && !dry) {
    mkdirSync(`${DATA}/test-legs`, { recursive: true });
    const legPath = `${DATA}/test-legs/${date}.json`;
    const kept = read<{ date: string; picks: HandedPick[] }>(legPath, { date, picks: [] });
    const ids = new Set(kept.picks.map((p) => p.id));
    for (const p of used) if (!ids.has(p.id)) kept.picks.push(p);
    writeFileSync(legPath, JSON.stringify(kept, null, 2) + "\n");
  }
} catch (err) {
  console.log(`Test Daily 3: skipped (${err instanceof Error ? err.message : err})`);
}
void matchupDays;

const entry = entries.length > 0 || dropped.length > 0 ? entries : null;
if (dry) {
  if (entry) console.log(`DAILY3_JSON ${JSON.stringify(entry)}`);
  for (const d of dropped) console.log(`Would remove the ${daySport(d)} Daily 3 for ${d.date}.`);
  console.log("Dry run: nothing written.");
  process.exit(0);
}
if (entry) writeFileSync(path, JSON.stringify({ days: [...file.days.filter((d) => !dropped.includes(d) && !entry.some((e) => e.date === d.date && daySport(e) === daySport(d))), ...entry] }, null, 2) + "\n");

if ([...injuries.keys()].some((id) => upcoming.some((p) => p.sport === "nba" && p.gameId === id))) {
  mkdirSync(`${DATA}/nba-context`, { recursive: true });
  const ctxPath = `${DATA}/nba-context/${date}.json`;
  const ctx = read<{ games: Record<string, unknown> }>(ctxPath, { games: {} });
  // Days since the team's last game: 1 means the second night of a back-to-back.
  const rest = (team: string): number | null => {
    const last = tracked.games.filter((g) => (g.fav === team || g.dog === team) && g.date < date).map((g) => g.date).sort().pop();
    return last ? Math.round((Date.parse(date) - Date.parse(last)) / 86_400_000) : null;
  };
  const nbaIds = new Set(upcoming.filter((p) => p.sport === "nba").map((p) => p.gameId));
  for (const [id, list] of injuries) {
    if (!nbaIds.has(id)) continue;
    const game = tracked.games.find((g) => Number(g.id) === id);
    ctx.games[id] = {
      savedAt: now.toISOString(),
      restDays: game ? { [game.fav]: rest(game.fav), [game.dog]: rest(game.dog) } : {},
      injuries: [...list].map(([name, i]) => ({ name, team: i.team ?? "", status: i.status })),
    };
  }
  writeFileSync(ctxPath, JSON.stringify(ctx) + "\n");
}
