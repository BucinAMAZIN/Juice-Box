import { extraMap } from "../engine/extramarkets";
import { americanToDecimal, decimalToAmerican } from "../core/odds";
import { hardRockUrl } from "../data/hardrock";
import type { DayFile, DayGrades, GradedPick, HandedPick } from "../engine/types";
import { type BlowoutSource, blowoutSource, renderBlowoutPanel } from "./blowouts";
import type { BlowoutGame } from "../engine/blowouts";
import { clear, h } from "./dom";
import { clearGames, gameLabel, gamePicker } from "./gamepick";
import { setMinutes, activeCount, cushionOf, defaultFilters, gameKey, loadFilters, passes, saveFilters, type Filters } from "./filters";
import { getJson, pullToRefresh, type PicksSource } from "./picks";


/** On Fire (Beta): overs at 80%+ over recent games, and their grades. */
export const onFireSource: PicksSource = {
  async loadIndex() {
    return (await getJson<{ dates: string[] }>("onfire/index.json")) ?? { dates: [] };
  },
  async loadDay(date) {
    const day = await getJson<DayFile>(`onfire/${date}.json`);
    if (!day) throw new Error(`No On Fire list for ${date}`);
    // Rows saved before the -500 limit are hidden, so the list, grades and records all follow it.
    return { ...day, picks: day.picks.filter((p) => (p.price ?? p.limitOdds ?? 0) >= HOT_PRICE_MIN) };
  },
  loadGrades: (date) => getJson<DayGrades>(`onfire-grades/${date}.json`),
};

/** Streak lists and their grades, written by the scheduled runs. */
export const streakSource: PicksSource = {
  async loadIndex() {
    return (await getJson<{ dates: string[] }>("streaks/index.json")) ?? { dates: [] };
  },
  async loadDay(date) {
    const day = await getJson<DayFile>(`streaks/${date}.json`);
    if (!day) throw new Error(`No streaks for ${date}`);
    return day;
  },
  loadGrades: (date) => getJson<DayGrades>(`streak-grades/${date}.json`),
};

export const SPORT: Record<string, string> = { nba: "NBA", nfl: "NFL", nhl: "NHL", mlb: "MLB" };
export const MARKET_LABEL: Record<string, string> = {
  ...extraMap((i) => i.label),
  points: "Points", rebounds: "Rebounds", assists: "Assists", threes: "Three Pointers", pr: "Points + Rebounds", pa: "Points + Assists", ra: "Rebounds + Assists", pra: "Points + Rebounds + Assists", passTds: "Passing TDs", tds: "Anytime TD",
  passYds: "Passing Yards", rushYds: "Rushing Yards", recYds: "Receiving Yards", receptions: "Receptions", rushRecYds: "Rush + Rec Yards", sog: "Shots on Goal", goals: "Goals",
};
export const SHORT_LABEL: Record<string, string> = {
  ...extraMap((i) => i.short),
  points: "Points", rebounds: "Rebounds", assists: "Assists", threes: "Threes", pr: "Pts+Reb", pa: "Pts+Ast", ra: "Reb+Ast", pra: "PRA", passTds: "Pass TDs", tds: "Anytime TD",
  passYds: "Pass Yds", rushYds: "Rush Yds", recYds: "Rec Yds", receptions: "Receptions", rushRecYds: "Rush+Rec", sog: "Shots", goals: "Goals",
};
export const odds = (n: number): string => (n > 0 ? `+${n}` : String(n));
export const propText = (p: HandedPick): string => `${p.player} ${p.line + 0.5}+ ${MARKET_LABEL[p.market] ?? p.market}`;
/** The player on one line and the prop under it, for the card title. */
export const propTitle = (p: HandedPick): HTMLElement[] => [h("strong", {}, p.player), h("span", { class: "s-prop" }, p.market === "tds" ? "Anytime TD" : `${p.line + 0.5}+ ${MARKET_LABEL[p.market] ?? p.market}`)];

