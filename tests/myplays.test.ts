// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderMyPlays } from "../src/ui/myplays";

const ticket = { id: "t1", createdAt: "2026-12-12T20:00:00Z", date: "2026-12-12", stake: 10, toWin: 26.2, legs: [{ player: "Some Skater", market: "sog", line: 1.5, side: "over" }] };
beforeEach(() => {
  localStorage.clear();
  localStorage.setItem("juicebox.tickets.v1", JSON.stringify([ticket]));
  vi.stubGlobal("fetch", async () => ({ ok: false, json: async () => null }));
});

describe("my plays tab", () => {
  it("shows an open ticket, lets a leg that is not tracked be marked won, and updates the record", async () => {
    const view = document.createElement("div");
    document.body.append(view);
    await renderMyPlays(view);
    expect(view.textContent).toContain("0–0");
    expect(view.textContent).toContain("1 ticket still live");
    const won = [...view.querySelectorAll<HTMLButtonElement>(".tk-manual button")].find((b) => b.textContent === "Won")!;
    won.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(view.textContent).toContain("1–0");
    expect(view.textContent).toContain("+$26.20");
    expect(view.textContent).toContain("100% of tickets cashed");
  });
  it("starts empty with a prompt to add a ticket", async () => {
    localStorage.clear();
    const view = document.createElement("div");
    document.body.append(view);
    await renderMyPlays(view);
    expect(view.textContent).toContain("No tickets yet");
  });
  it("saves a typed-in ticket from stake and odds alone", async () => {
    localStorage.clear();
    const view = document.createElement("div");
    document.body.append(view);
    await renderMyPlays(view);
    const btn = (t: string) => [...view.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === t)!;
    btn("Type by hand").click();
    await new Promise((r) => setTimeout(r, 20));
    btn("+ Add a leg").click();
    const set = (label: string, v: string) => { const el = view.querySelector<HTMLInputElement>(`[aria-label="${label}"]`)!; el.value = v; el.dispatchEvent(new Event("change", { bubbles: true })); };
    set("Player", "Devin Vassell");
    set("Line", "1.5");
    set("Stake", "5");
    set("Ticket odds", "103");
    btn("Save ticket").click();
    await new Promise((r) => setTimeout(r, 50));
    expect(view.querySelector(".mp-tk-kind")?.textContent).toBe("Single");
    expect(view.querySelector(".mp-tk-odds")?.textContent).toBe("+103");
    expect(view.textContent).toContain("$5.00 to win $5.15");
    expect(JSON.parse(localStorage.getItem("juicebox.tickets.v1")!)).toHaveLength(1);
  });
});
