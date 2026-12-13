/**
 * The expandable part of a pick card: his season average against what the over needs, how picks at that gap
 * have done, and his last games against the line with a 3 / 5 / 10 / 20 game switch. Display only.
 */
import { GAP_LABELS, gapIndex, gapOf } from "../engine/gap";
import { lastN, seriesOf, WINDOWS } from "../engine/gamelog";
import { minutesTrend, watchSigns } from "../engine/watch";
import type { HandedPick } from "../engine/types";

/** A streak pick (over) or an under pick. */
export type DetailPick = Pick<HandedPick, "sport" | "market" | "player" | "line"> & { side?: string };
import { h } from "./dom";
import { gapsFor, recentFor } from "./recent";
import { seasonAvgOf } from "./seasonavg";

const KEY = "juicebox.chart.window";
const remembered = (): number => { try { const n = Number(localStorage.getItem(KEY)); return (WINDOWS as readonly number[]).includes(n) ? n : 10; } catch { return 10; } };

/** The bars. Green is a game that cleared the line, red is one that did not. Under picks flip that. */
export function chartEl(vals: number[], need: number, avg: number | null, under: boolean, small = false): HTMLElement {
  const top = Math.max(...vals, need, avg ?? 0, 1) * 1.15;
  const box = h("div", { class: small ? "gc small" : "gc", role: "img", "aria-label": `Last ${vals.length} games: ${vals.join(", ")}` });
  const bars = h("div", { class: "gc-bars" });
  for (const v of vals) {
    const hit = under ? v < need : v >= need;
    bars.append(h("div", { class: "gc-col" }, small ? null : h("span", { class: "gc-n" }, String(v)), h("div", { class: hit ? "gc-bar hit" : "gc-bar miss", style: `height:${Math.max(3, Math.round((v / top) * 100))}%` })));
  }
  box.append(bars);
  if (!small) {
    box.append(h("div", { class: "gc-line need", style: `bottom:${(need / top) * 100}%` }));
    if (avg != null) box.append(h("div", { class: "gc-line avg", style: `bottom:${(avg / top) * 100}%` }));
  }
  return box;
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
function drawStrip(box: HTMLElement, games: Array<{ min: number }>): void {
  const mins = games.map((g) => g.min);
  const base = mins.length >= 6 ? mins.slice(0, -3).reduce((a, b) => a + b, 0) / (mins.length - 3) : null;
  const top = Math.max(...mins, 1);
  const bars = h("div", { class: "ms-bars" });
  mins.forEach((m, i) => {
    const low = base != null && i >= mins.length - 3 && m < base * 0.9;
    bars.append(h("div", { class: "ms-col" }, h("span", { class: "ms-n" }, String(Math.round(m))), h("div", { class: low ? "ms-bar low" : "ms-bar", style: `height:${Math.max(4, Math.round((m / top) * 100))}%` })));
  });
  const t = minutesTrend(games as never);
  const drop = t && t.recent < t.before * 0.9;
  box.replaceChildren(h("div", { class: "ms-label" }, "MINUTES, per game"), bars, h("div", { class: drop ? "ms-note low" : "ms-note" }, drop ? `Minutes down ${Math.round((1 - t!.recent / t!.before) * 100)}% over the last 3 games (${Math.round(t!.before)} to ${Math.round(t!.recent)}).` : "Steady. Amber bars mean the last 3 games dropped 10%+."));
}

function chartBlock(p: DetailPick): HTMLElement | null {
  const games = recentFor(p.player);
  const series = games && p.sport === "nba" ? seriesOf(games, p.market) : null;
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
    holder.replaceChildren(chartEl(vals, need, season, under));
    drawStrip(strip, lastN(games!, win));
    note.textContent = vals.length < win ? `Only ${series.length} games on file, so ${vals.length} bars. Dashed = line, orange = season average.` : "Oldest to newest. Dashed = line, orange = season average.";
    for (const b of switchEl.querySelectorAll("button")) b.setAttribute("aria-pressed", String(Number((b as HTMLElement).dataset.n) === win));
  };
  for (const n of WINDOWS) switchEl.append(h("button", { type: "button", class: "chip", "data-n": String(n), onclick: () => { win = n; try { localStorage.setItem(KEY, String(n)); } catch { /* the choice is just not remembered */ } draw(); } }, String(n)));
  draw();
  return h("div", { class: "gc-wrap" }, switchEl, holder, note, strip);
}

/** The details for a pick, always open, or null when there is nothing to show for this pick. */
export function detailPanel(p: DetailPick): { panel: HTMLElement } | null {
  const season = seasonAvgOf(p as HandedPick);
  const blocks = [gapBlock(p, season), chartBlock(p)].filter((b): b is HTMLElement => b != null);
  return blocks.length === 0 ? null : { panel: h("div", { class: "detail" }, ...blocks) };
}
