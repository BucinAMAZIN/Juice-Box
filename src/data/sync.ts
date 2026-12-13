/**
 * Cloud sync: the tickets and settings every Juice Box install keeps, saved under one private sync code so the home-screen
 * app, Safari and other devices all end up with the same data. Each change is stamped; on a sync the newest change wins per
 * ticket and per setting, a deleted ticket stays deleted, and nothing is ever dropped just because another device is behind.
 * The cloud is a plain table (see README) reached with the project's public key; the sync code is what keeps it private.
 */
import type { Ticket } from "../engine/tickets";

export const SYNC_URL = "https://cuvxeqcbtstgcpzvjoum.supabase.co";
export const SYNC_KEY = "sb_publishable_TxENqxXXJBu3hIZ1andouQ_JhFLV_9Z";
export const TICKETS_KEY = "juicebox.tickets.v1";
/** The settings that follow you between installs. */
export const SETTING_KEYS = ["jb-filters", "juicebox.chart.window", "juicebox.daily3.sport"] as const;
/** This app has one user, so every install shares this code and syncs with no setup. It is in the page source, so it is private only as far as the site address is. */
export const SYNC_CODE = "mrdp35avj3xnhr5gqa9evxvc";
const CODE_KEY = "juicebox.sync.code";
const BASE_KEY = "juicebox.sync.base";
const LAST_KEY = "juicebox.sync.last";

export interface Blob {
  tickets: Record<string, { t: Ticket; at: number }>;
  gone: Record<string, number>;
  settings: Record<string, { v: string | null; at: number }>;
}
export const emptyBlob = (): Blob => ({ tickets: {}, gone: {}, settings: {} });

/** Merge two blobs: newest stamp wins per ticket and per setting; a delete beats a ticket older than it. */
export function mergeBlobs(a: Blob, b: Blob): Blob {
  const out = emptyBlob();
  for (const src of [a, b]) for (const [id, at] of Object.entries(src.gone)) out.gone[id] = Math.max(out.gone[id] ?? 0, at);
  for (const src of [a, b]) {
    for (const [id, e] of Object.entries(src.tickets)) {
      const have = out.tickets[id];
      if (!have || e.at > have.at) out.tickets[id] = e;
    }
  }
  for (const id of Object.keys(out.tickets)) if ((out.gone[id] ?? 0) >= out.tickets[id]!.at) delete out.tickets[id];
  for (const src of [a, b]) {
    for (const [k, e] of Object.entries(src.settings)) {
      const have = out.settings[k];
      if (!have || e.at > have.at) out.settings[k] = e;
    }
  }
  return out;
}

/** What this install holds now, stamped against what it held at the last sync (`base`): a changed or new thing gets `now`. */
export function stamp(base: Blob, tickets: Ticket[], settings: Record<string, string | null>, now: number): Blob {
  const out = emptyBlob();
  out.gone = { ...base.gone };
  const ids = new Set(tickets.map((t) => t.id));
  for (const id of Object.keys(base.tickets)) if (!ids.has(id)) out.gone[id] = Math.max(out.gone[id] ?? 0, now);
  for (const t of tickets) {
    const was = base.tickets[t.id];
    out.tickets[t.id] = was && JSON.stringify(was.t) === JSON.stringify(t) ? was : { t, at: now };
  }
  for (const [k, v] of Object.entries(settings)) {
    const was = base.settings[k];
    // A setting this device never touched claims no stamp, so another device's value always wins over "nothing".
    out.settings[k] = was && was.v === v ? was : { v, at: v == null && !was ? 0 : now };
  }
  return out;
}

const store = (): Storage | null => { try { return localStorage; } catch { return null; } };
const read = <T>(key: string, fallback: T): T => { try { const r = store()?.getItem(key); return r ? (JSON.parse(r) as T) : fallback; } catch { return fallback; } };

