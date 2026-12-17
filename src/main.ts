import { hideBarWhileTyping } from "./ui/typing";
import "./styles.css";
import { Ledger } from "./data/ledger";
import { startSync } from "./data/sync";
import { daily3TestSource, renderDaily3 } from "./ui/daily3";
import { h } from "./ui/dom";
import { renderLines } from "./ui/lines";
import { renderMyPlays } from "./ui/myplays";
import { renderRecords } from "./ui/records";
import { renderResults } from "./ui/results";
import { renderStreaks, onFireSource } from "./ui/streaks";
import { renderUnders } from "./ui/unders";

const ledger = new Ledger(localStorage);
const root = document.getElementById("app")!;

type Render = (v: HTMLElement, l?: Ledger) => unknown;
interface Section { key: string; label: string; beta?: boolean; subs: Array<[string, string, Render]> }
/** Five tabs. Picks and Beta each hold a few views behind a switch, so the bar stays short. */
const SECTIONS: Section[] = [
  { key: "picks", label: "Picks", subs: [["", "Today", renderStreaks as Render], ["results", "Results", renderResults as Render], ["records", "Records", renderRecords as Render]] },
  { key: "daily3", label: "Daily 3", subs: [["", "Daily 3", renderDaily3 as Render]] },
  { key: "lines", label: "Lines", subs: [["", "Lines", renderLines as Render]] },
  { key: "myplays", label: "My plays", subs: [["", "My plays", renderMyPlays as Render]] },
  { key: "beta", label: "Beta", beta: true, subs: [["", "Unders", renderUnders as Render], ["onfire", "On Fire", ((v: HTMLElement) => renderStreaks(v, undefined, onFireSource)) as Render], ["onfirerecords", "On Fire records", ((v: HTMLElement) => renderRecords(v, undefined, onFireSource)) as Render], ["d3test", "D3 test", ((v: HTMLElement) => renderDaily3(v, null, daily3TestSource, new Date(), undefined, undefined, "test")) as Render]] },
];
/** Links from before the redesign still land in the right place. */
const LEGACY: Record<string, string> = { streaks: "picks", results: "picks/results", records: "picks/records", unders: "beta", daily3test: "beta/d3test" };

const view = h("main", { class: "view" });
const nav = h("nav", { class: "tabs", "aria-label": "Sections" });

hideBarWhileTyping();

export function route(hash: string): { section: Section; sub: number } {
  const raw = hash.replace("#", "");
  const [key = "", subKey = ""] = (LEGACY[raw] ?? raw).split("/");
  const section = SECTIONS.find((x) => x.key === key) ?? SECTIONS[0]!;
  const sub = Math.max(0, section.subs.findIndex(([k]) => k === subKey));
  return { section, sub };
}

function draw(): void {
  const { section, sub } = route(location.hash);
  nav.replaceChildren(
    ...SECTIONS.map((x) => h("a", { href: `#${x.key}`, class: x.key === section.key ? "tab on" : "tab", "aria-current": x.key === section.key ? "page" : null }, x.label)),
  );
  const body = h("div", {});
  const kids: Node[] = [];
  if (section.beta) kids.push(h("p", { class: "muted" }, "Still being tested. These are tracked and graded but are not part of the plays above.", h("span", { class: "beta-badge" }, "BETA")));
  if (section.subs.length > 1) kids.push(h("div", { class: "subs", role: "tablist", "aria-label": `${section.label} views` }, ...section.subs.map(([k, label], i) => h("a", { href: `#${section.key}${k ? `/${k}` : ""}`, class: i === sub ? "on" : "", role: "tab", "aria-selected": String(i === sub) }, label))));
  view.replaceChildren(...kids, body);
  section.subs[sub]![2](body, ledger);
}

root.append(h("header", { class: "bar" }, h("h1", {}, "Juice Box"), h("span", { class: "tag" }, "streaks, priced at Hard Rock"), h("span", { class: "ver", title: "Site version" }, __APP_VERSION__)), view, nav);
window.addEventListener("hashchange", draw);
draw();
// Cloud sync, when a sync code is set (My plays). Redraw when another device changed something.
startSync(() => draw());
