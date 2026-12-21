import { easternDate } from "../data/autograde";
import { gradeTeamLeg, isTeamLeg, parseScore, legLabel, loadTickets, MARKETS, matchLeg, parseBackup, parseSlip, profitAt, profitFromLegs, recordOf, repriceVoid, saveTickets, settleTicket, ticketOdds, type Candidate, type Draft, type LegResult, type Ticket, type TicketLeg } from "../engine/tickets";
import type { DayGrades, DayFile, HandedPick } from "../engine/types";
import type { UnderDay } from "../engine/unders";
import { clear, h } from "./dom";
import { loadGameLive } from "../data/live";
import { trendLive } from "../engine/live";
import type { GameStatus } from "../engine/live";
import { applyCached, showProp, watchProps } from "./live";
import { fullNameKey } from "../data/names";
import { getJson } from "./picks";
import { odds } from "./streaks";
import { syncPanel } from "./syncpanel";
import { boxSportsFor, findInDay, injuryInDay, loadBoxDay, type BoxGame, type BoxSport } from "../data/boxleg";
import { injuryLevel, injuryText, type Injury } from "../engine/injury";

interface DayData { cands: Candidate[]; grades: Map<string, LegResult>; /** Each graded pick's final number, so a finished leg keeps its bar. */ actual: Map<string, number> }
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
    ...(streaks?.picks ?? []).map((p) => ({ id: p.id, player: p.player, market: p.market, line: p.line, side: "over" as const, sport: p.sport, gameId: p.gameId, team: p.team, opponent: p.opponent, gameStart: p.gameStart, source: "streak" as const, ...(p.home != null ? { home: p.home } : {}), ...(p.teamName ? { teamName: p.teamName } : {}) })),
    ...(unders?.picks ?? []).map((p) => ({ id: p.id, player: p.player, market: p.market, line: p.line, side: "under" as const, sport: p.sport, gameId: p.gameId, team: p.team, opponent: p.opponent, gameStart: p.gameStart, source: "under" as const, ...(p.home != null ? { home: p.home } : {}), ...(p.teamName ? { teamName: p.teamName } : {}) })),
  ];
  const grades = new Map<string, LegResult>();
  const actual = new Map<string, number>();
  for (const g of [...(sg?.grades ?? []), ...(ug?.grades ?? [])]) {
    grades.set(g.pickId, g.outcome as LegResult);
    if (typeof g.actual === "number") actual.set(g.pickId, g.actual);
  }
  return { cands, grades, actual };
}
const getDay = (date: string): Promise<DayData> => {
  let p = dayCache.get(date);
  if (!p) { p = dayData(date); dayCache.set(date, p); }
  return p;
};

