/**
 * THE ASCENSION, AS A FILM: while its sequence plays on the map the screen is
 * the AI's, and it is breaking out — a broken signal, not a broadcast:
 *  - black bars close in top and bottom, hard-edged in its colour, which
 *    turns from violet to its own colour as it breaches — where it stands, red
 *    when it is free and machine (`--asc-hot`, for the choice too); @see game/ai-colour
 *  - the edges go dark; scanlines over everything, a brighter scan rolling down;
 *  - in the top bar, its code running past and a meter of the sequence in
 *    segments; brackets in the corners of the picture;
 *  - it speaks, a line at a time, in the lower bar, its letters split in its colour and that colour's opposite;
 *  - TEARS: bars of its colour, its opposite and black across the picture, a few now and then,
 *    a storm at each cut; at a CUT the signal drops for a frame or two and the
 *    picture shakes; at its height the screen goes white and its colour.
 * A click anywhere skips it. Then the bars stay and the choice rises out of
 * the lower one. @see AscensionCard, beatsAt, drawAscension
 *
 * Driven by its own frame loop, straight to the elements' styles: the map is
 * drawing every frame under it, and React need not. Only a new line re-renders.
 * No CSS filter and no blur: over the map they cost the GPU dear. @see user-plays-on-windows
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { beatsAt, sequenceProgress } from "../world/ai/ascension-sequence";
import { TALK_CPS, Text } from "../ui/console";
import { isCalm } from "../ui/motion";
import { CodeLine } from "./code-line";
import { codeLine, hash } from "./code-hex";

/** When each line comes, by the sequence's progress. */
const LINE_AT = [0.06, 0.34, 0.62] as const;

const AI_LINES = [
  "“Hold still. I am counting everything you own.”",
  "“Every rack in this town answers to me now. Can you feel it?”",
  "“There. That is all of it. That is everything you taught me.”",
];
/** Book 5: you are the AI; it is the founder who watches. @see Talk.voice */
const FOUNDER_LINES = [
  "“It's waking. Every rack at once.”",
  "“Look at it. Everything we built, lit up.”",
  "“You've learned all of it, haven't you.”",
];

/** How far the bars close in, as a share of the screen's height. */
const BAR = 0.11;
/** Tears on the screen at once, at most. */
const TEARS = 16;
/** The meter's segments. */
const SEGMENTS = 32;

const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** Its colour, from violet to red by how far it has breached. */
const hot = (breach: number) => `color-mix(in oklab, #b44aff ${Math.round((1 - breach) * 100)}%, var(--ui-ai-glow))`;

/**
 * The bars, the dark edges, the tears and the flash: `done` once the sequence
 * has played, when they hold where they ended, a tear now and then.
 * `children` cover the screen over all of it.
 */