const startTime = (iso: string): string => new Date(iso).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export interface StreakState {
  chosen: Map<string, { label: string; price: number }>;
  tab: string;
  /** One prop category to show (a market id), or "all". */
  category?: string;
  /** College football blowouts, shown on the NCAA tab. */
  blow?: { tracked: BlowoutGame[] | null; history: BlowoutGame[] | null };
  filters: Filters;
  /** What our own graded results have taught us, per sport. */
  models?: Models;
  /** Which grade colours the list: Linemate's own numbers, or our graded results. */
  grading?: "linemate" | "ours";
  /** How the list is ordered. Streak length is the default. */
  sort?: SortKey;
  /** Final results for the day on show, by pick id. Empty while its games are still open. */
  results?: Map<string, GradedPick>;
}

export type SortKey = "streak" | "grade" | "gap" | "price" | "time";
/** Everything a prop shows, as one lowercase string to search: player, team, opponent, sport, prop type, line, time. */
export function searchText(p: HandedPick): string {
  const time = new Date(p.gameStart).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: "America/New_York" });
  return [p.player, p.team, p.teamName, p.opponent, SPORT[p.sport] ?? p.sport, p.sport, MARKET_LABEL[p.market], SHORT_LABEL[p.market], p.market, `${p.line + 0.5}+`, propText(p), p.alt ? "alt" : "main", p.book, time, p.url ? "hard rock" : ""]
    .filter(Boolean).join(" ").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}
/** Every word typed has to appear somewhere in the prop. Empty search matches everything. */
export function matchesSearch(p: HandedPick, query: string): boolean {
  const words = query.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const hay = searchText(p);
  return words.every((w) => hay.includes(w));
}
/** The search box text, kept when you change day or tab. */
let searchQuery = "";

const p0 = (p: HandedPick): boolean => p.hot !== undefined;
export const SORT_LABEL: Record<SortKey, string> = { streak: "Streak", grade: "Grade", gap: "Gap", price: "Best payout", time: "Start time" };

/** Orders streak rows by the chosen key. Ties fall back to streak length, then payout. */
/** How far the season average sits above what the over needs, or null when the pick has no average. Biggest gap sorts first. */
const gapValue = (p: HandedPick): number | null => { const avg = seasonAvgOf(p); return avg == null ? null : gapOf(p.line, avg); };

export function sortStreaks(list: HandedPick[], key: SortKey, chanceOf: (p: HandedPick) => number | null, gapFor: (p: HandedPick) => number | null = gapValue): HandedPick[] {
  const hotRate = (p: HandedPick): number => { const c = p.hot?.[String(hotGames)]; return c ? c.hits / c.games : 0; };
  const byStreak = (a: HandedPick, b: HandedPick) => (p0(a) ? hotRate(b) - hotRate(a) : 0) || (b.streak ?? 0) - (a.streak ?? 0) || (b.price ?? 0) - (a.price ?? 0);
  const primary = (a: HandedPick, b: HandedPick): number => {
    if (key === "grade") {
      const x = chanceOf(a), y = chanceOf(b);
      if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1; // ungraded rows go last
      return y - x;
    }
    if (key === "gap") {
      const x = gapFor(a), y = gapFor(b);
      if (x == null || y == null) return x == null && y == null ? 0 : x == null ? 1 : -1; // rows with no season average go last
      return y - x;
    }
    if (key === "price") return (b.price ?? -Infinity) - (a.price ?? -Infinity);
    if (key === "time") return Date.parse(a.gameStart) - Date.parse(b.gameStart);
    return 0;
  };
  return [...list].sort((a, b) => primary(a, b) || byStreak(a, b));
}

function signalLine(p: HandedPick): HTMLElement | null {
  const bits: string[] = [];
  if (p.h2h) bits.push(`vs ${p.opponent} ${p.h2h.hits}/${p.h2h.games}`);
  if (p.split) bits.push(`${p.home ? "home" : "away"} ${p.split.hits}/${p.split.games}`);
  const c = cushionOf(p);
  if (p.avg != null) bits.push(`streak avg ${p.avg}${c != null ? ` (${c >= 0 ? "+" : ""}${Math.round(c * 100)}%)` : ""}`);
  if (p.alt) bits.push("alt line");
  return bits.length ? h("div", { class: "signals" }, bits.join(" · ")) : null;
}

