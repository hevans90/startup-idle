/**
 * ESC PUTS AWAY ONE THING: a popover asked for, or up in a dialog, is that one thing, and the key goes no further —
 * not to the dialog, the tool in hand or the card behind it. The last to come up first. One that only the pointer's
 * resting brought up over the page is no reason to press twice: it goes, and the key goes on. @see Popover
 */
export type EscapeEntry = {
  /** Its content, on the page. */
  box: () => HTMLElement | null;
  /** Asked for, by a press or the keyboard's focus, not by the pointer passing. */
  asked: () => boolean;
  shut: (e: KeyboardEvent) => void;
};

const up: EscapeEntry[] = [];

/** Whether a popover is the thing Esc puts away. */
function takes(p: EscapeEntry): boolean {
  const box = p.box();
  if (!box) return false;
  const modals = [...document.querySelectorAll('[aria-modal="true"]')];
  // (Something come up over it since, further on in the page: the wiki, a tutorial's card. The key is that one's.)
  if (modals.some((m) => (box.compareDocumentPosition(m) & 4 /* DOCUMENT_POSITION_FOLLOWING */) !== 0)) return false;
  return p.asked() || modals.length > 0;
}

function onKey(e: KeyboardEvent): void {
  // (Taken already: a road or a pipe being drawn, called off. `cancelBubble` reads true once a listener has stopped it.)
  if (e.key !== "Escape" || e.isComposing || e.cancelBubble) return;
  const p = [...up].reverse().find(takes);
  if (!p) return;
  e.preventDefault();
  e.stopImmediatePropagation();
  p.shut(e);
}

/** A popover is up; returns the way to say it is gone. */
export function escapeShuts(p: EscapeEntry): () => void {
  if (!up.length) window.addEventListener("keydown", onKey, true);
  up.push(p);
  return () => {
    up.splice(up.indexOf(p), 1);
    if (!up.length) window.removeEventListener("keydown", onKey, true);
  };
}
