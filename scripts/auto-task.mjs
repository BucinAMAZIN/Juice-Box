// Decide what an outside timer's run should do (task "auto"), so it can call every 30 minutes and only work when due.
// Picks: once after each picks time below (UTC, the same times as GitHub's own schedule) that has no picks run since.
// Grade: in the grading hours. Otherwise idle, which skips the whole run.
import { existsSync, readFileSync } from "node:fs";

const PICK_SLOTS = ["13:47", "14:37", "17:23", "18:43", "21:37"];
const now = new Date(process.env.NOW ?? Date.now());
let lastPicks = 0;
try {
  const path = "public/data/streaks/index.json";
  if (existsSync(path)) lastPicks = Date.parse(JSON.parse(readFileSync(path, "utf8")).updatedAt) || 0;
} catch { /* no record: picks are due */ }
const day = now.toISOString().slice(0, 10);
const due = PICK_SLOTS.map((s) => Date.parse(`${day}T${s}:00Z`)).filter((t) => t <= now.getTime());
const latest = due.length ? Math.max(...due) : 0;
const h = now.getUTCHours();
const grading = (h >= 8 && h < 11) || h >= 17 || h < 5;
const task = latest && lastPicks < latest ? "picks" : grading ? "grade" : "idle";
console.error(`auto: now ${now.toISOString()}, last picks ${lastPicks ? new Date(lastPicks).toISOString() : "none"}, picks due since ${latest ? new Date(latest).toISOString() : "none today"} -> ${task}`);
process.stdout.write(`task=${task}\n`);