import { heatHue } from "../engine/heat";
import { HOT_PRICE_MIN } from "../engine/onfire";
import { type Models, hotChance, evidence, fit, gradedRows, letter, linemateChance, ourChance } from "./grading";
import { loadHistory } from "./results";
import { seasonAvgOf, setSeasonAvgs } from "./seasonavg";
import { hitRateLine, loadMatchupData, matchupLine } from "./matchup";
import { applyInjury, watchInjuries } from "./injuries";
import { applyCached, showProp, watchProps } from "./live";
import { detailPanel, teamLogo } from "./detail";
import { gapOf, gapStats, type GapRow } from "../engine/gap";
import { recentFor, setGaps } from "./recent";
import { stateOf, watchSigns } from "../engine/watch";

/** The window of recent games the On Fire rows are showing (set from the Games filter each time the list is drawn). */
let hotGames = 10;
/** Big badge text: the streak, or for an On Fire pick its hits over the chosen window ("9/10"). */
function hotLabel(p: HandedPick): string {
  return String(p.streak ?? "");
}

/** Puts the stat the list is sorted by under the team logo, so a Grade sort shows each prop's grade right there. */
function sortStat(box: HTMLElement, p: HandedPick, state: StreakState, chance: number | null): HTMLElement {
  const key = state.sort ?? "streak";
  let big = "", small = "";
  if (key === "grade") { big = chance == null ? "–" : letter(chance); small = chance == null ? "no grade" : `${Math.round(chance * 100)}% likely`; }
  else if (key === "gap") { const g = gapValue(p); big = g == null ? "–" : `${g >= 0 ? "+" : ""}${Math.round(g * 100)}%`; small = "gap"; }
  else if (key === "price") { big = p.price == null ? "–" : (p.price > 0 ? `+${p.price}` : String(p.price)); small = p.book ?? "payout"; }
  else if (key === "time") { big = startTime(p.gameStart); small = "start"; }
  else { big = p.hot ? String(p.streak ?? 0) : String(p.streak ?? ""); small = p.hot ? "straight now" : "streak"; }
  if (key === "streak") return box; // the streak is already the big badge
  box.append(h("div", { class: `s-sortstat ${key}`, "data-sort-stat": key }, h("span", {}, big), h("small", {}, small)));
  return box;
}

/** The streak badge, with the per-game average under it. It turns amber (one warning sign) or red (two or more) from the game logs. */
function badge(p: HandedPick): HTMLElement {
  const signs = p.sport === "nba" || p.sport === "nhl" ? watchSigns(recentFor(p.player, p.sport), p.market, seasonAvgOf(p), new Date(p.gameStart).toLocaleDateString("en-CA", { timeZone: "America/New_York" })) : [];
  const state = stateOf(signs);
  const avg = seasonAvgOf(p);
  const crack = state === "ok" ? null : h("span", { class: `crack ${state}`, "aria-hidden": "true" });
  return h("div", { class: "s-badgebox" },
    h("div", { class: state === "ok" ? "s-streak" : `s-streak warn ${state}`, title: signs.length ? `Watch: ${signs.map((x) => x.label).join(", ")}. Streaks like this have ended more often.` : "Straight games over this line" }, crack, h("span", {}, hotLabel(p)), h("small", {}, "streak"), state === "ok" ? null : h("em", {}, state)),
    ...(p.hot && p.hot[String(hotGames)] ? [h("div", { class: "s-hotof", title: `Cleared this line in ${p.hot[String(hotGames)]!.hits} of the last ${hotGames} games` }, `${p.hot[String(hotGames)]!.hits} of last ${hotGames}`)] : []),
    ...(avg != null ? [h("div", { class: "s-season", title: "What this player averages per game this season for this stat" }, h("span", {}, String(avg)), h("small", {}, "per game"))] : []),
    ...(p.sport === "nba" || p.sport === "nhl" || p.sport === "nfl" ? [h("div", { class: "s-team" }, h("img", { class: "s-logo", src: teamLogo(p.sport, p.team), alt: p.team, loading: "lazy", onerror: (e: Event) => (e.target as HTMLElement).parentElement?.remove() }), h("small", {}, (p.teamName ?? p.team).toUpperCase()))] : []),
  );
}

