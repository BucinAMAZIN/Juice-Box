import { lastSynced, syncNow } from "../data/sync";
import { h } from "./dom";

const when = (t: number | null): string => (t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "not yet");

/** The cloud sync box on My plays. Sync is always on: tickets and settings follow you to every install. */
export function syncPanel(onChanged: () => void): HTMLElement {
  const msg = h("p", { class: "muted", "aria-live": "polite" });
  const show = (note?: string): void => { msg.textContent = note ?? `Last synced ${when(lastSynced())}.`; };
  const run = async (): Promise<void> => {
    msg.textContent = "Syncing…";
    try { const r = await syncNow(); if (r?.changed) onChanged(); show(); } catch (e) { show(`${e instanceof Error ? e.message : "Could not reach the cloud"}. Your data on this device is untouched.`); }
  };
  show();
  return h("section", { class: "card tk-sync" }, h("strong", {}, "Cloud sync is on"), h("p", { class: "muted" }, "Your tickets and settings are kept the same on every install, the home-screen app and Safari included, with nothing to set up."),
    h("div", { class: "tk-backup" }, h("button", { type: "button", class: "chip", onclick: () => void run() }, "Sync now")), msg);
}
