import type { DayGrades, GradedPick } from "../engine/types";
import type { UnderDay, UnderPick } from "../engine/unders";
import { clear, h } from "./dom";
import { hitRateLine, loadMatchupData, matchupLine } from "./matchup";
import { getJson } from "./picks";
import { odds } from "./streaks";
import { applyCached, showProp, watchProps } from "./live";
import { detailPanel, teamMark } from "./detail";
import type { HandedPick } from "../engine/types";

export interface UndersSource {
  index(): Promise<{ dates: string[] } | null>;
  day(date: string): Promise<UnderDay | null>;
  grades(date: string): Promise<DayGrades | null>;
}
export const undersSource: UndersSource = {
  index: () => getJson<{ dates: string[] }>("unders/index.json"),
  day: (date) => getJson<UnderDay>(`unders/${date}.json`),
  grades: (date) => getJson<DayGrades>(`under-grades/${date}.json`),
};

const STAT: Record<UnderPick["market"], string> = {
  sog: "shots on goal", points: "points", assists: "assists", rebounds: "rebounds", threes: "threes",
  pr: "points + rebounds", pa: "points + assists", ra: "rebounds + assists", pra: "points + rebounds + assists",
  passYds: "passing yards", rushYds: "rushing yards", recYds: "receiving yards", receptions: "catches", rushRecYds: "rushing + receiving yards",
};

export interface UnderRecord { won: number; lost: number; push: number; units: number }
export function underRecord(pairs: Array<{ pick: UnderPick; grade: GradedPick | undefined }>): UnderRecord {
  const r: UnderRecord = { won: 0, lost: 0, push: 0, units: 0 };
  for (const { grade } of pairs) {
    if (!grade) continue;
    if (grade.outcome === "win") r.won++;
    else if (grade.outcome === "loss") r.lost++;
    else r.push++;
    r.units += grade.profitAtLimit ?? 0;
  }
  return r;
}
const recordText = (label: string, r: UnderRecord): string =>
  `${label}: ${r.won}-${r.lost}${r.push ? `-${r.push}` : ""}, ${r.units >= 0 ? "+" : ""}${r.units.toFixed(2)} units`;

function row(p: UnderPick, grade: GradedPick | undefined, now: Date): HTMLElement {
  const open = Date.parse(p.gameStart) > now.getTime();
  const facts = [
    p.underStreak ? `under ${p.line} in ${p.underStreak} straight` : "",
    p.overStreak ? `over ${p.line} in ${p.overStreak} straight` : "",
  ].filter(Boolean).join(" · ");
  const asPick = p as unknown as HandedPick;
  const el = h("article", { class: "streak", "data-pick-id": p.id },
    h("div", { class: "s-pick" }),
    h("div", { class: "s-main" },
      h("strong", {}, `${(p.sport ?? "nhl").toUpperCase()} · ${p.player} under ${p.line} ${STAT[p.market]}`),
      h("div", { class: "muted" }, `${p.teamName ?? p.team} vs ${p.opponent} · ${new Date(p.gameStart).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${facts ? ` · ${facts}` : ""}`),
      matchupLine(p),
      hitRateLine(p),
      p.aboveAvg ? h("div", { class: "signals" }, "Line above his season average") : null,
      grade ? h("div", { class: "signals" }, `${grade.outcome === "win" ? "Hit" : grade.outcome === "loss" ? "Missed" : "Push"}: ${grade.actual}`) : null),
    h("div", { class: "s-side" }, teamMark(p.sport ?? "nhl", p.team, p.teamName), h("span", { class: "s-odds" }, odds(p.price)),
      open && p.url ? h("a", { class: "hr-leg", href: p.url, target: "_blank", rel: "noopener" }, "Hard Rock") : null),
    h("div", { class: "s-live", hidden: true }),
  );
  const dp = { sport: p.sport ?? "nhl", market: p.market, player: p.player, line: p.line, side: "under" } as Parameters<typeof detailPanel>[0];
  const more = detailPanel(dp);
  if (more) el.append(h("div", { class: "s-detail" }, more.panel));
  // Every under carries a tracker: the player's number so far against the line, or the final number once graded.
  if (!grade) applyCached(el, asPick);
  else showProp(el, asPick, { status: { state: "post", detail: "Final", frac: 1 }, stat: () => grade.actual });
  return el;
}

