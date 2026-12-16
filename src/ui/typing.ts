/** On iPhone the on-screen keyboard pushes the fixed bottom bar up over the page and it draws on top of the keys' edge. Hide the bar while a text box has focus. Pickers (select, date) are left out: iOS opens them without a keyboard and does not always report them closing, which left the bar hidden. */
const TEXT_BOX = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]):not([type=date]):not([type=time]):not([type=month]):not([type=week]):not([type=datetime-local]):not([type=color]), textarea";
export function hideBarWhileTyping(doc: Document = document): void {
  const root = doc.documentElement;
  const sync = () => { if (!doc.activeElement?.matches?.(TEXT_BOX)) root.classList.remove("typing"); };
  doc.addEventListener("focusin", (e) => { if ((e.target as Element | null)?.matches?.(TEXT_BOX)) root.classList.add("typing"); });
  doc.addEventListener("focusout", () => { setTimeout(sync, 50); });
  // Safety net: whatever happens, a tap anywhere else, a returning page or a change brings the bar back.
  doc.addEventListener("pointerdown", (e) => { if (!(e.target as Element | null)?.matches?.(TEXT_BOX)) setTimeout(sync, 50); });
  doc.addEventListener("change", () => setTimeout(sync, 50));
  doc.addEventListener("visibilitychange", sync);
  if (typeof window !== "undefined") window.addEventListener("pageshow", sync);
}