/** The long Hard Rock bar under a streak: a link when Hard Rock lists the line, otherwise a grey bar showing the price we have and where it is from. */
export function hrBar(p: HandedPick, started: boolean): HTMLElement {
  const price = p.price != null ? odds(p.price) : "–";
  if (p.url && !started) return h("a", { class: "hr-bar", href: p.url, target: "_blank", rel: "noopener", "aria-label": `Open ${propText(p)} at Hard Rock, ${price}` }, h("span", { class: "hr-bar-name" }, "HARD ROCK"), h("span", { class: "hr-bar-price" }, price));
  const name = "HARD ROCK";
  const note = p.book && p.book !== "Hard Rock" ? `${price} · ${p.book}` : price;
  return h("div", { class: "hr-bar off", title: started ? "This game has started." : `Linemate has no Hard Rock price for this line, so this is ${p.book ?? "another book"}'s price. Hard Rock may still offer it: check the Hard Rock app.` }, h("span", { class: "hr-bar-name" }, name), h("span", { class: "hr-bar-price" }, note));
}

function row(p: HandedPick, state: StreakState, refresh: () => void): HTMLElement {
  const started = Date.parse(p.gameStart) <= Date.now();
  const sid = p.sid ?? "";
  const pick = h("div", { class: "s-pick" });
  if (sid && !started) {
    const box = h("input", { type: "checkbox", checked: state.chosen.has(sid), "aria-label": `Add ${propText(p)} to slip`, onchange: () => {
      if (state.chosen.has(sid)) state.chosen.delete(sid);
      else state.chosen.set(sid, { label: propText(p), price: p.price ?? -110 });
      refresh();
    } });
    pick.append(h("label", { class: "add" }, box));
  }
  const hot = p.hot ? hotChance(p) : null;
  const ours = hot ?? ourChance(p, state.models ?? new Map());
  const lm = hot ?? linemateChance(p);
  const mode = state.grading ?? "ours";
  const chance = hot ?? (mode === "linemate" ? lm : ours);
  const hue = chance == null ? null : heatHue(chance);
  const article = h(
    "article",
    { class: hue == null ? "streak" : "streak heat", "data-pick-id": p.id, ...(hue == null ? {} : { style: `--heat:${hue}` }), title: ours != null ? `Our chance ${Math.round(ours * 100)}%, Linemate ${Math.round(lm * 100)}%` : `Linemate ${Math.round(lm * 100)}%. We have too few graded ${SPORT[p.sport] ?? p.sport} props to grade it ourselves yet, so the colour follows the price.` },
    pick,
    h("div", { class: "s-main" }, ...propTitle(p), h("div", { class: "muted" }, `${p.teamName ?? p.team} vs ${p.opponent} · ${SPORT[p.sport] ?? p.sport.toUpperCase()} · ${started ? "started" : startTime(p.gameStart)}`), signalLine(p), matchupLine({ ...p, avg: undefined }), hitRateLine(p), hot != null ? h("div", { class: "signals" }, `On Fire grade: ${Math.round(hot * 100)}% likely to hit, from the price, recent hit rate, season average and matchup records (not the streak).`) : mode === "ours" ? (ours != null ? h("div", { class: "signals" }, `Our results: ${evidence(p, state.models ?? new Map()).join(" · ") || "too few in each slice"}`) : h("div", { class: "signals" }, `No graded ${SPORT[p.sport] ?? p.sport.toUpperCase()} results yet, so no colour. Grading starts at 30.`)) : null),
    h("div", { class: "s-side" },
    h("div", { class: "s-grades", title: mode === "linemate" ? "Linemate's grade: what its own numbers say at face value." : "Our grade: learned from our graded win-loss results." }, mode === "linemate" ? h("span", {}, `${letter(lm)} ${Math.round(lm * 100)}%`) : h("span", {}, ours != null ? `${letter(ours)} ${Math.round(ours * 100)}%` : "No data yet")),
    sortStat(badge(p), p, state, chance),
    ),
    hrBar(p, started),
    h("div", { class: "s-live", hidden: true }),
  );
  const more = detailPanel(p);
  if (more) article.append(h("div", { class: "s-detail" }, more.panel));
  const result = state.results?.get(p.id);
  if (result) {
    // A settled prop keeps its progress bar: the final number against what it needed.
    showProp(article, p, { status: { state: "post", detail: "Final", frac: 1 }, stat: () => result.actual });
    return article;
  }
  applyCached(article, p);
  applyInjury(article, p);
  return article;
}

