import { easternDate } from "../data/autograde";
import { legLabel, loadTickets, MARKETS, matchLeg, parseBackup, parseSlip, profitAt, profitFromLegs, recordOf, saveTickets, settleTicket, ticketOdds, type Candidate, type Draft, type LegResult, type Ticket, type TicketLeg } from "../engine/tickets";
import type { DayGrades, DayFile, HandedPick } from "../engine/types";
import type { UnderDay } from "../engine/unders";
import { clear, h } from "./dom";
import { applyCached, watchProps } from "./live";
import { getJson } from "./picks";
import { odds } from "./streaks";
import { syncPanel } from "./syncpanel";

interface DayData { cands: Candidate[]; grades: Map<string, LegResult> }
const dayCache = new Map<string, Promise<DayData>>();
/** Tracked picks and their grades for one day. Not cached for a day that is still open, so a new grade shows on the next visit. */
async function dayData(date: string): Promise<DayData> {
  const [streaks, unders, sg, ug] = await Promise.all([
    getJson<DayFile>(`streaks/${date}.json`).catch(() => null),
    getJson<UnderDay>(`unders/${date}.json`).catch(() => null),
    getJson<DayGrades>(`streak-grades/${date}.json`).catch(() => null),
    getJson<DayGrades>(`under-grades/${date}.json`).catch(() => null),
  ]);
  const cands: Candidate[] = [
    ...(streaks?.picks ?? []).map((p) => ({ id: p.id, player: p.player, market: p.market, line: p.line, side: "over" as const, sport: p.sport, gameId: p.gameId, team: p.team, opponent: p.opponent, gameStart: p.gameStart, source: "streak" as const })),
    ...(unders?.picks ?? []).map((p) => ({ id: p.id, player: p.player, market: p.market, line: p.line, side: "under" as const, sport: p.sport, gameId: p.gameId, team: p.team, opponent: p.opponent, gameStart: p.gameStart, source: "under" as const })),
  ];
  const grades = new Map<string, LegResult>();
  for (const g of [...(sg?.grades ?? []), ...(ug?.grades ?? [])]) grades.set(g.pickId, g.outcome as LegResult);
  return { cands, grades };
}
const getDay = (date: string): Promise<DayData> => {
  let p = dayCache.get(date);
  if (!p) { p = dayData(date); dayCache.set(date, p); }
  return p;
};

const money = (n: number): string => `${n < 0 ? "-" : n > 0 ? "+" : ""}$${Math.abs(n).toFixed(2)}`;
const SPORT_OF = (l: TicketLeg): string => l.pick?.sport.toUpperCase() ?? "";

