import { isLast10Only } from "../engine/streaks";
import type { DayFile, DayGrades, HandedPick } from "../engine/types";
import { clear, h } from "./dom";
import type { PicksSource } from "./picks";
import { MARKET_LABEL, SHORT_LABEL, SPORT, odds, propText, streakSource } from "./streaks";

export interface DayResult {
  date: string;
  day: DayFile;
  grades: DayGrades | null;
}

/** Every saved day with its grades, newest first. A day that cannot be read is skipped. */
export async function loadHistory(source: PicksSource): Promise<DayResult[]> {
  const dates = (await source.loadIndex().catch(() => ({ dates: [] as string[] }))).dates;
  const out: DayResult[] = [];
  for (const date of [...dates].reverse()) {
    try {
      out.push({ date, day: await source.loadDay(date), grades: await source.loadGrades(date).catch(() => null) });
    } catch {
      /* skip */
    }
  }
  return out;
}

function row(p: HandedPick, outcome: string | undefined, actual: number | undefined): HTMLElement {
  const label = outcome === "win" ? `Won (${actual})` : outcome === "loss" ? `Lost (${actual})` : outcome === "push" ? `Push (${actual})` : "Open";
  return h(
    "article",
    { class: `pick ${outcome ?? "open"}` },
    h("div", { class: "pick-top" }, h("strong", {}, propText(p)), h("span", { class: `badge ${outcome ?? "open"}` }, label)),
    h("div", { class: "muted" }, `${p.teamName ?? p.team} vs ${p.opponent} · ${SPORT[p.sport] ?? p.sport.toUpperCase()} · ${isLast10Only(p) ? `${p.last10!.hits} of last ${p.last10!.games}, ` : ""}${p.streak ?? "?"} straight · ${p.price != null ? odds(p.price) : ""}`),
  );
}

type ResultSort = "date" | "prop" | "streak";
const SORTS: Array<[ResultSort, string]> = [["date", "Date, then prop"], ["prop", "Prop, then date"], ["streak", "Streak"]];

export async function renderResults(root: HTMLElement, _ledger?: unknown, source: PicksSource = streakSource): Promise<void> {
  clear(root);
  root.append(h("h2", {}, "Results"));
  root.append(h("p", { class: "muted" }, "Every streak prop is saved before its game and graded automatically from the final box score, about 3 AM Eastern. Grades are never changed once written."));
  const history = await loadHistory(source);
  if (history.length === 0) {
    root.append(h("p", { class: "empty" }, "Nothing saved yet."));
    return;
  }
  const state: { sport: string; prop: string; sort: ResultSort } = { sport: "all", prop: "all", sort: "date" };
  const sportBar = h("div", { class: "chips", role: "group", "aria-label": "Sport" });
  const propBar = h("div", { class: "chips cats", role: "group", "aria-label": "Prop category" });
  const sortBar = h("div", { class: "chips sorts", role: "group", "aria-label": "Sort by" }, h("span", { class: "flabel" }, "Sort by"));
  const out = h("div", {});
  const chip = (text: string, on: boolean, go: () => void): HTMLElement =>
    h("button", { type: "button", class: "chip", "aria-pressed": String(on), "aria-selected": String(on), onclick: go }, text);
  const byMarket = (a: HandedPick, b: HandedPick): number => String(a.market).localeCompare(String(b.market)) || a.sport.localeCompare(b.sport) || (b.streak ?? 0) - (a.streak ?? 0);

  const draw = (): void => {
    const all = history.flatMap(({ date, day, grades }) => {
      const byId = new Map((grades?.grades ?? []).map((g) => [g.pickId, g]));
      return day.picks.map((p) => ({ date, p, g: byId.get(p.id) }));
    });
    const sports = new Map<string, number>();
    for (const x of all) sports.set(x.p.sport, (sports.get(x.p.sport) ?? 0) + 1);
    if (state.sport !== "all" && !sports.has(state.sport)) state.sport = "all";
    const inSport = all.filter((x) => state.sport === "all" || x.p.sport === state.sport);
    const props = new Map<string, number>();
    for (const x of inSport) props.set(x.p.market, (props.get(x.p.market) ?? 0) + 1);
    if (state.prop !== "all" && !props.has(state.prop)) state.prop = "all";
    const rows = inSport.filter((x) => state.prop === "all" || x.p.market === state.prop);

    clear(sportBar);
    for (const [id, label] of [["all", "All sports"], ...[...sports.keys()].map((k) => [k, SPORT[k] ?? k.toUpperCase()] as [string, string])] as Array<[string, string]>) {
      sportBar.append(chip(label, state.sport === id, () => { state.sport = id; draw(); }));
    }
    clear(propBar);
    propBar.append(chip(`All ${inSport.length}`, state.prop === "all", () => { state.prop = "all"; draw(); }));
    for (const [m, n] of [...props.entries()].sort((a, b) => b[1] - a[1])) {
      propBar.append(chip(`${SHORT_LABEL[m] ?? MARKET_LABEL[m] ?? m} ${n}`, state.prop === m, () => { state.prop = m; draw(); }));
    }
    for (const b of [...sortBar.querySelectorAll("button")]) b.remove();
    for (const [key, label] of SORTS) sortBar.append(chip(label, state.sort === key, () => { state.sort = key; draw(); }));

    const count = (list: typeof rows, o: string): number => list.filter((x) => x.g?.outcome === o).length;
    const rec = (list: typeof rows): string => `${count(list, "win")}-${count(list, "loss")}${count(list, "push") ? `-${count(list, "push")}` : ""}`;
    const view: HTMLElement[] = [h("div", { class: "card" }, h("strong", {}, `Record: ${rec(rows)}`),
      h("div", { class: "muted" }, `${rows.length} prop${rows.length === 1 ? "" : "s"} shown. Breakdowns are on the Records tab.`))];
    const rowOf = (x: (typeof rows)[number]): HTMLElement => row(x.p, x.g?.outcome, x.g?.actual);
    const section = (title: string, list: typeof rows): HTMLElement => h("section", { class: "day" }, h("h3", {}, title), ...list.map(rowOf));
    if (state.sort === "date") {
      for (const { date } of history) {
        const list = rows.filter((x) => x.date === date).sort((a, b) => byMarket(a.p, b.p));
        if (list.length) view.push(section(`${date} · ${list.some((x) => x.g) ? rec(list) : "not graded yet"}${list.some((x) => !x.g) && list.some((x) => x.g) ? ` · ${list.filter((x) => !x.g).length} open` : ""}`, list));
      }
    } else if (state.sort === "prop") {
      for (const [m] of [...props.entries()].sort((a, b) => b[1] - a[1])) {
        if (state.prop !== "all" && state.prop !== m) continue;
        const list = rows.filter((x) => x.p.market === m).sort((a, b) => b.date.localeCompare(a.date) || a.p.sport.localeCompare(b.p.sport) || (b.p.streak ?? 0) - (a.p.streak ?? 0));
        if (list.length) view.push(section(`${MARKET_LABEL[m] ?? m} · ${rec(list)}`, list));
      }
    } else {
      view.push(section("Longest streaks first", [...rows].sort((a, b) => (b.p.streak ?? 0) - (a.p.streak ?? 0) || b.date.localeCompare(a.date))));
    }
    clear(out);
    out.append(...view);
  };
  root.append(sportBar, propBar, sortBar, out);
  draw();
}