export function renderStreakDay(view: HTMLElement, day: DayFile, state: StreakState): void {
  const bar = h("div", { class: "slipbar", hidden: true });
  const content = h("div", {});
  const tabs = h("div", { class: "chips", role: "tablist", "aria-label": "Sports" });
  const sports = [...new Set(day.picks.map((p) => p.sport))];
  if (!["multi", "ncaa", ...sports].includes(state.tab)) state.tab = "multi";
  const refreshBar = () => {
    clear(bar);
    bar.hidden = state.chosen.size === 0;
    if (state.chosen.size === 0) return;
    const legs = [...state.chosen.entries()];
    const pays = decimalToAmerican(legs.reduce((d, [, l]) => d * americanToDecimal(l.price), 1));
    bar.append(
      h("div", { class: "slip-title" }, `Your slip: ${legs.length} ${legs.length === 1 ? "prop" : "props"}${legs.length > 1 ? ` · all must win · pays about ${odds(pays)}` : ""}`),
      h("ul", {}, ...legs.map(([, l]) => h("li", {}, l.label))),
      h("a", { class: "hr", href: hardRockUrl(legs.map(([sid]) => sid)), target: "_blank", rel: "noopener" }, legs.length > 1 ? `Send ${legs.length}-leg ticket to Hard Rock` : "Send to Hard Rock"),
      h("button", { type: "button", class: "clear", onclick: () => { state.chosen.clear(); draw(); refreshBar(); } }, "Clear"),
    );
  };
  const count = h("summary", {}, "Filters");
  const shownNote = h("span", { class: "muted" });
  const cats = h("div", { class: "chips cats", role: "group", "aria-label": "Prop category" });
  const panel = h("details", { class: "filters" }, count);
  const group = <T extends string | number | boolean>(label: string, options: Array<[string, T]>, get: () => T, set: (v: T) => void): HTMLElement => {
    const box = h("div", { class: "fgroup", role: "group", "aria-label": label }, h("span", { class: "flabel" }, label));
    const btns = options.map(([text, value]) => h("button", { type: "button", class: "chip", "aria-pressed": String(get() === value), onclick: () => { set(value); saveFilters(state.filters); for (const [b, v] of pairs) b.setAttribute("aria-pressed", String(get() === v)); draw(); } }, text));
    const pairs = btns.map((b, i) => [b, options[i]![1]] as const);
    box.append(...btns);
    return box;
  };
  const f0 = state.filters;
  const markets = [...new Set(day.picks.map((p) => p.market))];
  const marketBox = h("div", { class: "fgroup", role: "group", "aria-label": "Bet type" }, h("span", { class: "flabel" }, "Bet type"));
  for (const m of markets) {
    const b = h("button", { type: "button", class: "chip", "aria-pressed": String(!f0.off.has(m)), onclick: () => {
      if (state.filters.off.has(m)) state.filters.off.delete(m); else state.filters.off.add(m);
      b.setAttribute("aria-pressed", String(!state.filters.off.has(m)));
      saveFilters(state.filters);
      draw();
    } }, MARKET_LABEL[m] ?? m);
    marketBox.append(b);
  }
  const games = [...new Map(day.picks.map((p) => [gameKey(p), gameLabel(p.opponent, p.team, p.gameStart)])).entries()];
  const gameSel = gamePicker(games, () => draw());
  const isHot = day.picks.some((p) => p.hot);
  hotGames = state.filters.hotGames;
  panel.append(
    marketBox,
    ...(isHot ? [
      group("Hit rate", [["80%+", 0.8], ["90%+", 0.9], ["100%", 1]] as Array<[string, number]>, () => state.filters.hotRate, (v) => (state.filters.hotRate = v)),
    ] : []),
    group("Book", [["All", false], ["Hard Rock price only", true]] as Array<[string, boolean]>, () => state.filters.hrOnly, (v) => (state.filters.hrOnly = v)),
    group("Line", [["All", "all"], ["Main", "main"], ["Alt", "alt"]] as Array<[string, Filters["line"]]>, () => state.filters.line, (v) => (state.filters.line = v)),
    group("Streak", [["Any", 0], ["7+", 7], ["10+", 10]] as Array<[string, number]>, () => state.filters.minStreak, (v) => (state.filters.minStreak = v)),
    group("Price", [["Any", 0], ["-200", -200], ["-300", -300], ["-400", -400], ["-500", -500]] as Array<[string, number]>, () => state.filters.maxJuice, (v) => (state.filters.maxJuice = v)),
    group("Head to head", [["Any", 0], ["75%+", 0.75], ["100%", 1]] as Array<[string, number]>, () => state.filters.h2h, (v) => (state.filters.h2h = v)),
    group("Home/away", [["Any", 0], ["75%+", 0.75], ["100%", 1]] as Array<[string, number]>, () => state.filters.split, (v) => (state.filters.split = v)),
    group("Playing time (NBA 20/28/32 min, NHL 14/17/20 min)", [["Any", 0], ["Rotation", 1], ["Starters", 2], ["Stars", 3]] as Array<[string, number]>, () => state.filters.minutes, (v) => (state.filters.minutes = v)),
    group("Cushion", [["Any", 0], ["+10%", 0.1], ["+25%", 0.25]] as Array<[string, number]>, () => state.filters.cushion, (v) => (state.filters.cushion = v)),
    h("div", { class: "fgroup" }, h("span", { class: "flabel" }, "Game"), gameSel),
    h("button", { type: "button", class: "ghost", onclick: () => { clearGames(); state.filters = defaultFilters(); saveFilters(state.filters); clear(view); renderStreakDay(view, day, state); } }, "Reset filters"),
  );
  const draw = () => {
    clear(content);
    const ncaa = state.tab === "ncaa";
    cats.hidden = panel.hidden = shownNote.hidden = sortBar.hidden = ncaa;
    for (const t of tabs.children) t.setAttribute("aria-selected", String((t as HTMLElement).dataset.tab === state.tab));
    if (ncaa) {
      renderBlowoutPanel(content, day.date, state.blow?.tracked ?? null, state.blow?.history ?? null);
      return;
    }
    const f = state.filters;
    const inTab = day.picks.filter((p) => (state.tab === "multi" || p.sport === state.tab) && matchesSearch(p, searchQuery));
    const counts = new Map<string, number>();
    for (const p of inTab.filter((q) => passes(q, f))) counts.set(p.market, (counts.get(p.market) ?? 0) + 1);
    if (state.category && state.category !== "all" && !counts.has(state.category)) state.category = "all";
    const cat = state.category ?? "all";
    clear(cats);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    for (const [id, label, n] of [["all", "All", total], ...[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([m, n]) => [m, SHORT_LABEL[m] ?? MARKET_LABEL[m] ?? m, n] as const)] as Array<[string, string, number]>) {
      cats.append(h("button", { type: "button", class: "chip", "data-cat": id, "aria-selected": String(cat === id), onclick: () => { state.category = id; draw(); } }, `${label} ${n}`));
    }
    const list = inTab.filter((p) => passes(p, f) && (cat === "all" || p.market === cat));
    const mode = state.grading ?? "ours";
    const sorted = sortStreaks(list, state.sort ?? "streak", (p) => (p.hot ? hotChance(p) : mode === "linemate" ? linemateChance(p) : ourChance(p, state.models ?? new Map())));
    count.textContent = activeCount(f) ? `Filters (${activeCount(f)})` : "Filters";
    shownNote.textContent = activeCount(f) || cat !== "all" || searchQuery.trim() ? `Showing ${list.length} of ${inTab.length}` : "";
    if (list.length === 0) content.append(h("p", { class: "empty" }, inTab.length ? searchQuery.trim() ? `Nothing matches "${searchQuery.trim()}".` : "Nothing matches these filters." : "No streaks of 5+ with a Hard Rock price for this day yet."));
    for (const p of sorted) content.append(row(p, state, refreshBar));
  };
  for (const [id, label] of [...(sports.length > 1 ? [["multi", "Multi-sport"]] : []), ...sports.map((s) => [s, SPORT[s] ?? s.toUpperCase()]), ["ncaa", "NCAA"]] as Array<[string, string]>) {
    tabs.append(h("button", { type: "button", role: "tab", class: "chip", "data-tab": id, onclick: () => { state.tab = id; draw(); } }, label));
  }
  view.append(tabs);
  const legendFor = () => ((state.grading ?? "ours") === "ours" ? "Most likely, by our win-loss results (grey where we have no data)" : "Most likely, by Linemate's numbers");
  const legendText = h("span", {}, legendFor());
  const legend = h("div", { class: "heat-legend", "aria-label": "Colour key" }, h("span", {}, "Least likely"), h("i", { "aria-hidden": "true" }), legendText);
  const sortBar = h("div", { class: "chips sorts", role: "group", "aria-label": "Sort by" }, h("span", { class: "flabel" }, "Sort by"));
  for (const key of Object.keys(SORT_LABEL) as SortKey[]) {
    sortBar.append(h("button", { type: "button", class: "chip", "data-sort": key, "aria-pressed": String((state.sort ?? "streak") === key), onclick: () => { state.sort = key; for (const b of sortBar.querySelectorAll("button")) b.setAttribute("aria-pressed", String((b as HTMLElement).dataset.sort === key)); draw(); } }, SORT_LABEL[key]));
  }
  const modes = h("div", { class: "chips", role: "tablist", "aria-label": "Grading" });
  for (const [id, label] of [["ours", "Ours (our results)"], ["linemate", "Linemate (their data)"]] as const) {
    modes.append(h("button", { type: "button", role: "tab", class: "chip", "data-grading": id, "aria-selected": String((state.grading ?? "ours") === id), onclick: () => { state.grading = id; for (const b of modes.children) b.setAttribute("aria-selected", String((b as HTMLElement).dataset.grading === id)); legendText.textContent = legendFor(); draw(); } }, label));
  }
  const search = h("input", { type: "search", class: "pick-search", placeholder: "Search player, team, prop…", "aria-label": "Search props by player, team or prop", autocomplete: "off", autocapitalize: "off", spellcheck: false }) as HTMLInputElement;
  search.value = searchQuery;
  search.addEventListener("input", () => { searchQuery = search.value; draw(); });
  const gamesBar = isHot ? group("Games", [["3", 3], ["5", 5], ["10", 10], ["20", 20]] as Array<[string, number]>, () => state.filters.hotGames, (v) => { state.filters.hotGames = v; hotGames = v; }) : null;
  view.append(modes, legend, cats, ...(gamesBar ? [gamesBar] : []), sortBar, search, panel, shownNote, bar, content);
  draw();
  refreshBar();
}

