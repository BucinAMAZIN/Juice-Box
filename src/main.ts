import "./styles.css";
import { Ledger } from "./data/ledger";
import { daily3TestSource, renderDaily3 } from "./ui/daily3";
import { h } from "./ui/dom";
import { renderLines } from "./ui/lines";
import { renderMyPlays } from "./ui/myplays";
import { renderRecords } from "./ui/records";
import { renderResults } from "./ui/results";
import { renderStreaks } from "./ui/streaks";
import { renderUnders } from "./ui/unders";

const ledger = new Ledger(localStorage);
const root = document.getElementById("app")!;

const TABS = [
  ["streaks", "Streaks", renderStreaks],
  ["daily3", "Daily 3", renderDaily3],
  ["daily3test", "D3 test", (v: HTMLElement, _l?: unknown) => renderDaily3(v, null, daily3TestSource, new Date(), undefined, undefined, "test")],
  ["unders", "Unders", renderUnders],
  ["results", "Results", renderResults],
  ["records", "Records", renderRecords],
  ["lines", "Lines", renderLines],
  ["myplays", "My plays", renderMyPlays],
] as const;

const view = h("main", { class: "view" });
const nav = h("nav", { class: "tabs", "aria-label": "Sections" });

function current(): (typeof TABS)[number] {
  const key = location.hash.replace("#", "");
  return TABS.find((t) => t[0] === key) ?? TABS[0];
}

function draw(): void {
  const active = current();
  nav.replaceChildren(
    ...TABS.map(([key, label]) =>
      h("a", { href: `#${key}`, class: key === active[0] ? "tab on" : "tab", "aria-current": key === active[0] ? "page" : null }, label),
    ),
  );
  active[2](view, ledger);
}

root.append(h("header", { class: "bar" }, h("h1", {}, "Juice Box"), h("span", { class: "tag" }, "streaks, priced at Hard Rock"), h("span", { class: "ver", title: "Site version" }, __APP_VERSION__)), view, nav);
window.addEventListener("hashchange", draw);
draw();
