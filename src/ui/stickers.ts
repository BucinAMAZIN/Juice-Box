import { h } from "./dom";

/** One coloured record tile: a label, a big number and a small line under it. Colours: profit, record, roi, units. */
export function sticker(cls: string, label: string, big: string, small: string): HTMLElement {
  return h("div", { class: `mp-sticker ${cls}` }, h("div", { class: "mp-st-label" }, label), h("div", { class: "mp-st-big" }, big), h("div", { class: "mp-st-small" }, small));
}

/** The green and red won-versus-lost bar under the tiles. */
export function splitBar(won: number, lost: number, noun = "Won", nounLost = "Lost"): HTMLElement {
  const done = won + lost;
  return h("div", { class: "mp-split" },
    h("div", { class: "mp-split-top" }, h("span", {}, `${noun} ${won}`), h("span", {}, `${nounLost} ${lost}`)),
    h("div", { class: "mp-split-bar", role: "img", "aria-label": `${won} ${noun.toLowerCase()}, ${lost} ${nounLost.toLowerCase()}` },
      done ? h("div", { class: "w", style: `width:${(won / done) * 100}%` }) : null,
      done ? h("div", { class: "l", style: `width:${(lost / done) * 100}%` }) : null));
}
