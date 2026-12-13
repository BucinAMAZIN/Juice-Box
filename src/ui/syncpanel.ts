import { cleanCode, lastSynced, newCode, setSyncCode, syncCode, syncNow } from "../data/sync";
import { h } from "./dom";

const when = (t: number | null): string => (t ? new Date(t).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "not yet");

/** The cloud sync box on My plays: turn it on with a new code, or enter the code from another device. */
export function syncPanel(onChanged: () => void): HTMLElement {
  const box = h("section", { class: "card tk-sync" });
  const msg = h("p", { class: "muted", "aria-live": "polite" });
  const run = async (): Promise<void> => {
    msg.textContent = "Syncing…";
    try { const r = await syncNow(); msg.textContent = `Synced ${when(lastSynced())}.`; if (r?.changed) onChanged(); } catch (e) { msg.textContent = `${e instanceof Error ? e.message : "Could not reach the cloud"}. Your data on this device is untouched.`; }
    draw();
  };
  function draw(): void {
    const code = syncCode();
    if (!code) {
      const input = h("input", { type: "text", placeholder: "Code from another device", autocapitalize: "off", autocomplete: "off", "aria-label": "Sync code" }) as HTMLInputElement;
      box.replaceChildren(h("strong", {}, "Cloud sync"), h("p", { class: "muted" }, "Keep your tickets and settings the same on every device and on the home-screen app. Turn it on once here, then enter the same code on each other install."),
        h("button", { type: "button", class: "chip", onclick: () => { setSyncCode(newCode()); void run(); } }, "Turn on sync (new code)"),
        h("div", { class: "tk-code" }, input, h("button", { type: "button", class: "chip", onclick: () => { const c = cleanCode(input.value); if (c.length < 16) { msg.textContent = "That code is too short. Copy it from the other device."; return; } setSyncCode(c); void run(); } }, "Use this code")), msg);
      return;
    }
    box.replaceChildren(h("strong", {}, "Cloud sync is on"), h("p", { class: "muted" }, "Your sync code (keep it private, anyone with it can read your tickets). Enter it on each other device:"),
      h("code", { class: "tk-codetext" }, code),
      h("div", { class: "tk-backup" }, h("button", { type: "button", class: "chip", onclick: () => { void navigator.clipboard?.writeText(code); msg.textContent = "Code copied."; } }, "Copy code"), h("button", { type: "button", class: "chip", onclick: () => void run() }, "Sync now"),
        h("button", { type: "button", class: "chip", onclick: () => { if (confirm("Turn off sync on this device? Your tickets stay here and in the cloud.")) { setSyncCode(null); draw(); } } }, "Turn off")), msg);
    msg.textContent = `Last synced ${when(lastSynced())}.`;
  }
  draw();
  return box;
}
