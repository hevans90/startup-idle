/**
 * THE FOCUS, KEPT where the player is asked to look: a dialog or a full screen
 * takes it as it comes up, keeps Tab inside, and gives it back when it goes —
 * so a key never presses a button of the game behind it. @see Dialog
 */
import { useEffect, useRef, type RefObject } from "react";

const FOCUSABLE = "button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]";

/** What Tab stops at inside a box, in order: not what is hidden, nor what is left to the arrow keys. */
export const stopsIn = (box: ParentNode): HTMLElement[] =>
  [...box.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.getAttribute("tabindex") !== "-1" && (el.checkVisibility?.() ?? true));

/** Whether a box is the topmost of the dialogs up. */
export const isTopDialog = (box: Element | null): boolean => {
  const open = document.querySelectorAll("[role=dialog][aria-modal=true]");
  return !!box && open[open.length - 1] === box;
};

/** Whether an Escape is for this dialog: one press shuts the topmost, and none under it. Taken, if it is. */
export function takesEscape(e: KeyboardEvent, box: Element | null): boolean {
  if (e.key !== "Escape" || e.defaultPrevented || !isTopDialog(box)) return false;
  e.preventDefault();
  return true;
}

/**
 * Keep the focus in `box` while it is up. `first` is what takes it; none, and the
 * box itself does, so that Enter chooses nothing by accident. What has already
 * taken it inside (an `autoFocus`) is left with it.
 */
export function useFocusKept(box: RefObject<HTMLElement | null>, first?: (box: HTMLElement) => HTMLElement | null | undefined): void {
  const pick = useRef(first);
  pick.current = first;
  useEffect(() => {
    const el = box.current, back = document.activeElement as HTMLElement | null;
    if (el && !el.contains(back)) (pick.current?.(el) ?? el).focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => {
      const at = document.activeElement, on = box.current;
      if (e.key !== "Tab" || !on) return;
      const all = stopsIn(on);
      if (!all.length) { if (at === on) e.preventDefault(); return; }
      const a = all[0], z = all[all.length - 1];
      // Focus on nothing (the dimmed backdrop was pressed): back inside, not on through the page behind. Only the
      // topmost dialog does it; focus in something else — a popover of its own, over it — is left alone.
      if (!at || at === document.body) {
        if (isTopDialog(on)) { e.preventDefault(); (e.shiftKey ? z : a).focus(); }
        return;
      }
      if (e.shiftKey && (at === a || at === on)) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && at === z) { e.preventDefault(); a.focus(); }
    };
    // (Caught first: the wiki lets no key past it.)
    window.addEventListener("keydown", key, true);
    return () => { window.removeEventListener("keydown", key, true); back?.focus?.({ preventScroll: true }); };
  }, [box]);
}
