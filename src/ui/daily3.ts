import { hardRockUrl } from "../data/hardrock";
import { DAILY3_SPORTS, daySport, parlayOdds, settleDaily3, sharesGame, type Daily3Day, type Daily3Sport, type Daily3File, type Daily3Result } from "../engine/daily3";
import type { DayGrades, GradedPick, HandedPick } from "../engine/types";
import { clear, h } from "./dom";
import { applyInjury, watchInjuries } from "./injuries";
import { applyCached, showProp, watchProps } from "./live";
import { detailPanel, teamMark } from "./detail";
import { hitRateLine, loadMatchupData, matchupLine } from "./matchup";
import { getJson } from "./picks";
import { sticker, splitBar } from "./stickers";
import { odds, propText, propTitle } from "./streaks";

export interface Daily3Source {
  load(): Promise<Daily3File | null>;
  grades(date: string): Promise<DayGrades | null>;
}
export const daily3Source: Daily3Source = {
  load: () => getJson<Daily3File>("daily3.json"),
  grades: (date) => getJson<DayGrades>(`streak-grades/${date}.json`),
};
/** The test Daily 3 picked by season average against the line: its own file, graded like the live one. */
export const daily3TestSource: Daily3Source = {
  load: () => getJson<Daily3File>("daily3-matchup.json"),
  // Streak legs grade with the streak list; legs from the wider NHL pool have their own grades file.
  grades: async (date) => {
    const [streak, wide] = await Promise.all([getJson<DayGrades>(`streak-grades/${date}.json`), getJson<DayGrades>(`test-leg-grades/${date}.json`).catch(() => null)]);
    if (!wide) return streak;
    if (!streak) return wide;
    return { ...streak, grades: [...streak.grades, ...wide.grades] };
  },
};
export type Daily3Kind = "live" | "test";
const TEST_ABOUT = "A test beside the live Daily 3, tracked and graded but changing nothing there. Legs are picked by the numbers: the player's season average has to be at least 35% above what the leg needs, the biggest cushion goes first, then the opponent that allows the most of that stat, then the streak. NBA legs come from the streak list; NHL legs come from every Hard Rock NHL 1+ shot and 1+ point line tonight (from Dec 14), so more hockey tickets can build. Same limits as the live ticket: legs priced -250 to -550, NBA players averaging 28+ minutes, NHL shots only at 1+, injury lists checked, and the ticket must pay +100 or more, except NHL test tickets, which have no minimum (from Dec 14), and NBA test tickets, which need only pay -115 or better (from Dec 20). Expect to lose often.";

const WORD: Record<Daily3Result["state"], string> = { pending: "Waiting", win: "Won", loss: "Lost", void: "Void" };

function leg(p: HandedPick, grade: GradedPick | undefined, now: Date): HTMLElement {
  const url = p.sid ? hardRockUrl([p.sid]) : "";
  const open = Date.parse(p.gameStart) > now.getTime();
  const row = h("article", { class: "streak", "data-pick-id": p.id },
    h("div", { class: "s-pick" }),
    h("div", { class: "s-main" }, ...propTitle(p),
      h("div", { class: "muted" }, `${p.teamName ?? p.team} vs ${p.opponent} · ${new Date(p.gameStart).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${p.streak ? ` · streak ${p.streak}` : ""}`),
      matchupLine(p),
      hitRateLine(p),
      grade ? h("div", { class: "signals" }, `${grade.outcome === "win" ? "Hit" : grade.outcome === "loss" ? "Missed" : "Push"}: ${grade.actual}`) : null),
    // Top right: the player's team logo. Open and listed, the price lives in a long Hard Rock bar under the prop;
    // otherwise a plain price box sits under the logo.
    h("div", { class: "s-side" }, teamMark(p.sport, p.team, p.teamName), open && url ? null : h("span", { class: "s-odds" }, odds(p.price ?? 0))),
    ...(open && url ? [h("a", { class: "hr-bar", href: url, target: "_blank", rel: "noopener", "aria-label": `Open ${propText(p)} at Hard Rock, ${odds(p.price ?? 0)}` }, h("span", { class: "hr-bar-name" }, "HARD ROCK"), h("span", { class: "hr-bar-price" }, odds(p.price ?? 0)))] : []),
    h("div", { class: "s-live", hidden: true }),
  );
  const more = detailPanel(p);
  if (more) row.append(h("div", { class: "s-detail" }, more.panel));
  if (!grade) { applyCached(row, p); applyInjury(row, p); }
  // A settled leg keeps its progress bar: the final number against what the prop needed.
  else showProp(row, p, { status: { state: "post", detail: "Final", frac: 1 }, stat: () => grade.actual });
  return row;
}

/** Record tiles for the days graded so far: units, record, return on stake and the last ten days. One unit is staked each day. */
function recordTiles(results: Daily3Result[], _noun: string): HTMLElement {
  const graded = results.filter((r) => r.state === "win" || r.state === "loss");
  const won = graded.filter((r) => r.state === "win").length;
  const lost = graded.length - won;
  const voided = results.filter((r) => r.state === "void").length;
  const units = graded.reduce((sum, r) => sum + r.units, 0);
  const sign = (n: number, d = 2) => `${n >= 0 ? "+" : ""}${n.toFixed(d)}`;
  // results arrive newest first, so the first ten graded ones are the last ten days
  const last = graded.slice(0, 10);
  const lw = last.filter((r) => r.state === "win").length;
  const lu = last.reduce((sum, r) => sum + r.units, 0);
  return h("div", { class: "d3-record" },
    h("div", { class: "mp-stickers" },
      sticker("profit", "Units", `${sign(units)}u`, "1 unit staked a day"),
      sticker("record", "Record", `${won}–${lost}${voided ? `–${voided}` : ""}`, graded.length ? `${Math.round((won / graded.length) * 100)}% of days cashed` : "no finished days yet"),
      sticker("roi", "ROI", graded.length ? `${sign((units / graded.length) * 100, 0)}%` : "–", "return on stake"),
      sticker("units", "Last 10", last.length ? `${lw}–${last.length - lw}` : "–", last.length ? `${sign(lu)}u over ${last.length} days` : "no finished days yet")),
    splitBar(won, lost, "Won", "Lost"));
}

