/**
 * PRESSED TWICE TO ACT: the first press arms it, the next one acts. A second
 * press that comes at once — the other half of a double click, a key held
 * down — is not one: it stays armed, and waits for a press that was meant.
 * @see Button confirm, Choice confirm
 */
import { useEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";

/** Armed, a pointer's next press counts only after this long, ms. */
export const CONFIRM_GAP_MS = 600;
/** And it disarms on its own after this long, ms. */
const DISARM_MS = 4000;

export function useConfirm(asks: boolean) {
  const [armed, setArmed] = useState(false);
  const at = useRef(0);
  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), DISARM_MS);
    return () => window.clearTimeout(t);
  }, [armed]);
  return {
    armed,
    disarm: () => setArmed(false),
    /** What a press does: arms it, does nothing yet, or acts. */
    press: (e: MouseEvent): "arms" | "waits" | "acts" => {
      if (!asks) return "acts";
      if (!armed) { at.current = e.timeStamp; setArmed(true); return "arms"; }
      // (A press of a key has no `detail`: a key held down is stopped at the key.)
      if (e.detail > 0 && e.timeStamp - at.current < CONFIRM_GAP_MS) return "waits";
      setArmed(false);
      return "acts";
    },
    /** A key held down presses once. */
    keyDown: (e: KeyboardEvent) => { if (asks && e.repeat && (e.key === "Enter" || e.key === " ")) e.preventDefault(); },
  };
}
