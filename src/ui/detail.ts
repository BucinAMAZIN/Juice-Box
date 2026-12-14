/**
 * The expandable part of a pick card: his season average against what the over needs, how picks at that gap
 * have done, and his last games against the line with a 3 / 5 / 10 / 20 game switch. Display only.
 */
import { GAP_LABELS, gapIndex, gapOf } from "../engine/gap";
import { teamColor, tint } from "../engine/teamcolors";
import { gameMarks, lastN, seriesOf, WINDOWS } from "../engine/gamelog";
import { minutesTrend, watchSigns } from "../engine/watch";
import type { HandedPick } from "../engine/types";

/** A streak pick (over) or an under pick. */
export type DetailPick = Pick<HandedPick, "sport" | "market" | "player" | "line"> & { side?: string };
import { weatherFlag, weatherFor } from "../engine/weather";
import { h } from "./dom";
import { allowedRows, ordinal } from "./matchup";
import { gapsFor, recentFor, weatherFile } from "./recent";
import { seasonAvgOf } from "./seasonavg";

const KEY = "juicebox.chart.window";
const remembered = (): number => { try { const n = Number(localStorage.getItem(KEY)); return (WINDOWS as readonly number[]).includes(n) ? n : 10; } catch { return 10; } };

/** The bars. Green is a game that cleared the line, red is one that did not. Under picks flip that. */
/** Feed codes that ESPN spells differently (Linemate and the NBA/NHL feeds say SAS, NJD, TBL...; ESPN says sa, nj, tb). */
const ESPN_CODE: Record<string, Record<string, string>> = {
  nba: { GSW: "gs", NOP: "no", NYK: "ny", SAS: "sa", UTA: "utah", WAS: "wsh" },
  nhl: { LAK: "la", NJD: "nj", SJS: "sj", TBL: "tb", UTA: "utah", WAS: "wsh" },
  nfl: { LA: "lar", NOP: "no", WAS: "wsh" },
};
/** Sports ESPN hosts team logos for, by short code. */
const LOGO_SPORTS = new Set(["nba", "nhl", "nfl", "mlb", "wnba"]);
/** Where a team's logo lives. ESPN's own image host, keyed by ESPN's short code. */
export const teamLogo = (sport: string, code: string): string =>
  `https://a.espncdn.com/i/teamlogos/${sport}/500/${ESPN_CODE[sport]?.[code.toUpperCase()] ?? code.toLowerCase()}.png`;

/** A small team-code badge: what a card shows when there is no logo to load. */
const codeBadge = (code: string): HTMLElement => h("span", { class: "team-code" }, code.toUpperCase().slice(0, 4));

/**
 * The player's team logo for the top-right corner of a pick card. If the logo cannot be loaded (or the sport has
 * none), the team's short code shows in a badge instead, so a card never carries a broken picture. Display only.
 */
export function teamMark(sport: string | undefined, team: string | undefined, name?: string): HTMLElement | null {
  if (!team) return null;
  const s = (sport ?? "").toLowerCase();
  const box = h("div", { class: "team-mark", title: name ?? team });
  if (!LOGO_SPORTS.has(s)) { box.append(codeBadge(team)); return box; }
  box.append(h("img", { class: "team-logo", src: teamLogo(s, team), alt: name ?? team, loading: "lazy", decoding: "async",
    onerror: (e: Event) => (e.target as HTMLElement).replaceWith(codeBadge(team)) }));
  return box;
}