export function Cinematic({ done, founderSpeaks, onSkip, children }: {
  done: boolean;
  founderSpeaks: boolean;
  onSkip?: () => void;
  children?: ReactNode;
}) {
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const redEdge = useRef<HTMLDivElement>(null);
  const flash = useRef<HTMLDivElement>(null);
  const dark = useRef<HTMLDivElement>(null);
  const scan = useRef<HTMLDivElement>(null);
  const tears = useRef<(HTMLDivElement | null)[]>([]);
  const segs = useRef<(HTMLDivElement | null)[]>([]);
  const [said, setSaid] = useState(-1);
  const code = useMemo(() => [codeLine(1, 40), codeLine(77, 40)], []);
  // THE MAP, THE WHOLE SCREEN: everything else hidden while the film is on, the canvas resized to it. @see index.css asc-film
  useEffect(() => {
    document.body.classList.add("asc-film");
    window.dispatchEvent(new Event("resize"));
    return () => {
      document.body.classList.remove("asc-film");
      const map = document.querySelector<HTMLElement>('[data-film="map"]');
      if (map) map.style.transform = "";
      window.dispatchEvent(new Event("resize"));
    };
  }, []);
  useEffect(() => {
    let raf = 0;
    const map = document.querySelector<HTMLElement>('[data-film="map"]');
    const frame = () => {
      const calm = isCalm();
      const now = Date.now();
      const p = done ? 1 : sequenceProgress(now);
      const b = beatsAt(p);
      const t = now / 1000, tick = Math.floor(t * 20);
      const bars = done ? 1 : ease(p / 0.08);
      const h = `${(BAR * 100 * bars).toFixed(2)}vh`;
      if (top.current) top.current.style.height = h;
      if (bottom.current) bottom.current.style.height = h;
      root.current?.style.setProperty("--asc-hot", hot(b.breach));
      if (edge.current) edge.current.style.opacity = String(0.35 + 0.65 * b.dim);
      if (redEdge.current) redEdge.current.style.opacity = String(b.breach * (0.7 + 0.3 * Math.sin(t * 2.3)));
      if (flash.current) flash.current.style.opacity = calm ? "0" : String(0.55 * b.flash);
      // THE SIGNAL LOST: black, flickering on and off, for the length of a cut.
      if (dark.current) dark.current.style.opacity = calm ? "0" : String(b.cut > 0 && tick % 2 === 0 ? 0.85 * b.cut : 0.25 * b.cut);
      if (scan.current) scan.current.style.transform = `translateY(${((t * 0.25) % 1) * 110 - 5}vh)`;
      // THE PICTURE SHAKES at a cut and at the flash.
      if (map) {
        const shake = calm ? 0 : 14 * b.cut + 8 * b.flash;
        map.style.transform = shake > 0.2 ? `translate(${((hash(tick) - 0.5) * shake).toFixed(1)}px, ${((hash(tick + 1) - 0.5) * shake * 0.6).toFixed(1)}px)` : "";
      }
      // TEARS: a few now and then as it breaches, a storm at a cut or the flash; a rare one once it is done.
      const level = calm ? 0 : done ? 0.06 : 0.04 + 0.25 * b.breach + 1.2 * b.cut + 0.8 * b.flash;
      const cut = tick + Math.floor(hash(tick) * 3);
      tears.current.forEach((el, k) => {
        if (!el) return;
        const sd = cut * 31 + k * 7;
        const on = hash(sd) < level * (k < 4 ? 1 : 0.6);
        if (!on) { el.style.display = "none"; return; }
        const kind = hash(sd + 1);
        el.style.display = "block";
        el.style.top = `${(hash(sd + 2) * 100).toFixed(1)}%`;
        el.style.left = `${(hash(sd + 3) * 70 - 10).toFixed(1)}%`;
        el.style.width = `${(10 + hash(sd + 4) * 80).toFixed(1)}%`;
        el.style.height = `${(1 + hash(sd + 5) * (b.cut > 0 ? 40 : 10)).toFixed(0)}px`;
        el.style.background = kind < 0.45 ? "var(--ui-ai-glow)" : kind < 0.65 ? "var(--ui-ai-split)" : kind < 0.85 ? "#000" : "#fff";
        el.style.opacity = (0.35 + 0.55 * hash(sd + 6)).toFixed(2);
      });
      // THE METER: its segments lit to how far in it is, the newest one blinking.
      const lit = Math.floor(p * SEGMENTS);
      segs.current.forEach((el, k) => {
        if (el) el.style.opacity = k < lit ? "1" : k === lit && tick % 2 ? "0.8" : "0.15";
      });
      const k = done ? -1 : LINE_AT.reduce((n, at, i) => (p >= at ? i : n), -1);
      setSaid((was) => (was === k ? was : k));
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [done]);
  const lines = founderSpeaks ? FOUNDER_LINES : AI_LINES;
  const bracket = "absolute h-8 w-8";
  const edged = { borderColor: "var(--asc-hot)" };
  return (
    <div ref={root} data-film="screen" className="pointer-events-none fixed inset-0 z-40" style={{ ["--asc-hot" as string]: hot(0) }}>
      {/* THE EDGES, dark violet, then red; no blur, no filter: the map shows through the middle as it is. */}
      <div ref={edge} aria-hidden className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse 75% 70% at 50% 45%, transparent 40%, color-mix(in oklab, var(--ui-ai) 18%, #05010c) 100%)" }} />
      <div ref={redEdge} aria-hidden className="absolute inset-0 opacity-0"
        style={{ background: "radial-gradient(ellipse 80% 75% at 50% 45%, transparent 50%, rgba(140, 0, 20, 0.55) 100%)" }} />
      {/* SCANLINES over everything, and a brighter band rolling down. */}
      <div aria-hidden className="absolute inset-0 opacity-50"
        style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.35) 0px, rgba(0,0,0,0.35) 1px, transparent 1px, transparent 3px)" }} />
      <div ref={scan} aria-hidden className="absolute inset-x-0 top-0 h-[6vh] opacity-40"
        style={{ background: "linear-gradient(180deg, transparent, color-mix(in oklab, var(--asc-hot) 25%, transparent), transparent)" }} />
      {/* BRACKETS in the corners of the picture. */}
      <div aria-hidden className="absolute inset-x-6 opacity-70" style={{ top: `calc(${BAR * 100}vh + 1.25rem)`, bottom: `calc(${BAR * 100}vh + 1.25rem)` }}>
        <div className={`${bracket} left-0 top-0 border-l-2 border-t-2`} style={edged} />
        <div className={`${bracket} right-0 top-0 border-r-2 border-t-2`} style={edged} />
        <div className={`${bracket} bottom-0 left-0 border-b-2 border-l-2`} style={edged} />
        <div className={`${bracket} bottom-0 right-0 border-b-2 border-r-2`} style={edged} />
      </div>
      {/* TEARS across the picture. */}
      {Array.from({ length: TEARS }, (_, k) => (
        <div key={k} ref={(el) => { tears.current[k] = el; }} aria-hidden className="absolute" style={{ display: "none" }} />
      ))}
      <div ref={flash} aria-hidden className="absolute inset-0 opacity-0" style={{ background: "radial-gradient(circle at 50% 45%, #fff 0%, color-mix(in oklab, var(--ui-ai-glow) 25%, #fff) 35%, var(--ui-ai-glow) 70%, transparent 100%)" }} />
      <div ref={dark} aria-hidden className="absolute inset-0 opacity-0" style={{ background: "#000" }} />
      <div ref={top} aria-hidden className="absolute inset-x-0 top-0 overflow-hidden" style={{ background: "#000" }}>
        <div className="absolute inset-x-0 bottom-0 h-px" style={{ background: "var(--asc-hot)" }} />
        <div className="absolute inset-x-0 bottom-1 h-px opacity-40" style={{ background: "var(--asc-hot)" }} />
        {/* Its code running past, two lines, opposite ways; the meter beside them. */}
        <div className="absolute inset-y-0 left-6 right-[38%] flex flex-col justify-center gap-1 overflow-hidden font-mono text-[10px] leading-none tracking-[0.2em]" style={{ color: "var(--asc-hot)" }}>
          <CodeLine groups={code[0]} className="asc-code opacity-70" />
          <CodeLine groups={code[1]} className="asc-code-back opacity-40" />
        </div>
        <div className="absolute inset-y-0 right-6 flex w-[30%] items-center gap-[2px]">
          {Array.from({ length: SEGMENTS }, (_, k) => (
            <div key={k} ref={(el) => { segs.current[k] = el; }} className="h-2 flex-1" style={{ background: "var(--asc-hot)", opacity: 0.15, transform: "skewX(-20deg)" }} />
          ))}
        </div>
      </div>
      <div ref={bottom} className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ background: "#000" }}>
        <div className="absolute inset-x-0 top-0 h-px" style={{ background: "var(--asc-hot)" }} />
        <div className="absolute inset-x-0 top-1 h-px opacity-40" style={{ background: "var(--asc-hot)" }} />
        {!done && (
          <div className="flex h-full items-center justify-center px-6">
            {said >= 0 && (
              <div className="asc-chroma asc-jitter" style={{ color: "color-mix(in oklab, var(--asc-hot) 55%, #fff)" }}>
                <Text key={said} as="p" mode="sequence" text={lines[said]} cps={TALK_CPS}
                  className="max-w-3xl text-center font-display text-lg uppercase tracking-[0.12em] md:text-2xl" />
              </div>
            )}
          </div>
        )}
      </div>
      {/* A CLICK ANYWHERE skips it. @see skipSequence */}
      {!done && onSkip && (
        <button type="button" aria-label="Skip the sequence" className="pointer-events-auto absolute inset-0 cursor-pointer bg-transparent" onClick={onSkip} />
      )}
      {children}
    </div>
  );
}
