import { loadInjuries } from "../data/injuries";
import { type Injury, USAGE_MARKETS, USAGE_NOTE, injuryLevel, injuryText, isStar } from "../engine/injury";
import { recentFor } from "./recent";
import { lookupByName } from "../data/names";
import { normalizeTeam } from "../data/linemate";
import { teamLogo } from "./detail";
import { h } from "./dom";
import type { HandedPick } from "../engine/types";

/** The last injury list per game, so rows rebuilt by a filter change keep their tag. */
const byGame = new Map<string, Map<string, Injury>>();

function injuryFor(p: HandedPick): Injury | undefined {
  const list = byGame.get(`${p.sport}|${p.gameId}`);
  return list ? lookupByName(list, p.player) : undefined;
}

/** Everyone in this prop's game who is out or doubtful, his team first, then the other team. */
export function gameInjuries(p: HandedPick): { mine: Injury[]; other: Injury[] } {
  const list = byGame.get(`${p.sport}|${p.gameId}`);
  const mine: Injury[] = [];
  const other: Injury[] = [];
  if (list) for (const inj of list.values()) {
    if (!injuryLevel(inj.status) || !inj.name) continue;
    (inj.team && normalizeTeam(inj.team) === p.team ? mine : other).push(inj);
  }
  const rank = (i: Injury) => (injuryLevel(i.status) === "out" ? 0 : 1);
  const order = (a: Injury, b: Injury) => rank(a) - rank(b) || (a.name ?? "").localeCompare(b.name ?? "");
  return { mine: mine.sort(order), other: other.sort(order) };
}

/** The "Injuries in this game" strip under the Hard Rock bar: a count badge, tap to open both teams' lists. Hidden when nobody is hurt. */
function injuryStrip(row: HTMLElement, p: HandedPick): void {
  const old = row.querySelector<HTMLDetailsElement>("details.inj-strip");
  const { mine, other } = gameInjuries(p);
  const all = [...mine, ...other];
  if (!all.length) { old?.remove(); return; }
  const outs = all.filter((i) => injuryLevel(i.status) === "out").length;
  // A star teammate who is OUT may free up usage for this prop (NBA points, rebounds and assists only).
  const helps = (i: Injury): boolean => p.sport === "nba" && USAGE_MARKETS.has(p.market) && injuryLevel(i.status) === "out" && !!i.name && normalizeTeam(i.team ?? "") === p.team && isStar(recentFor(i.name, "nba"));
  const helper = mine.filter(helps);
  const group = (label: string, code: string, list: Injury[]) => list.length ? [h("div", { class: "inj-team" }, h("img", { class: "inj-logo", src: teamLogo(p.sport, code), alt: "", loading: "lazy", onerror: (e: Event) => (e.target as HTMLElement).remove() }), label), h("div", { class: "inj-list" }, ...list.map((i) => h("span", { class: `s-inj inj-${injuryLevel(i.status)}${helps(i) ? " inj-help" : ""}` }, `${helps(i) ? "↑ " : ""}${i.name} · ${i.status}${i.reason ? ` · ${i.reason}` : ""}`)))] : [];
  const otherCode = other.map((i) => i.team && normalizeTeam(i.team)).find(Boolean) || p.opponent;
  const strip = h("details", { class: "inj-strip" },
    h("summary", {}, h("span", { class: `inj-count ${outs ? "has-out" : "flag"}` }, outs ? `${outs} OUT` : "!"), h("span", {}, `Injuries in this game · ${all.length}`), ...(helper.length ? [h("span", { class: "inj-may" }, "↑ may help")] : [])),
    h("div", { class: "inj-body" }, ...group(p.teamName ?? p.team, p.team, mine), ...group(String(otherCode), String(otherCode), other), ...(helper.length ? [h("div", { class: "inj-note" }, `↑ ${helper.map((i) => i.name).join(", ")} ${helper.length > 1 ? "are" : "is"} out. ${USAGE_NOTE}`)] : [])),
  ) as HTMLDetailsElement;
  if (old) { strip.open = old.open; old.replaceWith(strip); return; }
  const anchor = row.querySelector(".hr-bar");
  if (anchor) anchor.after(strip); else row.querySelector(".s-live")?.before(strip);
}

/** Tag a prop row if its player is listed hurt: red OUT, or a ! with the status and reason. */
export function applyInjury(row: HTMLElement, p: HandedPick): void {
  row.querySelector(":scope > .s-main > .s-inj")?.remove();
  row.classList.remove("is-out");
  injuryStrip(row, p);
  const inj = injuryFor(p);
  const level = inj ? injuryLevel(inj.status) : null;
  if (!inj || !level) return;
  const tag = document.createElement("span");
  tag.className = `s-inj inj-${level}`;
  tag.textContent = injuryText(inj);
  row.querySelector(".s-main")?.append(tag);
  if (level === "out") row.classList.add("is-out");
}

/** Fetch each NBA and NFL game's injury list now and every five minutes, and tag the rows. */
export function watchInjuries(root: HTMLElement, picks: () => HandedPick[], load: typeof loadInjuries = loadInjuries): () => void {
  let stopped = false;
  const tick = async (): Promise<void> => {
    if (stopped || !root.isConnected) { stop(); return; }
    if (typeof document !== "undefined" && document.hidden) return;
    const shown = picks();
    const games = new Set(shown.filter((p) => p.sport === "nba" || p.sport === "nfl").map((p) => `${p.sport}|${p.gameId}`));
    await Promise.all([...games].map(async (k) => {
      const [sport, id] = k.split("|") as ["nba" | "nfl", string];
      try { byGame.set(k, await load(sport, Number(id))); } catch { /* keep the last list */ }
    }));
    for (const p of shown) {
      const row = root.querySelector<HTMLElement>(`[data-pick-id="${p.id.replace(/"/g, "\\\"")}"]`);
      if (row) applyInjury(row, p);
    }
  };
  const timer = setInterval(() => void tick(), 300_000);
  const stop = () => { stopped = true; clearInterval(timer); };
  void tick();
  return stop;
}