export const syncCode = (): string | null => SYNC_CODE;
export const lastSynced = (): number | null => { try { const n = Number(store()?.getItem(LAST_KEY)); return n > 0 ? n : null; } catch { return null; } };
/** Forget what this install last synced (its stamps), so the next sync treats everything as new. */
export function resetSyncState(): void {
  const s = store();
  if (!s) return;
  s.removeItem(CODE_KEY); s.removeItem(BASE_KEY); s.removeItem(LAST_KEY);
}
/** A long random code, 24 letters and digits with no look-alikes. */
export function newCode(rand: (n: number) => Uint8Array = (n) => crypto.getRandomValues(new Uint8Array(n))): string {
  const A = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from(rand(24), (b) => A[b % A.length]).join("");
}
export const cleanCode = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, "");

const headers = { apikey: SYNC_KEY, "content-type": "application/json" };
async function fetchRemote(code: string): Promise<Blob | null> {
  const res = await fetch(`${SYNC_URL}/rest/v1/sync?code=eq.${encodeURIComponent(code)}&select=data`, { headers });
  if (!res.ok) throw new Error(`Cloud read failed (${res.status})`);
  const rows = (await res.json()) as Array<{ data?: Partial<Blob> }>;
  const d = rows[0]?.data;
  return d ? { tickets: d.tickets ?? {}, gone: d.gone ?? {}, settings: d.settings ?? {} } : null;
}
async function putRemote(code: string, data: Blob): Promise<void> {
  const res = await fetch(`${SYNC_URL}/rest/v1/sync`, { method: "POST", headers: { ...headers, prefer: "resolution=merge-duplicates" }, body: JSON.stringify({ code, data, updated_at: new Date().toISOString() }) });
  if (!res.ok) throw new Error(`Cloud save failed (${res.status})`);
}

export interface SyncResult { changed: boolean; tickets: number }
let running: Promise<SyncResult | null> | null = null;

/** Sync now. Null when sync is off. Throws a plain message when the cloud cannot be reached; local data is untouched then. */
export function syncNow(now: () => number = Date.now): Promise<SyncResult | null> {
  if (running) return running;
  const code = syncCode();
  const s = store();
  if (!code || !s) return Promise.resolve(null);
  running = (async () => {
    const tickets = read<Ticket[]>(TICKETS_KEY, []).filter((t) => t && Array.isArray(t.legs));
    const settings: Record<string, string | null> = {};
    for (const k of SETTING_KEYS) settings[k] = s.getItem(k);
    const base = read<Blob>(BASE_KEY, emptyBlob());
    const mine = stamp(base, tickets, settings, now());
    const remote = (await fetchRemote(code)) ?? emptyBlob();
    const merged = mergeBlobs(mine, remote);
    const list = Object.values(merged.tickets).map((e) => e.t);
    // Keep this device's order, then add what came from elsewhere, newest first.
    const order = new Map(tickets.map((t, i) => [t.id, i]));
    list.sort((x, y) => (order.get(x.id) ?? -1) - (order.get(y.id) ?? -1) || y.createdAt.localeCompare(x.createdAt));
    const before = s.getItem(TICKETS_KEY);
    const after = JSON.stringify(list);
    let changed = false;
    if (before !== after && !(before == null && list.length === 0)) { s.setItem(TICKETS_KEY, after); changed = true; }
    for (const k of SETTING_KEYS) {
      const v = merged.settings[k]?.v ?? null;
      if (v !== settings[k]) { if (v == null) s.removeItem(k); else s.setItem(k, v); changed = true; }
    }
    if (JSON.stringify(merged) !== JSON.stringify(remote)) await putRemote(code, merged);
    s.setItem(BASE_KEY, JSON.stringify(merged));
    s.setItem(LAST_KEY, String(now()));
    return { changed, tickets: list.length };
  })().finally(() => { running = null; });
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
/** Start syncing: now, when the page comes back to the front, and a few seconds after any change. `onNew` is told when other devices changed something here. */
export function startSync(onNew: () => void, onState: (s: "ok" | "error", message?: string) => void = () => {}): void {
  const run = async () => {
    if (!syncCode()) return;
    try { const r = await syncNow(); if (r?.changed) onNew(); onState("ok"); } catch (e) { onState("error", e instanceof Error ? e.message : "Could not reach the cloud"); }
  };
  window.addEventListener("jb-changed", () => { clearTimeout(timer); timer = setTimeout(() => void run(), 2500); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) void run(); });
  void run();
}