export async function renderMyPlays(view: HTMLElement): Promise<void> {
  clear(view);
  dayCache.clear();
  let tickets = loadTickets();
  let filter: "all" | "open" | "won" | "lost" = "all";
  let adding = false;
  /** A slip picked with the big Add button, waiting for the add panel to read it. */
  let pending: Blob | null = null;
  const body = h("div", {});
  const quickPick = h("input", { type: "file", accept: "image/*", hidden: "", onchange: () => { const f = quickPick.files?.[0]; quickPick.value = ""; if (f) { pending = f; adding = true; void draw(); } } });
  view.append(h("h2", {}, "My plays"),
    h("p", { class: "muted" }, "The tickets you actually bet, kept on this phone and apart from everything else the app tracks. Add one from a picture of your Hard Rock slip."),
    h("button", { type: "button", class: "chip on tk-quick", onclick: () => quickPick.click() }, "Add a slip from Photos"),
    h("p", { class: "muted tk-steps" }, "1. In Hard Rock tap Share, then Save Images. 2. Tap the button above and pick the newest picture. 3. Check the legs and save."),
    quickPick, body);

  const resultOf = (t: Ticket, data: DayData) => (l: TicketLeg): LegResult | undefined => {
    const ref = l.pick ?? matchLeg(l, data.cands);
    return ref ? data.grades.get(ref.id) ?? l.manual : l.manual;
  };

  async function draw(): Promise<void> {
    const dates = [...new Set(tickets.map((t) => t.date))];
    const data = new Map(await Promise.all(dates.map(async (d) => [d, await getDay(d)] as const)));
    const rows = tickets.map((ticket) => ({ ticket, settled: settleTicket(ticket, resultOf(ticket, data.get(ticket.date)!)) }));
    const rec = recordOf(rows);
    clear(body);
    body.append(h("div", { class: "card" },
      h("strong", {}, `Tickets ${rec.won}-${rec.lost}${rec.voided ? `-${rec.voided}` : ""}${rec.open ? ` · ${rec.open} open` : ""}`),
      h("div", { class: "d3-record" }, `Profit ${money(rec.profit)} · staked $${rec.staked.toFixed(2)} · ROI ${rec.staked ? `${rec.profit >= 0 ? "+" : ""}${Math.round((rec.profit / rec.staked) * 100)}%` : "–"} · ${rec.units >= 0 ? "+" : ""}${rec.units.toFixed(2)} units`),
      h("div", { class: "muted" }, "Counts finished tickets only. Units are profit divided by each ticket's own stake.")));
    body.append(h("button", { type: "button", class: "chip", "aria-pressed": String(adding), onclick: () => { adding = !adding; void draw(); } }, adding ? "Close" : "+ Add a ticket"));
    if (adding) body.append(addPanel());
    const chips = h("div", { class: "chips" });
    for (const [id, label] of [["all", "All"], ["open", "Open"], ["won", "Won"], ["lost", "Lost"]] as const) {
      chips.append(h("button", { type: "button", class: "chip", "aria-pressed": String(filter === id), onclick: () => { filter = id; void draw(); } }, label));
    }
    body.append(chips);
    const shown = rows.filter((r) => filter === "all" || (filter === "open" ? r.settled.state === "pending" : filter === "won" ? r.settled.state === "win" : r.settled.state === "loss"))
      .sort((a, b) => b.ticket.date.localeCompare(a.ticket.date) || b.ticket.createdAt.localeCompare(a.ticket.createdAt));
    if (shown.length === 0) body.append(h("p", { class: "empty" }, tickets.length ? "No tickets in this filter." : "No tickets yet. Tap Add a ticket."));
    const livePicks: HandedPick[] = [];
    for (const { ticket, settled } of shown) {
      const d = data.get(ticket.date)!;
      const res = resultOf(ticket, d);
      const legRows = ticket.legs.map((l) => {
        const ref = l.pick ?? matchLeg(l, d.cands);
        const r = res(l);
        const open = r == null;
        if (ref && open && settled.state === "pending") livePicks.push({ ...ref, player: l.player, market: l.market, line: l.line, side: l.side, kind: "streak", createdAt: "", modelProb: 0, limitOdds: 0, mean: 0 } as unknown as HandedPick);
        const live = h("div", { class: "s-live", hidden: "" });
        const el = h("div", { class: "tk-leg", "data-pick-id": ref?.id ?? "" },
          h("div", { class: "tk-top" }, h("span", {}, `${l.player} ${legLabel(l)}${SPORT_OF(l) ? ` · ${SPORT_OF(l)}` : ""}${l.price != null ? ` · ${odds(l.price)}` : ""}`),
            h("span", { class: `badge ${r === "win" ? "win" : r === "loss" ? "loss" : "open"}` }, r === "win" ? "Hit" : r === "loss" ? "Missed" : r === "push" ? "Push" : "Open")),
          live,
          !ref && open && settled.state === "pending" ? h("div", { class: "tk-manual" }, h("span", { class: "muted" }, "Not a tracked pick: mark it yourself"),
            ...(["win", "loss", "push"] as const).map((v) => h("button", { type: "button", class: "chip", onclick: () => { l.manual = v; saveTickets(tickets); void draw(); } }, v === "win" ? "Won" : v === "loss" ? "Lost" : "Push"))) : null);
        if (ref && open && settled.state === "pending") applyCached(el, { ...ref, player: l.player, market: l.market, line: l.line, side: l.side } as unknown as HandedPick);
        return el;
      });
      body.append(h("article", { class: `tk ${settled.state}` },
        h("div", { class: "pick-top" }, h("strong", {}, `${ticket.date} · ${ticket.legs.length === 1 ? "Single" : `${ticket.legs.length}-leg parlay`} ${odds(ticketOdds(ticket))}`),
          h("span", { class: `badge ${settled.state === "win" ? "win" : settled.state === "loss" ? "loss" : "open"}` }, settled.state === "pending" ? "Open" : settled.state === "void" ? "Void" : `${money(settled.profit)}`)),
        ...legRows,
        h("div", { class: "muted" }, `$${ticket.stake.toFixed(2)} to win $${ticket.toWin.toFixed(2)}${settled.approx ? " · payout estimated after a pushed leg" : ""}`),
        h("button", { type: "button", class: "chip", onclick: () => { if (confirm("Delete this ticket?")) { tickets = tickets.filter((t) => t.id !== ticket.id); saveTickets(tickets); void draw(); } } }, "Delete")));
    }
    watchProps(view, () => livePicks);
    body.append(h("div", { class: "tk-backup" },
      h("button", { type: "button", class: "chip", onclick: () => {
        const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify({ tickets }, null, 1)], { type: "application/json" })), download: `juice-box-tickets-${easternDate(new Date().toISOString())}.json` });
        a.click();
      } }, "Export backup"),
      h("label", { class: "chip" }, "Import backup", h("input", { type: "file", accept: "application/json,.json", hidden: "", onchange: async (e: Event) => {
        const f = (e.target as HTMLInputElement).files?.[0];
        const got = f ? parseBackup(await f.text()) : null;
        if (!got) { alert("That file is not a Juice Box ticket backup."); return; }
        const have = new Set(tickets.map((t) => t.id));
        tickets = [...tickets, ...got.filter((t) => !have.has(t.id))];
        saveTickets(tickets);
        void draw();
      } })),
      h("p", { class: "muted" }, "Tickets sync to the cloud automatically. You can still export a backup file now and then to keep your own copy.")),
    syncPanel(() => { tickets = loadTickets(); void draw(); }));
  }

  function addPanel(): HTMLElement {
    const panel = h("section", { class: "card tk-add" });
    const status = h("p", { class: "muted", "aria-live": "polite" });
    const form = h("div", { class: "tk-form" });
    let draft: Draft = { legs: [] };
    /** Read a slip picture (from the file picker or the clipboard) and fill in the form. */
    const readSlip = async (f: Blob): Promise<void> => {
      status.textContent = "Reading the picture on your phone…";
      try {
        const { createWorker } = await import("tesseract.js");
        // Everything the reader needs is served from this site, so it works offline and with no outside download.
        const dir = new URL(`${(import.meta as unknown as { env?: { BASE_URL?: string } }).env?.BASE_URL ?? "/"}tess/`, location.href).href;
        const worker = await createWorker("eng", 1, { workerPath: `${dir}worker.min.js`, corePath: dir, langPath: dir, gzip: true, logger: (m: { status?: string; progress?: number }) => { if (m.status === "recognizing text" && m.progress != null) status.textContent = `Reading the picture… ${Math.round(m.progress * 100)}%`; } });
        const { data } = await worker.recognize(f);
        await worker.terminate();
        draft = parseSlip(data.text);
        status.textContent = draft.legs.length ? `Read ${draft.legs.length} leg${draft.legs.length === 1 ? "" : "s"}. Check each one below.` : "I could not read any legs from that picture. Type them in below.";
      } catch (err) {
        status.textContent = `I could not read that picture (${err instanceof Error ? err.message : "unknown error"}). Type the legs in below instead.`;
      }
      drawForm();
    };
    const file = h("input", { type: "file", accept: "image/*", onchange: () => { const f = file.files?.[0]; if (f) void readSlip(f); } });
    /** Hard Rock's share sheet has a Copy button: copy the slip there, then paste it here. */
    const paste = h("button", { type: "button", class: "chip", onclick: async () => {
      try {
        if (!navigator.clipboard?.read) { status.textContent = "This browser cannot paste pictures. Use Save Images in Hard Rock, then choose the picture above."; return; }
        for (const item of await navigator.clipboard.read()) {
          const type = item.types.find((t) => t.startsWith("image/"));
          if (type) { await readSlip(await item.getType(type)); return; }
        }
        const held = (await navigator.clipboard.read()).flatMap((i) => i.types).join(", ") || "nothing";
        status.textContent = /text\//.test(held) && !/image\//.test(held) ? "Hard Rock's Copy gives a link, not a picture. In its share sheet tap Save Images instead, then use Choose File above and pick the slip from Photos." : `The clipboard has no picture (it holds: ${held}). Use Save Images in Hard Rock, then Choose File above.`;
      } catch {
        status.textContent = "I could not read the clipboard. Tap Paste and allow it when your phone asks, or use the picture picker above.";
      }
    } }, "Paste slip from clipboard");
    /** Fallback: touch and hold in this box and choose Paste; a pasted picture is read the same way. */
    const pasteBox = h("div", { class: "tk-pastebox", contenteditable: "true", role: "textbox", "aria-label": "Touch and hold here, then choose Paste", "data-hint": "Or touch and hold here, then choose Paste" });
    pasteBox.addEventListener("paste", (e) => {
      const img = [...(e.clipboardData?.files ?? [])].find((f) => f.type.startsWith("image/"));
      e.preventDefault();
      if (img) void readSlip(img); else status.textContent = "That paste had no picture. In Hard Rock tap Share, then Copy, then paste here.";
    });
    pasteBox.addEventListener("beforeinput", (e) => { if ((e as InputEvent).inputType !== "insertFromPaste") e.preventDefault(); });
    const saveNote = h("p", { class: "tk-note", role: "alert" });
    const complain = (msg: string): void => { saveNote.textContent = msg; saveNote.scrollIntoView?.({ block: "center" }); };
    function drawForm(): void {
      clear(form);
      saveNote.textContent = "";
      const date = h("input", { type: "date", value: easternDate(new Date().toISOString()), "aria-label": "Game date" });
      const stake = h("input", { type: "number", inputMode: "decimal", step: "0.01", min: "0", placeholder: "10.00", value: draft.stake != null ? String(draft.stake) : "", "aria-label": "Stake" });
      const toWin = h("input", { type: "number", inputMode: "decimal", step: "0.01", min: "0", placeholder: "to win", value: draft.toWin != null ? String(draft.toWin) : "", "aria-label": "To win" });
      const tOdds = h("input", { type: "number", inputMode: "numeric", step: "1", placeholder: "+178", value: draft.odds != null ? String(draft.odds) : "", "aria-label": "Ticket odds" });
      const legsBox = h("div", {});
      const drawLegs = (): void => {
        clear(legsBox);
        draft.legs.forEach((l, i) => {
          const player = h("input", { type: "text", value: l.player, "aria-label": "Player", onchange: () => { l.player = player.value.trim(); } });
          const market = h("select", { "aria-label": "Prop", onchange: () => { l.market = market.value; } }, ...MARKETS.map(([k, n]) => h("option", { value: k, selected: k === l.market }, n)));
          const side = h("select", { "aria-label": "Over or under", onchange: () => { l.side = side.value as "over" | "under"; } }, h("option", { value: "over", selected: l.side === "over" }, "Over"), h("option", { value: "under", selected: l.side === "under" }, "Under"));
          const line = h("input", { type: "number", step: "0.5", value: String(l.line), "aria-label": "Line", onchange: () => { l.line = Number(line.value); } });
          const price = h("input", { type: "number", step: "5", placeholder: "price", value: l.price != null ? String(l.price) : "", "aria-label": "Leg price", onchange: () => { l.price = price.value ? Number(price.value) : undefined; } });
          legsBox.append(h("div", { class: "tk-edit" }, player, h("div", { class: "tk-legrow" }, side, line, price), market, h("button", { type: "button", class: "chip", onclick: () => { draft.legs.splice(i, 1); drawLegs(); } }, "Remove leg")));
        });
      };
      drawLegs();
      form.append(h("p", { class: "muted" }, "Line: 2.5 means 3+ for an over. Fix anything the picture got wrong before you save."),
        h("label", {}, "Game date ", date), legsBox,
        h("button", { type: "button", class: "chip", onclick: () => { draft.legs.push({ player: "", market: "points", line: 0.5, side: "over" }); drawLegs(); } }, "+ Add a leg"),
        h("div", { class: "tk-row" }, h("label", {}, "Stake $ ", stake), h("label", {}, "Ticket odds ", tOdds), h("label", {}, "To win $ ", toWin)),
        h("p", { class: "muted" }, "Stake and odds are enough: To win is worked out from them if you leave it blank."),
        saveNote,
        h("button", { type: "button", class: "chip on", onclick: async () => {
          const legs = draft.legs.filter((l) => l.player.trim());
          const st = Number(stake.value);
          let win = Number(toWin.value);
          if (legs.length === 0 || !(st > 0)) { complain("Add at least one leg and a stake."); return; }
          const od = Number(tOdds.value);
          if (!(win > 0) && od && Math.abs(od) >= 100) win = profitAt(st, od);
          if (!(win > 0)) { const p = profitFromLegs(st, legs); if (p == null) { complain("Add the ticket odds or what it pays (To win)."); return; } win = p; }
          const day = await getDay(date.value);
          const saved: Ticket = { id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, createdAt: new Date().toISOString(), date: date.value, stake: st, toWin: win,
            legs: legs.map((l) => { const pick = matchLeg(l, day.cands); return pick ? { ...l, pick } : { ...l }; }) };
          tickets = [saved, ...tickets];
          saveTickets(tickets);
          adding = false;
          void draw();
        } }, "Save ticket"));
    }
    drawForm();
    if (pending) { const f = pending; pending = null; void readSlip(f); }
    panel.append(h("h3", {}, "Add a ticket"), h("label", {}, "Picture of your Hard Rock slip ", file), h("div", {}, paste), pasteBox, h("p", { class: "muted" }, "In Hard Rock tap Share, then Copy, then Paste slip here. The picture is read on your phone and is never uploaded. Or skip it and type the legs below."), status, form);
    return panel;
  }
  await draw();
}