export function chartEl(vals: number[], need: number, avg: number | null, under: boolean, small = false, marks: Array<{ old: boolean; team?: string; other?: string; sport?: string }> = []): HTMLElement {
  const top = Math.max(...vals, need, avg ?? 0, 1) * 1.15;
  const box = h("div", { class: small ? "gc small" : "gc", role: "img", "aria-label": `Last ${vals.length} games: ${vals.join(", ")}` });
  const bars = h("div", { class: "gc-bars" });
  vals.forEach((v, i) => {
    const hit = under ? v < need : v >= need;
    const m = marks[i];
    const color = m?.team && m.sport ? teamColor(m.sport, m.team) : undefined;
    const logo = m?.other && m.sport ? h("img", { class: "gc-logo", src: teamLogo(m.sport, m.other), alt: m.other, loading: "lazy", onerror: (e: Event) => (e.target as HTMLElement).remove() }) : null;
    // Team color when we know the team: solid = cleared the line, striped = missed, lighter = last season. Otherwise green and red.
    let style = `height:${Math.max(3, Math.round((v / top) * 100))}%`;
    if (color) {
      const fill = m!.old ? tint(color, 0.5) : color;
      style += hit ? `;background:${fill}` : `;background:repeating-linear-gradient(135deg,${tint(color, m!.old ? 0.3 : 0.4)} 0 4px,#fff 4px 8px);border-style:dashed`;
    }
    bars.append(h("div", { class: "gc-col" }, small ? null : h("span", { class: "gc-n" }, String(v)), h("div", { class: `${color ? "gc-bar" : hit ? "gc-bar hit" : "gc-bar miss"}`, style }), logo));
  });
  box.append(bars);
  if (marks.some((m) => m.other)) box.classList.add("logos");
  if (marks.some((m) => m.team && m.sport && teamColor(m.sport, m.team))) box.classList.add("tc");
  if (!small) {
    box.append(h("div", { class: "gc-line need", style: `bottom:${(need / top) * 100}%` }));
    if (avg != null) box.append(h("div", { class: "gc-line avg", style: `bottom:${(avg / top) * 100}%` }));
    const oldN = marks.filter((m) => m.old).length;
    if (oldN > 0 && oldN < vals.length) {
      box.classList.add("seasons");
      box.append(h("div", { class: "gc-split", style: `left:${(oldN / vals.length) * 100}%` }, h("span", { class: "l" }, "LAST SEASON"), h("span", { class: "r" }, "THIS SEASON")));
    }
  }
  return box;
}

/** Kickoff weather for an NFL game: rain chance, temperature and wind, or a note that the game is indoors. */
function weatherBlock(p: DetailPick & { team?: string; opponent?: string; home?: boolean; gameStart?: string }): HTMLElement | null {
  if (p.sport !== "nfl" || !p.team || !p.opponent || !p.gameStart) return null;
  const w = weatherFor(weatherFile(), p.home ? p.team : p.opponent, p.gameStart);
  if (!w) return null;
  if (w.roof === "dome") return h("div", { class: "wx" }, h("div", { class: "wx-top" }, h("strong", {}, "Weather")), h("div", { class: "muted" }, "Indoors: dome, so weather does not matter."));
  if (w.tempF == null && w.precip == null && w.windMph == null) return null;
  const tile = (value: string, label: string, hot = false) => h("div", { class: hot ? "wx-tile hot" : "wx-tile" }, h("span", {}, value), h("small", {}, label));
  const flag = weatherFlag(w);
  return h("div", { class: "wx" }, h("div", { class: "wx-top" }, h("strong", {}, "Weather at kickoff"), flag ? h("span", { class: "wx-flag" }, flag) : null),
    h("div", { class: "wx-tiles" }, w.precip != null ? tile(`${w.precip}%`, "rain", w.precip >= 50) : null, w.tempF != null ? tile(`${w.tempF}°F`, "temp", w.tempF <= 32) : null, w.windMph != null ? tile(`${w.windMph} mph`, w.gustMph != null && w.gustMph > w.windMph ? `gusts ${w.gustMph}` : "wind", (w.gustMph ?? w.windMph) >= 20 || w.windMph >= 15) : null),
    w.roof === "retractable" ? h("div", { class: "muted gap-note" }, "Retractable roof: it may be closed, in which case the weather does not apply.") : null);
}

/** What the opponent allows per game in each stat, with its rank, the prop's own stat highlighted. */
function rankBlock(p: DetailPick & { opponent?: string }): HTMLElement | null {
  if (p.sport !== "nfl" || !p.opponent) return null;
  const rows = allowedRows({ sport: p.sport, opponent: p.opponent });
  if (rows.length === 0) return null;
  const mine = p.market === "rushRecYds" ? ["rushYds", "recYds"] : [p.market];
  return h("div", { class: "rk" }, h("strong", {}, `${p.opponent} defense allows per game`),
    ...rows.map((r) => h("div", { class: mine.includes(r.market) ? "rk-row on" : "rk-row" }, h("span", {}, r.label), h("span", {}, `${r.value}`), h("span", { class: "rk-rank" }, `${ordinal(r.rank)} most of ${r.of}`))));
}

function gapBlock(p: DetailPick, season: number | null): HTMLElement | null {
  if (season == null || p.side === "under") return null;
  const need = p.line + 0.5;
  const g = gapOf(p.line, season);
  const idx = gapIndex(g);
  const stat = gapsFor(p.sport)?.[idx];
  const strip = h("div", { class: "gap-strip" }, ...GAP_LABELS.map((l, i) => h("span", { class: `gap-seg g${i}${i === idx ? " on" : ""}` }, h("small", {}, l))));
  const words = stat && stat.n >= 10
    ? `In past ${p.sport.toUpperCase()} picks at this gap: hit ${Math.round((100 * stat.hits) / stat.n)}% when the price needed ${Math.round(100 * stat.need)}% (${stat.n} picks).`
    : `Not enough graded ${p.sport.toUpperCase()} picks at this gap yet to say how they do.`;
  return h("div", { class: "gap" }, h("div", { class: "gap-top" }, h("span", {}, `Season avg ${season} vs line ${need}+`), h("strong", {}, `Gap ${g >= 0 ? "+" : ""}${Math.round(g * 100)}%`)), strip, h("div", { class: "muted gap-note" }, words));
}