export async function renderUnders(view: HTMLElement, _ledger?: unknown, source: UndersSource = undersSource, now = new Date(), date?: string, sport = "all"): Promise<void> {
  clear(view);
  await loadMatchupData();
  const dates = [...((await source.index().catch(() => null))?.dates ?? [])].sort().reverse();
  const all: Array<{ pick: UnderPick; grade: GradedPick | undefined; date: string }> = [];
  for (const d of dates) {
    const [day, grades] = await Promise.all([source.day(d).catch(() => null), source.grades(d).catch(() => null)]);
    const byId = new Map((grades?.grades ?? []).map((g) => [g.pickId, g]));
    for (const pick of day?.picks ?? []) all.push({ pick, grade: byId.get(pick.id), date: d });
  }
  view.append(h("h2", {}, "Unders"),
    h("p", { class: "muted" }, "A separate test list, not part of the Daily 3, priced at Hard Rock. NHL: unders on 3+ shots on goal, 2+ points and 2+ assists, with lines above the player's season average listed first. NBA and NFL: unders only on lines above the player's season average (NFL yards and catches). Expect to lose often."));
  if (all.length === 0) {
    view.append(h("p", { class: "empty" }, "No unders listed yet."));
    return;
  }
  const sportOf = (x: { pick: UnderPick }): string => x.pick.sport ?? "nhl";
  view.append(h("p", { class: "d3-record" }, recordText("All", underRecord(all)), h("br", {}),
    recordText("NHL", underRecord(all.filter((x) => sportOf(x) === "nhl"))), h("br", {}),
    recordText("NHL above season average", underRecord(all.filter((x) => sportOf(x) === "nhl" && x.pick.aboveAvg))), h("br", {}),
    recordText("NBA", underRecord(all.filter((x) => sportOf(x) === "nba"))), h("br", {}),
    recordText("NFL", underRecord(all.filter((x) => sportOf(x) === "nfl")))));
  const shown = date && dates.includes(date) ? date : dates[0]!;
  const again = (): void => void renderUnders(view, _ledger, source, now, pickDay.value, pickSport.value);
  const pickDay = h("select", { "aria-label": "Pick a day", class: "d3-sport d3-date", onchange: again },
    ...dates.map((d) => h("option", { value: d, selected: d === shown }, d)));
  const pickSport = h("select", { "aria-label": "Pick a sport", class: "d3-sport", onchange: again },
    ...[["all", "All sports"], ["nhl", "NHL"], ["nba", "NBA"], ["nfl", "NFL"]].map(([v, l]) => h("option", { value: v!, selected: v === sport }, l!)));
  const SPORT_ORDER: Record<string, number> = { nhl: 0, nba: 1, nfl: 2 };
  const day = all.filter((x) => x.date === shown && (sport === "all" || sportOf(x) === sport))
    .sort((a, b) => (SPORT_ORDER[sportOf(a)] ?? 9) - (SPORT_ORDER[sportOf(b)] ?? 9)
      || Number(!!b.pick.aboveAvg) - Number(!!a.pick.aboveAvg)
      || Date.parse(a.pick.gameStart) - Date.parse(b.pick.gameStart)
      || a.pick.player.localeCompare(b.pick.player));
  view.append(h("div", { class: "d3-picks" }, pickDay, pickSport),
    h("p", { class: "muted" }, `${day.length} under${day.length === 1 ? "" : "s"} on ${shown}`),
    ...day.map((x) => row(x.pick, x.grade, now)));
  watchProps(view, () => day.filter((x) => !x.grade).map((x) => x.pick as unknown as HandedPick));
}
