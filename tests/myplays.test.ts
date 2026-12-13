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
    expect(view.textContent).toContain("Tickets 0-0 · 1 open");
    const won = [...view.querySelectorAll<HTMLButtonElement>(".tk-manual button")].find((b) => b.textContent === "Won")!;
    won.click();
    await new Promise((r) => setTimeout(r, 20));
    expect(view.textContent).toContain("Tickets 1-0");
    expect(view.textContent).toContain("Profit +$26.20");
  });
  it("starts empty with a prompt to add a ticket", async () => {
    localStorage.clear();
    const view = document.createElement("div");
    document.body.append(view);
    await renderMyPlays(view);
    expect(view.textContent).toContain("No tickets yet");
  });
});