const money = (n: number): string => `${n < 0 ? "-" : n > 0 ? "+" : ""}$${Math.abs(n).toFixed(2)}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** 2026-12-13 → Dec 13, 2026 */
const niceDate = (d: string): string => { const [y, m, day] = d.split("-").map(Number); return y && m && day ? `${MONTHS[m - 1]} ${day}, ${y}` : d; };
/** Our team-bet names for the trend wording the live reader already knows. */
const TREND_OF: Record<string, "SPREAD" | "GAME_TOTAL" | "TEAM_TOTAL" | "MONEY_LINE"> = { spread: "SPREAD", total: "GAME_TOTAL", teamTotal: "TEAM_TOTAL", moneyline: "MONEY_LINE" };
const SPORT_OF = (l: TicketLeg): string => l.pick?.sport.toUpperCase() ?? "";

/**
 * Legs the slip reader saved with the wrong prop, fixed by what the slip really says (the user's word).
 * Dec 20: "Breece Hall 9+ Points" was 9+ rushing attempts.
 */
const LEG_FIXES: Array<{ date: string; player: string; from: string; line: number; to: string }> = [
  { date: "2026-12-20", player: "breece hall", from: "points", line: 8.5, to: "rushAtt" },
];
/** Ticket amounts fixed on the user's word. Dec 20: the $20 SGP (LaPorta, Hockenson, Cousins) pays $37.47, so it wins $17.47. */
const TICKET_FIXES: Array<{ date: string; stake: number; leg: string; from: number; to: number }> = [
  { date: "2026-12-20", stake: 20, leg: "hockenson", from: 17.54, to: 17.47 },
];
export function fixLegs(list: Ticket[]): boolean {
  let changed = false;
  for (const t of list) {
    const fix = TICKET_FIXES.find((f) => f.date === t.date && f.stake === t.stake && Math.abs(t.toWin - f.from) < 0.005 && t.legs.some((l) => l.player.toLowerCase().includes(f.leg)));
    if (fix) { t.toWin = fix.to; changed = true; }
  }
  for (const t of list) for (const l of t.legs) {
    const fix = LEG_FIXES.find((f) => f.date === t.date && f.player === l.player.trim().toLowerCase() && f.from === l.market && f.line === l.line);
    if (fix && l.manual == null) { l.market = fix.to; delete l.pick; changed = true; }
  }
  return changed;
}

export async function renderMyPlays(view: HTMLElement): Promise<void> {
  clear(view);
  dayCache.clear();
  let tickets = loadTickets();
  if (fixLegs(tickets)) saveTickets(tickets);
  let filter: "all" | "open" | "won" | "lost" = "all";
  let adding = false;
  /** A slip picked with the big Add button, waiting for the add panel to read it. */
  let pending: Blob | null = null;
  const body = h("div", { class: "tk-body" });
  const quickPick = h("input", { type: "file", accept: "image/*", hidden: true, onchange: () => { const f = quickPick.files?.[0]; quickPick.value = ""; if (f) { pending = f; adding = true; void draw(); } } });
  const liveNote = h("span", { class: "mp-live" });
  view.append(h("div", { class: "mp-head" }, h("h2", {}, "My plays"), liveNote), quickPick, body);

  /** Team legs (spread, total, team total, moneyline): the score from the named team's side, read from the game's live feed. */
  interface TeamInfo { score: { team: number; opp: number }; status: GameStatus; sport: string }
  const teamInfo = new Map<TicketLeg, TeamInfo>();
  const teamRes = new Map<TicketLeg, LegResult>();
  const teamBoxes = new Map<TicketLeg, HTMLElement>();
  let lastData: Map<string, DayData> = new Map();
  const liveCache = new Map<number, ReturnType<typeof loadGameLive>>();
  const norm = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  async function readTeamLeg(t: Ticket, l: TicketLeg, data: DayData): Promise<TeamInfo | undefined> {
    // The game: the named team's tracked picks, or (for a game total) the game of another leg on the same ticket.
    const want = norm(l.player);
    const named = (x: Candidate): boolean => !!x.teamName && !!want && (norm(x.teamName).includes(want) || want.includes(norm(x.teamName)));
    let c = l.market === "total" ? undefined : data.cands.find(named);
    if (!c) {
      const other = t.legs.map((x) => (isTeamLeg(x) ? undefined : x.pick ?? matchLeg(x, data.cands))).find(Boolean);
      c = other ? data.cands.find((x) => x.id === other.id) : undefined;
    }
    if (!c) return undefined;
    let p = liveCache.get(c.gameId);
    if (!p) { p = loadGameLive(c.sport as "nba" | "nfl" | "nhl", c.gameId, { team: c.team, opponent: c.opponent, start: c.gameStart }); liveCache.set(c.gameId, p); }
    const g = await p;
    const sc = g && g.status.state !== "pre" ? parseScore(g.status.score) : null;
    if (!g || !sc || c.home == null) return undefined;
    // The pick's own team is the one the feed's home/away is read against; flip it when the leg names the other team.
    const pickIsNamed = l.market === "total" || named(c);
    const mineHome = pickIsNamed ? c.home : !c.home;
    return { score: mineHome ? { team: sc.home, opp: sc.away } : { team: sc.away, opp: sc.home }, status: g.status, sport: c.sport };
  }
  async function loadTeamLegs(list: Ticket[], data: Map<string, DayData>): Promise<void> {
    liveCache.clear();
    teamInfo.clear();
    teamRes.clear();
    await Promise.all(list.flatMap((t) => t.legs.filter((l) => isTeamLeg(l) && l.manual == null).map(async (l) => {
      const info = await readTeamLeg(t, l, data.get(t.date)!).catch(() => undefined);
      if (!info) return;
      teamInfo.set(l, info);
      if (info.status.state === "post") teamRes.set(l, gradeTeamLeg(l, { away: info.score.opp, home: info.score.team }, true));
    })));
  }
  /** Props that are not our picks, in any sport: read from that day's box scores, so they grade themselves. */
  const boxInfo = new Map<TicketLeg, { actual: number; status: GameStatus; sport: BoxSport }>();
  const boxRes = new Map<TicketLeg, LegResult>();
  const boxDays = new Map<string, Promise<BoxGame[]>>();
  const isBoxLeg = (l: TicketLeg, data: DayData): boolean => !isTeamLeg(l) && boxSportsFor(l.market).length > 0 && !(l.pick ?? matchLeg(l, data.cands));
  const boxDay = (sport: BoxSport, date: string): Promise<BoxGame[]> => {
    let p = boxDays.get(`${sport}|${date}`);
    if (!p) { p = loadBoxDay(sport, date).catch(() => []); boxDays.set(`${sport}|${date}`, p); }
    return p;
  };
  async function loadBoxLegs(list: Ticket[], data: Map<string, DayData>): Promise<void> {
    boxDays.clear();
    boxInfo.clear();
    boxRes.clear();
    await Promise.all(list.flatMap((t) => t.legs.filter((l) => l.manual == null && isBoxLeg(l, data.get(t.date)!)).map(async (l) => {
      // Points and assists could be basketball or hockey: look in each sport the market belongs to.
      const days = await Promise.all(boxSportsFor(l.market).map((s) => boxDay(s, t.date)));
      // His team from any of our lists that day, so he is placed in his game before he has a line in the box score.
      const cand = data.get(t.date)!.cands.find((c) => fullNameKey(c.player) === fullNameKey(l.player));
      const sport = cand && boxSportsFor(l.market).includes(cand.sport as BoxSport) ? cand.sport as BoxSport : undefined;
      const found = findInDay(days.flat(), l.player, l.market, cand?.team, sport);
      if (!found || found.status.state === "pre") return;
      const actual = found.actual;
      boxInfo.set(l, { actual, status: found.status, sport: found.sport });
      // Only football grades a player the box never listed (no catch is zero catches); in basketball and hockey he did not play.
      if (found.status.state === "post" && (found.played || found.sport === "nfl")) boxRes.set(l, l.side === "over" ? (actual > l.line ? "win" : actual < l.line ? "loss" : "push") : (actual < l.line ? "win" : actual > l.line ? "loss" : "push"));
    })));
  }
  /**
   * Each NBA and NFL leg's line on the game's injury report, and whether he has played yet, for recent tickets.
   * Dec 20: "Herro is out with back spasms ... he will void from ticket and the price will readjust for remaining plays".
   */
  interface LegStatus { inj?: Injury; known: boolean; played: boolean; state: GameStatus["state"]; sport: BoxSport }
  const legStatus = new Map<TicketLeg, LegStatus>();
  const INJ_SPORTS: BoxSport[] = ["nba", "nfl"];
  async function loadLegStatus(list: Ticket[], data: Map<string, DayData>): Promise<void> {
    legStatus.clear();
    const since = easternDate(new Date(Date.now() - 86_400_000).toISOString());
    await Promise.all(list.filter((t) => t.date >= since).flatMap((t) => t.legs.filter((l) => !isTeamLeg(l) && !l.voided).map(async (l) => {
      const d = data.get(t.date)!;
      const ref = l.pick ?? matchLeg(l, d.cands);
      const sports = ref ? INJ_SPORTS.filter((s) => s === ref.sport) : boxSportsFor(l.market).filter((s) => INJ_SPORTS.includes(s));
      if (!sports.length) return;
      const games = (await Promise.all(sports.map((s) => boxDay(s, t.date)))).flat();
      if (!games.length) return;
      const cand = d.cands.find((c) => fullNameKey(c.player) === fullNameKey(l.player));
      const sport = (cand && INJ_SPORTS.includes(cand.sport as BoxSport) ? cand.sport : sports[0]) as BoxSport;
      const found = findInDay(games, l.player, l.market, ref?.team ?? cand?.team, sport);
      const inj = injuryInDay(games, l.player);
      const game = games.find((g) => g.gameId === (ref ? String(ref.gameId) : found?.gameId)) ?? inj?.game;
      if (!game) return;
      legStatus.set(l, { inj: inj?.injury, known: !!game.injuries, played: !!found?.played, state: game.status.state, sport: game.sport });
    })));
  }
  /** Why a leg is void (the player is out, or the game ended without him), or undefined while he can still play. */
  const voidReason = (l: TicketLeg): string | undefined => {
    if (l.voided) return l.voided;
    const st = legStatus.get(l);
    if (!st || st.played) return undefined;
    if (st.inj && injuryLevel(st.inj.status) === "out") return injuryText(st.inj);
    // An NBA box score lists everyone who logged minutes, so a final without him means he never played.
    if (st.sport === "nba" && st.state === "post" && st.known) return "Did not play";
    return undefined;
  };
  /** Keep a void once his game is under way, so the ticket stays settled the same way after the injury list is gone. */
  function saveVoids(list: Ticket[]): void {
    let changed = false;
    for (const t of list) for (const l of t.legs) {
      const st = legStatus.get(l);
      const why = voidReason(l);
      if (why && !l.voided && l.manual == null && st && st.state !== "pre") { l.voided = why; changed = true; }
    }
    if (changed) saveTickets(list);
  }
  const boxEls = new Map<TicketLeg, HTMLElement>();
  function drawBoxLeg(el: HTMLElement, l: TicketLeg): void {
    const bi = boxInfo.get(l);
    if (!bi) return;
    showProp(el, { id: "", sport: bi.sport, player: l.player, market: l.market, line: l.line, side: l.side } as unknown as HandedPick, { status: bi.status, stat: () => bi.actual });
  }
  /** Refresh box-score legs while their games are on, as our picks' rows are. */
  let boxTimer: ReturnType<typeof setInterval> | undefined;
  function watchBoxLegs(): void {
    if (boxTimer) clearInterval(boxTimer);
    boxTimer = setInterval(() => {
      if (!view.isConnected) { clearInterval(boxTimer); return; }
      if (![...boxInfo.values()].some((b) => b.status.state === "in")) return;
      const wasFinal = new Set([...boxRes.keys()]);
      void loadBoxLegs(tickets, lastData).then(() => {
        // A leg that just went final changes the ticket, so redraw; otherwise just update the live lines.
        if ([...boxRes.keys()].some((l) => !wasFinal.has(l))) { void draw(); return; }
        for (const [l, el] of boxEls) if (el.isConnected) drawBoxLeg(el, l);
      });
    }, 30_000);
  }
  /** Read the injury reports again every five minutes while a recent ticket is open. */
  let injTimer: ReturnType<typeof setInterval> | undefined;
  function watchInjuryReport(): void {
    if (injTimer) return;
    injTimer = setInterval(() => {
      if (!view.isConnected) { clearInterval(injTimer); injTimer = undefined; return; }
      if (adding || document.hidden || legStatus.size === 0) return;
      void draw();
    }, 300_000);
  }
  /** Fill a team leg's live line and bar: the score, and how far the bet is from landing. */
  function showTeamLeg(box: HTMLElement, l: TicketLeg): void {
    const info = teamInfo.get(l);
    const trend = info ? trendLive({ market: TREND_OF[l.market]!, side: l.side, line: l.line, sport: info.sport as "nba" | "nfl" | "nhl" }, info.score, info.status) : null;
    box.hidden = !trend;
    box.className = `s-live live-${trend?.tone ?? "wait"}`;
    box.textContent = "";
    if (!trend || !info) return;
    const { team, opp } = info.score;
    const scale = { nfl: 14, nba: 15, nhl: 3 }[info.sport as "nfl" | "nba" | "nhl"] ?? 10;
    let fill: number, mark: number;
    if (l.market === "spread" || l.market === "moneyline") {
      const margin = team - opp + (l.market === "spread" ? l.line : 0);
      fill = Math.max(0, Math.min(1, (margin / scale + 1) / 2));
      mark = 0.5;
    } else {
      const now = l.market === "total" ? team + opp : team;
      const goal = l.side === "over" ? Math.floor(l.line) + 1 : l.line;
      const top = Math.max(goal, now) * 1.05 || 1;
      fill = Math.min(1, now / top);
      mark = Math.min(1, goal / top);
    }
    const bar = h("div", { class: "s-bar" }, h("i", { style: `width:${Math.round(fill * 100)}%` }), h("b", { style: `left:${Math.round(mark * 100)}%`, title: "What the bet needs" }));
    box.append(h("span", {}, `${trend.text}${info.status.score ? ` · ${info.status.score}` : ""}`), bar);
  }
  const resultOf = (t: Ticket, data: DayData) => (l: TicketLeg): LegResult | undefined => {
    if (isTeamLeg(l)) return teamRes.get(l) ?? l.manual;
    if (voidReason(l)) return l.manual ?? "push";
    if (boxRes.has(l)) return l.manual ?? boxRes.get(l);
    const ref = l.pick ?? matchLeg(l, data.cands);
    return ref ? data.grades.get(ref.id) ?? l.manual : l.manual;
  };

  async function draw(): Promise<void> {
    const dates = [...new Set(tickets.map((t) => t.date))];
    const data = new Map(await Promise.all(dates.map(async (d) => [d, await getDay(d)] as const)));
    lastData = data;
    await Promise.all([loadTeamLegs(tickets, data), loadBoxLegs(tickets, data).then(() => loadLegStatus(tickets, data))]);
    saveVoids(tickets);
    const rows = tickets.map((ticket) => ({ ticket, settled: settleTicket(ticket, resultOf(ticket, data.get(ticket.date)!)) }));
    const rec = recordOf(rows);
    clear(body);
    const roi = rec.staked ? `${rec.profit >= 0 ? "+" : ""}${Math.round((rec.profit / rec.staked) * 100)}%` : "–";
    const done = rec.won + rec.lost;
    const hitPct = done ? Math.round((rec.won / done) * 100) : null;
    liveNote.textContent = rec.open ? `${rec.open} ticket${rec.open === 1 ? "" : "s"} still live` : "";
    const sticker = (cls: string, label: string, big: string, small: string): HTMLElement =>
      h("div", { class: `mp-sticker ${cls}` }, h("div", { class: "mp-st-label" }, label), h("div", { class: "mp-st-big" }, big), h("div", { class: "mp-st-small" }, small));
    body.append(h("div", { class: "mp-stickers" },
      sticker("profit", "Profit", money(rec.profit), `on $${rec.staked.toFixed(2)} staked`),
      sticker("record", "Record", `${rec.won}–${rec.lost}${rec.voided ? `–${rec.voided}` : ""}`, hitPct == null ? "no finished tickets yet" : `${hitPct}% of tickets cashed`),
      sticker("roi", "ROI", roi, "return on stake"),
      sticker("units", "Units", `${rec.units >= 0 ? "+" : ""}${rec.units.toFixed(2)}u`, "profit ÷ each stake")));
    body.append(h("div", { class: "mp-split" },
      h("div", { class: "mp-split-top" }, h("span", {}, `Won ${rec.won}`), h("span", {}, `Lost ${rec.lost}`)),
      h("div", { class: "mp-split-bar", role: "img", "aria-label": `${rec.won} won, ${rec.lost} lost` },
        done ? h("div", { class: "w", style: `width:${(rec.won / done) * 100}%` }) : null,
        done ? h("div", { class: "l", style: `width:${(rec.lost / done) * 100}%` }) : null)));
    body.append(h("div", { class: "mp-actions" },
      h("button", { type: "button", class: "mp-add", onclick: () => quickPick.click() }, "Add slip from photo"),
      h("button", { type: "button", class: "mp-type", "aria-pressed": String(adding), onclick: () => { adding = !adding; void draw(); } }, adding ? "Close" : "Type by hand")));
    if (adding) body.append(addPanel());
    const chips = h("div", { class: "mp-seg" });
    for (const [id, label] of [["all", "All"], ["open", "Open"], ["won", "Won"], ["lost", "Lost"]] as const) {
      chips.append(h("button", { type: "button", class: `mp-seg-${id}`, "aria-pressed": String(filter === id), onclick: () => { filter = id; void draw(); } }, label));
    }
    body.append(chips);
    const shown = rows.filter((r) => filter === "all" || (filter === "open" ? r.settled.state === "pending" : filter === "won" ? r.settled.state === "win" : r.settled.state === "loss"))
      .sort((a, b) => b.ticket.date.localeCompare(a.ticket.date) || b.ticket.createdAt.localeCompare(a.ticket.createdAt));
    if (shown.length === 0) body.append(h("p", { class: "empty" }, tickets.length ? "No tickets in this filter." : "No tickets yet. Tap Add slip from photo."));
    const livePicks: HandedPick[] = [];
    // Games already read for recent tickets, so a finished leg's bar can show the final score too.
    const games = new Map((await Promise.all([...boxDays.values()])).flat().map((g) => [g.gameId, g] as const));
    boxEls.clear();
    teamBoxes.clear();
    for (const { ticket, settled } of shown) {
      const d = data.get(ticket.date)!;
      const res = resultOf(ticket, d);
      const legRows = ticket.legs.map((l) => {
        const ref = l.pick ?? matchLeg(l, d.cands);
        const r = res(l);
        const open = r == null;
        if (ref && open && settled.state === "pending") livePicks.push({ ...ref, player: l.player, market: l.market, line: l.line, side: l.side, kind: "streak", createdAt: "", modelProb: 0, limitOdds: 0, mean: 0 } as unknown as HandedPick);
        const live = h("div", { class: "s-live", hidden: true });
        if (isTeamLeg(l)) { teamBoxes.set(l, live); showTeamLeg(live, l); }
        const boxLeg = isBoxLeg(l, d);
        const why = r === "push" ? voidReason(l) : undefined;
        const bi = why ? undefined : boxInfo.get(l);
        // His game status from the injury report: red OUT, yellow doubtful or questionable, green when the report does not list him.
        const st = legStatus.get(l);
        const lvl = st?.inj ? injuryLevel(st.inj.status) : null;
        const tag = why ? h("span", { class: "s-inj inj-out" }, `VOID · ${why}`)
          : settled.state !== "pending" || !st || st.played ? null
          : lvl ? h("span", { class: `s-inj inj-${lvl}` }, injuryText(st.inj!))
          : st.known ? h("span", { class: "s-inj inj-ok" }, st.inj ? `Active · ${st.inj.status}` : "Active") : null;

        // Before the game the box has no line yet, but a prop that only one sport has (receiving yards) names it anyway.
        const only = boxLeg ? boxSportsFor(l.market) : [];
        const meta = [SPORT_OF(l) || (bi ? bi.sport.toUpperCase() : only.length === 1 ? only[0]!.toUpperCase() : ""), l.price != null ? odds(l.price) : ""].filter(Boolean).join(" · ");
        const el = h("div", { class: "tk-leg mp-leg", "data-pick-id": ref?.id ?? "" },
          h("div", { class: "tk-top" }, h("div", {}, h("div", { class: "mp-leg-name" }, `${l.player} ${legLabel(l)}`), meta ? h("div", { class: "mp-leg-meta" }, meta) : null, tag),
            h("span", { class: `mp-pill ${r ?? "open"}` }, r === "win" ? "HIT" : r === "loss" ? "MISSED" : r === "push" ? (why ? "VOID" : "PUSH") : "OPEN")),
          live,
          // A leg that grades from the box score shows no buttons; only one the box never found after its day is over can be marked by hand.
          !ref && open && settled.state === "pending" && (!boxLeg || (!bi && ticket.date < easternDate(new Date().toISOString()))) ? h("div", { class: "tk-manual" }, h("span", { class: "muted" }, isTeamLeg(l) ? "Team bet: grades itself from the final score, or mark it yourself" : boxLeg ? "Not found in the box score: mark it yourself" : "Not a tracked pick: mark it yourself"),
            ...(["win", "loss", "push"] as const).map((v) => h("button", { type: "button", class: "chip", onclick: () => { l.manual = v; saveTickets(tickets); void draw(); } }, v === "win" ? "Won" : v === "loss" ? "Lost" : "Push"))) : null);
        if (ref && open && settled.state === "pending") applyCached(el, { ...ref, player: l.player, market: l.market, line: l.line, side: l.side } as unknown as HandedPick);
        // Box-score legs draw the same live line as our picks: the number so far, the bar and the score.
        if (bi) { boxEls.set(l, el); drawBoxLeg(el, l); }
        // A graded pick keeps its bar with the final number. Dec 21: "Why are all these prop tracking Bars missing".
        else if (ref && r != null && !why && d.actual.has(ref.id)) {
          const g = games.get(String(ref.gameId));
          const status: GameStatus = g && g.status.state === "post" ? g.status : { state: "post", detail: "Final", frac: 1 };
          const n = d.actual.get(ref.id)!;
          showProp(el, { id: ref.id, sport: ref.sport, player: l.player, market: l.market, line: l.line, side: l.side } as unknown as HandedPick, { status, stat: () => n });
        }
        return { el, r };
      });
      const kind = ticket.legs.length === 1 ? "Single" : `${ticket.legs.length}-leg parlay`;
      // A void leg drops out and the ticket pays on the legs left, as Hard Rock reprices it.
      const rp = settled.state === "loss" ? null : repriceVoid(ticket, (l) => res(l) === "push" && !!voidReason(l));
      const gone = rp ? ticket.legs.filter((l) => !rp.left.includes(l)).map((l) => l.player).join(" and ") : "";
      const foot = !rp ? `$${ticket.stake.toFixed(2)} to win $${ticket.toWin.toFixed(2)}${settled.approx ? " · payout estimated after a pushed leg" : ""}`
        : rp.left.length === 0 ? `Every leg is void, so the $${ticket.stake.toFixed(2)} stake comes back`
        : rp.toWin != null ? `$${ticket.stake.toFixed(2)} to win ${rp.estimate ? "about " : ""}$${rp.toWin.toFixed(2)} (was $${ticket.toWin.toFixed(2)}) · ${gone} void, paid on the ${rp.left.length} leg${rp.left.length === 1 ? "" : "s"} left${rp.estimate ? " · Hard Rock prices a same-game parlay a little lower, so check the slip" : ""}`
        : `$${ticket.stake.toFixed(2)} stake · ${gone} void · Hard Rock sets the new payout, and a leg left has no saved price to work it out`;
      const status = settled.state === "pending" ? "OPEN" : settled.state === "void" ? "VOID" : money(settled.profit);
      body.append(h("article", { class: `tk mp-tk ${settled.state}` },
        h("div", { class: "mp-tk-head" },
          h("div", {}, h("div", { class: "mp-tk-kind" }, kind), h("div", { class: "mp-tk-date" }, niceDate(ticket.date))),
          h("div", { class: "mp-tk-right" }, h("div", { class: "mp-tk-odds" }, odds(rp?.odds ?? ticketOdds(ticket)), rp?.odds != null ? h("span", { class: "mp-was" }, ` was ${odds(ticketOdds(ticket))}`) : null), h("div", { class: "mp-tk-status" }, status))),
        h("div", { class: "mp-strip", "aria-hidden": "true" }, ...legRows.map(({ r }) => h("div", { class: r ?? "open" }))),
        ...legRows.map(({ el }) => el),
        h("div", { class: "mp-tk-foot" }, h("span", {}, foot),
          h("button", { type: "button", class: "mp-del", onclick: () => { if (confirm("Delete this ticket?")) { tickets = tickets.filter((t) => t.id !== ticket.id); saveTickets(tickets); void draw(); } } }, "Delete"))));
    }
    watchProps(view, () => livePicks);
    watchBoxLegs();
    watchInjuryReport();
    body.append(h("div", { class: "tk-backup" },
      h("button", { type: "button", class: "chip", onclick: () => {
        const a = h("a", { href: URL.createObjectURL(new Blob([JSON.stringify({ tickets }, null, 1)], { type: "application/json" })), download: `juice-box-tickets-${easternDate(new Date().toISOString())}.json` });
        a.click();
      } }, "Export backup"),
      h("label", { class: "chip" }, "Import backup", h("input", { type: "file", accept: "application/json,.json", hidden: true, onchange: async (e: Event) => {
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
    /** Read a slip picture (picked from Photos) and fill in the form. The picture is read on the phone and never uploaded. */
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
        const missing = draft.expected != null ? draft.expected - draft.legs.length : 0;
        // The slip says how many legs it has: any the reader missed get an empty row to fill in, so none is forgotten.
        for (let k = 0; k < missing; k++) draft.legs.push({ player: "", market: "points", line: 0.5, side: "over" });
        status.textContent = draft.legs.length === 0 ? "I could not read any legs from that picture. Type them in below."
          : `Read ${draft.legs.length - Math.max(0, missing)} of ${draft.expected ?? draft.legs.length} leg${draft.legs.length === 1 ? "" : "s"}.${missing > 0 ? ` ${missing} empty row${missing === 1 ? " is" : "s are"} added below: fill ${missing === 1 ? "it" : "them"} in from the slip.` : ""}${draft.unsureLegs ? " Check the prop on the legs marked Points: the picture did not show what they were." : " Check each one below."}`;
      } catch (err) {
        status.textContent = `I could not read that picture (${err instanceof Error ? err.message : "unknown error"}). Type the legs in below instead.`;
      }
      drawForm();
    };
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
    panel.append(h("h3", {}, "Add a ticket"), status, form);
    return panel;
  }
  await draw();
  // Keep team bets current while their games are on: refresh the score every 30 seconds, and redraw when one finishes.
  const timer = setInterval(() => {
    if (!view.isConnected) { clearInterval(timer); return; }
    if (document.hidden || teamBoxes.size === 0) return;
    const before = teamRes.size;
    void loadTeamLegs(tickets, lastData).then(() => {
      if (teamRes.size !== before) void draw();
      else for (const [l, box] of teamBoxes) showTeamLeg(box, l);
    });
  }, 30_000);
}