/** Minutes per game under the chart. The last 3 turn amber when they dropped 10%+ below the games before them. */
function drawStrip(box: HTMLElement, games: Array<{ min: number }>, label: string): void {
  const mins = games.map((g) => g.min);
  const base = mins.length >= 6 ? mins.slice(0, -3).reduce((a, b) => a + b, 0) / (mins.length - 3) : null;
  const top = Math.max(...mins, 1);
  const t = minutesTrend(games as never);
  const drop = !!t && t.recent < t.before * 0.9;
  const bars = h("div", { class: "ms-bars" });
  mins.forEach((m, i) => {
    const low = drop && base != null && i >= mins.length - 3 && m < base * 0.9;
    bars.append(h("div", { class: "ms-col" }, h("span", { class: "ms-n" }, String(Math.round(m))), h("div", { class: low ? "ms-bar low" : "ms-bar", style: `height:${Math.max(4, Math.round((m / top) * 100))}%` })));
  });
  box.replaceChildren(h("div", { class: "ms-label" }, `${label}, per game`), bars, h("div", { class: drop ? "ms-note low" : "ms-note" }, drop ? `Minutes down ${Math.round((1 - t!.recent / t!.before) * 100)}% over the last 3 games (${Math.round(t!.before)} to ${Math.round(t!.recent)}).` : "Steady. Amber bars mean the last 3 games dropped 10%+."));
}

function chartBlock(p: DetailPick): HTMLElement | null {
  const games = recentFor(p.player, p.sport);
  const series = games ? seriesOf(games, p.market) : null;
  if (!series || series.length === 0) return null;
  const under = p.side === "under";
  const need = under ? p.line : p.line + 0.5; // over: needs line+0.5 or more; under: stays below the line
  const season = seasonAvgOf(p as HandedPick);
  let win = remembered();
  const holder = h("div", {});
  const note = h("div", { class: "muted gap-note" });
  const strip = h("div", { class: "mstrip" });
  const switchEl = h("div", { class: "gc-switch", role: "group", "aria-label": "How many games" }, h("small", {}, "GAMES"));
  const draw = () => {
    const vals = lastN(series, win);
    const shown = lastN(games!, win);
    const marks = gameMarks(shown, p.sport).map((m) => ({ ...m, sport: p.sport }));
    holder.replaceChildren(chartEl(vals, need, season, under, false, marks));
    if (p.sport !== "nfl" && shown.every((g) => g.min > 0)) { strip.hidden = false; drawStrip(strip, shown, p.sport === "nhl" ? "TIME ON ICE" : "MINUTES"); } else strip.hidden = true;
    const extra = `${marks.some((m) => m.team && teamColor(p.sport, m.team)) ? " Solid bar = cleared the line, striped = missed." : ""}${marks.some((m) => m.old) ? " Lighter bars are last season." : ""}${marks.some((m) => m.other) ? " A logo means he played for that team then." : ""}`;
    const avgWord = marks.some((m) => m.team && teamColor(p.sport, m.team)) ? "purple" : "orange";
    note.textContent = (vals.length < win ? `Only ${series.length} games on file, so ${vals.length} bars. Dashed = line, ${avgWord} = season average.` : `Oldest to newest. Dashed = line, ${avgWord} = season average.`) + extra;
    for (const b of switchEl.querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number((b as HTMLElement).dataset.n) === win));
  };
  for (const n of WINDOWS) switchEl.append(h("button", { type: "button", class: "chip", "data-n": String(n), onclick: () => { win = n; try { localStorage.setItem(KEY, String(n)); window.dispatchEvent(new Event("jb-changed")); } catch { /* the choice is just not remembered */ } draw(); } }, String(n)));
  draw();
  return h("div", { class: "gc-wrap" }, switchEl, holder, note, strip);
}

/** The details for a pick, always open, or null when there is nothing to show for this pick. */
export function detailPanel(p: DetailPick): { panel: HTMLElement } | null {
  const season = seasonAvgOf(p as HandedPick);
  const blocks = [weatherBlock(p as never), rankBlock(p as never), gapBlock(p, season), chartBlock(p)].filter((b): b is HTMLElement => b != null);
  return blocks.length === 0 ? null : { panel: h("div", { class: "detail" }, ...blocks) };
}
