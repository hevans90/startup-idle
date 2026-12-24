/**
 * THE DEMO'S HAND, drawn: a ghost pointer over the page, a mouse beside it
 * with the button it holds lit (and the wheel, turning), a ripple at each
 * press, the line a drag leaves; and the keys it holds, lit, in the card.
 * @see playDemo
 */
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import type { Step } from "../../game/tutorial/demo";
import { playDemo, restingHand, type Hand } from "./demo-player";

const KEY_GLYPH: Record<string, string> = { ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓", Enter: "↵", Escape: "Esc" };
const glyph = (k: string) => KEY_GLYPH[k] ?? k.toUpperCase();

/** The hand, playing `steps` while mounted. Its keys go to `onKeys`, for the card to light. */
export function DemoHand({ steps, onKeys }: { steps: readonly Step[]; onKeys: (keys: ReadonlySet<string>) => void }) {
  const [hand, setHand] = useState<Hand>(restingHand);
  useEffect(() => playDemo(steps, setHand), [steps]);
  useEffect(() => { onKeys(hand.keys); }, [hand.keys, onKeys]);
  // WHAT IT IS OVER, ringed.
  useEffect(() => {
    const el = hand.over;
    if (!el || !hand.shown) return;
    el.classList.add("tutorial-ring");
    return () => el.classList.remove("tutorial-ring");
  }, [hand.over, hand.shown]);
  if (!hand.shown) return null;
  return createPortal(
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[95]">
      {hand.trail && hand.trail.points.length > 1 && (
        <svg className="absolute inset-0 h-full w-full">
          <polyline points={hand.trail.points.map((p) => p.join(",")).join(" ")} fill="none" stroke={hand.trail.colour}
            strokeWidth={10} strokeLinecap="round" strokeLinejoin="round" opacity={0.75} />
        </svg>
      )}
      {hand.presses > 0 && <div key={hand.presses} className="tutorial-press absolute h-12 w-12 rounded-full border-2" style={{ left: `calc(${hand.x}px - 1.5rem)`, top: `calc(${hand.y}px - 1.5rem)`, borderColor: "var(--ui-good)" }} />}
      <div className="absolute" style={{ left: hand.x, top: hand.y }}>
        {/* THE POINTER. */}
        <svg width="1.375rem" height="1.625rem" viewBox="0 0 22 26" className="drop-shadow-[0_1px_2px_rgb(0_0_0/0.8)]">
          <path d="M1 1 L1 20 L6 15.5 L9.5 24 L13 22.5 L9.5 14.5 L16 14.5 Z" fill="#fff" stroke="#05010c" strokeWidth="1.5" strokeLinejoin="round" />
        </svg>
        {/* THE MOUSE, what it holds down lit. */}
        <Mouse press={hand.press} wheel={hand.wheel} />
      </div>
    </div>,
    document.body,
  );
}

function Mouse({ press, wheel }: { press: Hand["press"]; wheel: Hand["wheel"] }) {
  const lit = "var(--ui-good)", off = "rgb(5 1 12 / 0.85)";
  return (
    <svg width="1.625rem" height="2.5rem" viewBox="0 0 26 40" className="absolute left-5 top-5">
      {wheel && <path d={wheel === "in" ? "M13 1 L9 6 L17 6 Z" : "M13 39 L9 34 L17 34 Z"} fill={lit} />}
      <path d="M13 8 C6 8 4 12 4 16 L4 28 C4 33 8 36 13 36 C18 36 22 33 22 28 L22 16 C22 12 20 8 13 8 Z" fill={off} stroke="#fff" strokeWidth="1.3" />
      <path d="M13 8 C6 8 4 12 4 16 L4 19 L13 19 Z" fill={press === "left" ? lit : "transparent"} />
      <path d="M13 8 C20 8 22 12 22 16 L22 19 L13 19 Z" fill={press === "right" ? lit : "transparent"} />
      <line x1="4" y1="19" x2="22" y2="19" stroke="#fff" strokeWidth="1" />
      <line x1="13" y1="8" x2="13" y2="19" stroke="#fff" strokeWidth="1" />
      <rect x="11" y="11" width="4" height="6" rx="2" fill={press === "middle" || wheel ? lit : "#fff"} />
    </svg>
  );
}

/** The keys a demo uses, as caps: lit while it holds them. */
export function DemoKeys({ steps, held }: { steps: readonly Step[]; held: ReadonlySet<string> }) {
  const keys = [...new Set(steps.flatMap((s) => (s.do === "keys" ? s.keys : [])))];
  if (!keys.length) return null;
  return (
    <div aria-hidden className="flex flex-wrap gap-1">
      {keys.map((k) => (
        <span key={k} className="min-w-7 border px-1.5 py-0.5 text-center font-display text-xs transition-colors duration-100"
          style={held.has(k) ? { borderColor: "var(--ui-good)", background: "var(--ui-good)", color: "#05010c" } : { borderColor: "rgb(255 255 255 / 0.35)" }}>
          {glyph(k)}
        </span>
      ))}
    </div>
  );
}
