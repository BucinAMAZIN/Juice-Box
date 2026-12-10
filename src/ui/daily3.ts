import { hardRockUrl } from "../data/hardrock";
import { parlayOdds, settleDaily3, sharesGame, type Daily3Day, type Daily3File, type Daily3Result } from "../engine/daily3";
import type { DayGrades, GradedPick, HandedPick } from "../engine/types";
import { clear, h } from "./dom";
import { applyInjury, watchInjuries } from "./injuries";
import { applyCached, showProp, watchProps } from "./live";
import { getJson } from "./picks";
import { odds, propText } from "./streaks";

export interface Daily3Source {
  load(): Promise<Daily3File | null>;
  grades(date: string): Promise<DayGrades | null>;
}
export const daily3Source: Daily3Source = {
  load: () => getJson<Daily3File>("daily3.json"),
  grades: (date) => getJson<DayGrades>(`streak-grades/${date}.json`),
};

const WORD: Record<Daily3Result["state"], string> = { pending: "Waiting", win: "Won", loss: "Lost", void: "Void" };

function leg(p: HandedPick, grade: GradedPick | undefined): HTMLElement {
  const row = h("article", { class: "streak", "data-pick-id": p.id },
    h("div", { class: "s-main" }, h("strong", {}, propText(p)),
      h("div", { class: "muted" }, `${p.teamName ?? p.team} vs ${p.opponent} · ${new Date(p.gameStart).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} · streak ${p.streak}`),
      grade ? h("div", { class: "signals" }, `${grade.outcome === "win" ? "Hit" : grade.outcome === "loss" ? "Missed" : "Push"}: ${grade.actual}`) : null),
    h("div", { class: "s-side" }, h("span", { class: "s-odds" }, odds(p.price ?? 0))),
    h("div", { class: "s-live", hidden: "" }),
  );
  if (!grade) { applyCached(row, p); applyInjury(row, p); }
  // A settled leg keeps its progress bar: the final number against what the prop needed.
  else showProp(row, p, { status: { state: "post", detail: "Final", frac: 1 }, stat: () => grade.actual });
  return row;
}

export async function renderDaily3(view: HTMLElement, _ledger?: unknown, source: Daily3Source = daily3Source, now = new Date()): Promise<void> {
  clear(view);
  const days = [...((await source.load().catch(() => null))?.days ?? [])].sort((a, b) => b.date.localeCompare(a.date));
  const settled: Array<{ day: Daily3Day; grades: GradedPick[]; result: Daily3Result }> = [];
  for (const day of days) {
    const grades = (await source.grades(day.date).catch(() => null))?.grades ?? [];
    settled.push({ day, grades, result: settleDaily3(day, grades, now) });
  }
  const count = (s: Daily3Result["state"]) => settled.filter((x) => x.result.state === s).length;
  const units = settled.reduce((sum, x) => sum + x.result.units, 0);
  view.append(h("h2", {}, "Daily 3"),
    h("p", {}, `Record ${count("win")}-${count("loss")} · ${units >= 0 ? "+" : ""}${units.toFixed(2)} units at 1 a day`),
    h("p", { class: "muted" }, "A test, not a sure thing. Picks players averaging 28+ minutes, 34+ first. Updates through the day (about 9am, 12:30 and 4:30 Eastern) until the first leg starts, and the record counts that last version. Expect to lose often."));
  const today = now.toLocaleDateString("en-CA", { timeZone: "America/New_York" });
  if (days[0]?.date !== today) view.append(h("p", { class: "empty" }, "No Daily 3 for today yet. It needs qualifying legs from at least two NBA games."));
  for (const { day, grades, result } of settled) {
    const url = hardRockUrl(day.legs.map((p) => p.sid ?? ""));
    const open = day.legs.every((p) => Date.parse(p.gameStart) > now.getTime());
    view.append(h("h3", {}, `${day.date} · ${odds(parlayOdds(day.legs))} · ${WORD[result.state]}`),
      day.date === today ? h("p", { class: "muted" }, `Rule v${day.rule ?? 1} · updated ${new Date(day.lockedAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}${day.swapped?.length ? ` · swapped out: ${day.swapped.join(", ")}` : ""}`) : "",
      sharesGame(day.legs) ? h("p", { class: "muted" }, "Two legs are from the same game, so they rise and fall together and Hard Rock may pay a different price than shown.") : "",
      ...day.legs.map((p) => leg(p, grades.find((g) => g.pickId === p.id))),
      open && url ? h("a", { class: "hr", href: url, target: "_blank", rel: "noopener" }, "Open all 3 at Hard Rock") : "",
      open ? h("p", { class: "muted" }, "Check the price on your Hard Rock slip and the latest injury news before betting.") : "");
  }
  const live = () => days.filter((d) => d.date === today).flatMap((d) => d.legs);
  if (live().length) { watchProps(view, live); watchInjuries(view, live); }
}