export async function renderStreaks(view: HTMLElement, _ledger?: unknown, source: PicksSource = streakSource, blow: BlowoutSource = blowoutSource): Promise<void> {
  clear(view);
  const loadingNote = h("p", { class: "muted loading-note" }, "Loading today's picks…");
  view.append(loadingNote);
  let dates: string[];
  try {
    dates = (await source.loadIndex()).dates;
  } catch {
    dates = [];
  }
  if (dates.length === 0) {
    loadingNote.remove();
    view.append(h("p", { class: "empty" }, "No streaks yet. The first list appears after the next automatic run."));
    return;
  }
  const body = h("div", {});
  const loadBlow = async () => ({ tracked: await blow.load("tracked").catch(() => null), history: await blow.load("history").catch(() => null) });
  const loadModels = async () => {
    const rows = gradedRows(await loadHistory(source).catch(() => []));
    setGaps(gapStats(rows.flatMap((r): GapRow[] => (r.pick.seasonAvg == null || r.pick.price == null ? [] : [{ sport: r.pick.sport, line: r.pick.line, seasonAvg: r.pick.seasonAvg, price: r.pick.price, won: r.won }]))));
    return fit(rows);
  };
  const loadMinutes = async (): Promise<void> => { try { const r = await fetch(`${import.meta.env.BASE_URL}data/nba-minutes.json`); if (r.ok) { const j = (await r.json()) as { minutes: Record<string, number>; nhl?: Record<string, number> }; setMinutes(new Map(Object.entries(j.minutes)), new Map(Object.entries(j.nhl ?? {}))); } } catch { /* the filter then treats every NBA player as unknown */ } };
  const loadAvgs = async (): Promise<void> => { try { const r = await fetch(`${import.meta.env.BASE_URL}data/season-avgs.json`); if (r.ok) setSeasonAvgs((await r.json()) as Parameters<typeof setSeasonAvgs>[0]); } catch { /* rows just omit the season average */ } };
  // Everything the first draw needs loads at once, so a slow connection waits for the slowest file, not the sum of them all.
  const [, , , blowData, modelData] = await Promise.all([loadMinutes(), loadAvgs(), loadMatchupData(), loadBlow(), loadModels()]);
  loadingNote.remove();
  let state: StreakState = { chosen: new Map(), tab: "multi", filters: loadFilters(), blow: blowData, models: modelData, grading: "ours" };
  let shown = dates[dates.length - 1]!;
  let shownPicks: HandedPick[] = [];
  const load = async (date: string) => {
    if (date !== shown) state = { chosen: new Map(), tab: state.tab, category: state.category, filters: state.filters, ...(state.blow ? { blow: state.blow } : {}), ...(state.models ? { models: state.models } : {}), ...(state.grading ? { grading: state.grading } : {}), ...(state.sort ? { sort: state.sort } : {}) };
    shown = date;
    try {
      const day = await source.loadDay(date);
      const graded = await source.loadGrades(date).catch(() => null);
      state.results = new Map((graded?.grades ?? []).map((g) => [g.pickId, g]));
      shownPicks = day.picks;
      clear(body);
      renderStreakDay(body, day, state);
    } catch {
      clear(body);
      body.append(h("p", { class: "empty" }, `Could not load streaks for ${date}.`));
    }
  };
  const select = h("select", { "aria-label": "Pick a day", onchange: () => void load(select.value) }, ...[...dates].reverse().map((d) => h("option", { value: d }, d)));
  const status = h("span", { class: "muted", "aria-live": "polite" });
  const refresh = async () => {
    status.textContent = "Refreshing…";
    state.blow = await loadBlow();
    state.models = await loadModels();
    await load(select.value);
    status.textContent = `Updated ${new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`;
  };
  view.append(h("div", { class: "controls" }, select, h("button", { type: "button", class: "refresh", onclick: () => void refresh() }, "Refresh")), status, body);
  pullToRefresh(view, refresh);
  await load(shown);
  // Live tracking: while games are on, each prop row shows the player's number so far against the line.
  watchProps(view, () => shownPicks);
  watchInjuries(view, () => shownPicks);
}
