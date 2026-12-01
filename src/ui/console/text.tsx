/**
 * THE CONSOLE'S TEXT: arwes's text effects (`@arwes/text`), once, as a piece
 * appears — a title DECIPHERED in, words typed in as a SEQUENCE (in place: laid out
 * whole from the first, so nothing moves as it types) — or plain.
 * `auto` deciphers only once the console's decoration has reached it (from
 * the Manager); calm, the text is simply there. Plays again when the text
 * changes; under StrictMode's second mount it starts over cleanly.
 * @see Frame, ui/motion
 */
import { useEffect, useRef, type RefObject } from "react";

import { useConsoleMotion } from "../motion";
import { ASSEMBLE } from "./frame";

/** Characters a second it types at, and the longest a line takes, seconds; how long a title takes to decipher. */
const TYPED = 60;
const LONGEST = 4;
const DECIPHER = 0.8;

/** How fast the AI's own words type: slow enough to read as they come. @see Transmission, the negotiation */
export const TALK_CPS = 30;
/**
 * Seconds a panel takes to arrive — its frame drawn, its arrival glitch over
 * — before its first words should start. @see useGlitch, Frame
 */
export const SETTLE = ASSEMBLE + 0.25;

/** The package, fetched the first time text plays: it is not in the main bundle. */
let arwesText: Promise<typeof import("@arwes/text")> | null = null;
const loadText = () => (arwesText ??= import("@arwes/text"));

/** How many titles are deciphering now: one at a time on screen — one that comes while another plays is simply there. */
let deciphering = 0;

export type TextMode = "decipher" | "sequence" | "auto" | "plain";

export function Text({ text, mode = "auto", as = "span", className, onDone, delay = 0, cps = TYPED }: {
  text: string;
  /** Deciphered, typed, deciphered when the console has got that far, or plain. */
  mode?: TextMode;
  as?: "span" | "p" | "h1" | "h2" | "h3" | "div";
  className?: string;
  /** When it has all arrived: the next line may start. */
  onDone?: () => void;
  /** Seconds it waits, hidden, before it plays: a panel still arriving. @see SETTLE */
  delay?: number;
  /** Characters a second it types at. */
  cps?: number;
}) {
  const root = useRef<HTMLElement>(null);
  const content = useRef<HTMLSpanElement>(null);
  const motion = useConsoleMotion();
  const plays = mode === "auto" ? motion.deciphers : mode !== "plain" && !motion.calm;
  const effect = mode === "sequence" ? "sequence" : "decipher";
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const rootElement = root.current, contentElement = content.current;
    if (!rootElement || !contentElement) return;
    if (!plays) {
      contentElement.style.visibility = "visible";
      done.current?.();
      return;
    }
    if (effect === "decipher" && deciphering > 0) {
      contentElement.style.visibility = "visible";
      done.current?.();
      return;
    }
    // TYPED IN PLACE: the whole text laid out from the first, the rest of it hidden, shown a character at a time —
    // so no line moves or re-wraps as it types, and it can be read as it comes.
    if (effect === "sequence") {
      const typed = document.createElement("span"), rest = document.createElement("span");
      rest.style.visibility = "hidden";
      typed.textContent = "";
      rest.textContent = text;
      contentElement.replaceChildren(typed, rest);
      contentElement.style.visibility = "visible";
      const duration = Math.max(0.01, cps === TYPED ? Math.min(text.length / cps, LONGEST) : text.length / cps);
      let raf = 0, start = 0, shown = 0;
      const frame = (now: number) => {
        if (!start) start = now;
        const n = Math.min(text.length, Math.floor(((now - start) / 1000 / duration) * text.length));
        if (n !== shown) { shown = n; typed.textContent = text.slice(0, n); rest.textContent = text.slice(n); }
        if (n >= text.length) { contentElement.textContent = text; done.current?.(); return; }
        raf = requestAnimationFrame(frame);
      };
      const wait = window.setTimeout(() => { raf = requestAnimationFrame(frame); }, delay * 1000);
      return () => { window.clearTimeout(wait); cancelAnimationFrame(raf); contentElement.textContent = text; };
    }
    let live = true, cancel: (() => void) | null = null;
    if (effect === "decipher") deciphering++;
    const begin = Promise.all([loadText(), new Promise((go) => window.setTimeout(go, delay * 1000))]).then(([t]) => t);
    void begin.then((t) => {
      if (!live) return;
      const duration = effect === "decipher" ? DECIPHER : t.getAnimationTextDuration({ length: text.length, charactersPerSecond: cps, maxDuration: cps === TYPED ? LONGEST : text.length / cps });
      const play = effect === "decipher" ? t.animateTextDecipher : t.animateTextSequence;
      const a = play({ rootElement, contentElement, duration, isEntering: true, hideOnEntered: false });
      cancel = () => a.cancel();
      void a.then(() => { if (live) done.current?.(); });
    });
    // Its turn ends when it has played, or is taken down — once.
    let held = effect === "decipher";
    const release = () => { if (held) { held = false; deciphering = Math.max(0, deciphering - 1); } };
    const ends = window.setTimeout(release, (delay + DECIPHER + 0.1) * 1000);
    return () => { live = false; cancel?.(); window.clearTimeout(ends); release(); };
  }, [text, effect, plays, delay, cps]);
  // One element type for the ref; any of these takes it alike.
  const Tag = as as "span";
  return (
    <Tag className={className}>
      {/* WHERE IT PLAYS: its own box inside any padding or border, so the copy arwes types into (pinned to this
          box's edges) lies exactly over the words, and nothing moves when it hands back to them. */}
      <span ref={root as RefObject<HTMLSpanElement>} style={{ position: "relative", display: as === "span" ? undefined : "block" }}>
        {/* Hidden till the effect brings it in: no flash of it whole first. */}
        <span ref={content} style={{ position: "relative", visibility: plays ? "hidden" : "visible" }}>{text}</span>
      </span>
    </Tag>
  );
}
