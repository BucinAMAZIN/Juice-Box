/** On iPhone the on-screen keyboard pushes the fixed bottom bar up over the page and it draws on top of the keys' edge. Hide the bar while a text box has focus. */
const TEXT_BOX = "input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=file]):not([type=range]), textarea, select";
export function hideBarWhileTyping(doc: Document = document): void {
  doc.addEventListener("focusin", (e) => { if ((e.target as Element | null)?.matches?.(TEXT_BOX)) doc.documentElement.classList.add("typing"); });
  doc.addEventListener("focusout", () => { setTimeout(() => { if (!doc.activeElement?.matches?.(TEXT_BOX)) doc.documentElement.classList.remove("typing"); }, 50); });
}