const KEY = "juicebox.daily3.sport";
const remembered = (): Daily3Sport => {
  try { const v = localStorage.getItem(KEY); return DAILY3_SPORTS.some(([id]) => id === v) ? (v as Daily3Sport) : "nba"; } catch { return "nba"; }
};
const label = (sport: Daily3Sport): string => DAILY3_SPORTS.find(([id]) => id === sport)![1];

export async function renderDaily3(view: HTMLElement, _ledger?: unknown, source: Daily3Source = daily3Source, now = new Date(), sport: Daily3Sport = remembered(), date?: string, kind: Daily3Kind = "live"): Promise<void> {
  clear(view);
  await loadMatchupData();
  const all = (await source.load().catch(() => null))?.days ?? [];
  const days = all.filter((d) => daySport(d) === sport).sort((a, b) => b.date.localeCompare(a.date));
  const settled: Array<{ day: Daily3Day; grades: GradedPick[]; result: Daily3Result }> = [];
  for (const day of days) {
    const grades = (await source.grades(day.date).catch(() => null))?.grades ?? [];
    settled.push({ day, grades, result: settleDaily3(day, grades, now) });
  }
  const count = (s: Daily3Result["state"]) => settled.filter((x) => x.result.state === s).length;
  const units = settled.reduce((sum, x) => sum + x.result.units, 0);
  const pick = h("select", { "aria-label": "Sport", class: "d3-sport", onchange: () => { try { localStorage.setItem(KEY, pick.value); window.dispatchEvent(new Event("jb-changed")); } catch { /* the choice just is not remembered */ } void renderDaily3(view, _ledger, source, now, pick.value as Daily3Sport, undefined, kind); } },
    ...DAILY3_SPORTS.map(([id, text]) => h("option", { value: id, selected: id === sport }, text)));
  const shown = date && days.some((d) => d.date === date) ? date : days[0]?.date;
  const dates = h("select", { "aria-label": "Pick a day", class: "d3-sport d3-date", onchange: () => void renderDaily3(view, _ledger, source, now, sport, dates.value, kind) },
    ...days.map((d) => h("option", { value: d.date, selected: d.date === shown }, d.date)));
  view.append(h("h2", {}, kind === "test" ? "Daily 3 test: by the numbers" : "Daily 3"), h("div", { class: "d3-picks" }, pick, days.length ? dates : ""),
    recordTiles(settled.map((x) => x.result), kind === "test" ? "days" : "days"),
    h("p", { class: "muted" }, kind === "test" ? TEST_ABOUT : "A test, not a sure thing. One 3-leg parlay a day for the sport you pick; Multi draws from every sport. NBA legs need players averaging 28+ minutes, 34+ first, and their assists and rebounds before anything else; NHL has its own original rules: legs priced -250 to -450, 2+ shots allowed, no minimum on what the ticket pays; every other sport prices legs -250 to -550 and the ticket must pay +100 or more; NFL and NBA legs are checked against injury lists, hockey is not. Updates through the day (about 9am, 12:30 and 4:30 Eastern) until the first leg starts, and the record counts that last version. Expect to lose often."));
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  if (days[0]?.date !== today) view.append(h("p", { class: "empty" }, `No ${label(sport)} ${kind === "test" ? "test " : ""}Daily 3 for today yet. It needs qualifying legs from at least two ${sport === "multi" ? "" : `${label(sport)} `}games.`));
  for (const { day, grades, result } of settled.filter((x) => x.day.date === shown)) {
    const url = hardRockUrl(day.legs.map((p) => p.sid ?? ""));
    const open = day.legs.every((p) => Date.parse(p.gameStart) > now.getTime());
    view.append(h("h3", {}, `${day.date} · ${odds(parlayOdds(day.legs))} · ${WORD[result.state]}`),
      day.date === today ? h("p", { class: "muted" }, `${kind === "test" ? "Test rule" : "Rule"} v${day.rule ?? 1} · updated ${new Date(day.lockedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${day.late ? " · built after games had started, from the prices saved before them" : ""}${day.swapped?.length ? ` · swapped out: ${day.swapped.join(", ")}` : ""}`) : "",
      sharesGame(day.legs) ? h("p", { class: "muted" }, "Two legs are from the same game, so they rise and fall together and Hard Rock may pay a different price than shown.") : "",
      ...day.legs.map((p) => leg(p, grades.find((g) => g.pickId === p.id), now)),
      open && url ? h("a", { class: "hr", href: url, target: "_blank", rel: "noopener" }, "Open all 3 at Hard Rock") : "",
      open ? h("p", { class: "muted" }, "Check the price on your Hard Rock slip and the latest injury news before betting.") : "");
  }
  const live = () => days.filter((d) => d.date === today).flatMap((d) => d.legs);
  if (live().length) { watchProps(view, live); watchInjuries(view, live); }
}
