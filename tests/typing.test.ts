// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { hideBarWhileTyping } from "../src/ui/typing";

describe("bottom bar while typing", () => {
  it("hides when a text box has focus and returns after", async () => {
    hideBarWhileTyping();
    const input = document.createElement("input");
    input.type = "search";
    document.body.append(input);
    input.focus();
    expect(document.documentElement.classList.contains("typing")).toBe(true);
    input.blur();
    await new Promise((r) => setTimeout(r, 80));
    expect(document.documentElement.classList.contains("typing")).toBe(false);
  });
});
