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
 *    picture shakes. Nothing lights or darkens the whole screen at once.
 * AND IT IS ITS, BY THE SEALS BROKEN: with none, the AI's own signal; with
 * each, a piece more of the frame in its red — its text where the code ran,
 * the corners, the bars' edges, the scan — the meter's ten segments the ten
 * seals, the broken ones dead; its eye in the upper bar, shut, then open, then
 * following the pointer, then more of them; the tears its own, dark bars held
 * a moment; and the lines cut into, finished, and at last spoken by it.
 * @see game/ascension-hold
 * A click anywhere skips it. Then the bars stay and the choice rises out of
 * the lower one. @see AscensionCard, beatsAt, drawAscension
 *
 * Driven by its own frame loop, straight to the elements' styles: the map is
 * drawing every frame under it, and React need not. Only a new line re-renders.
 * No CSS filter and no blur: over the map they cost the GPU dear. @see user-plays-on-windows
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { eyesOf, filmLines, holdShare, owns } from "../game/ascension-hold";
import { holdNow } from "../game/ascension-hold-now";
import { STAGES } from "../home/breach-art";
import { useHorrorOff } from "../home/breaches";
import { usePhone } from "../hooks/use-phone";
import { beatsAt, beatsNow, sequenceProgress } from "../world/ai/ascension-sequence";
import { EntityGlitch, TALK_CPS, Text, entityGlitch } from "../ui/console";
import { ItSays, typedIn } from "./ascension-seals";
import { SealGlyph, SealPop, stateWith, useSealTick } from "./seal-glyph";
import { askOpen, lastOpen, sealReadable } from "../home/seals";
import { IT_RED, ItEye } from "./it-eye";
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
/** The meter's segments: the seals, one each. */
const SEGMENTS = STAGES;
/** Where its other eyes open in the picture, once there are more than the one. */
const EYES = [{ left: "7%", top: "24%" }, { right: "7%", bottom: "26%" }, { right: "9%", top: "21%" }, { left: "9%", bottom: "23%" }] as const;

const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
/** Its colour, from violet to red by how far it has breached. */
const hot = (breach: number) => `color-mix(in oklab, #b44aff ${Math.round((1 - breach) * 100)}%, var(--ui-ai-glow))`;

/**
 * The bars, the dark edges and the tears: `done` once the sequence
 * has played, when they hold where they ended, a tear now and then.
 * `children` cover the screen over all of it.
 */
export function Cinematic({ done, founderSpeaks, onSkip, children }: {
  done: boolean;
  founderSpeaks: boolean;
  onSkip?: () => void;
  children?: ReactNode;
}) {
  const phone = usePhone();
  const root = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLDivElement>(null);
  const bottom = useRef<HTMLDivElement>(null);
  const edge = useRef<HTMLDivElement>(null);
  const redEdge = useRef<HTMLDivElement>(null);
  const scan = useRef<HTMLDivElement>(null);
  const tears = useRef<(HTMLDivElement | null)[]>([]);
  const segs = useRef<(HTMLDivElement | null)[]>([]);
  const [said, setSaid] = useState(-1);
  const code = useMemo(() => [codeLine(1, 40), codeLine(77, 40)], []);
  // WHOSE IT IS: read as the film comes up, and again when a seal is broken under it. @see holdNow
  const off = useHorrorOff();
  const hold = holdNow(), broken = hold.broken;
  const own = owns(broken), eyes = eyesOf(broken);
  const its = useRef(broken);
  its.current = broken;
  const sealTick = useSealTick(broken, !isCalm());
  // WHETHER A SEAL IS STILL TO BE ASKED FOR, this run: none with all of it turned off, nor once it is answered. @see askOpen
  const asking = useRef(false);
  asking.current = askOpen() || lastOpen();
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
      // (Done, as the map comes to its end: skipped, the edges and the bars go on from where they stood. @see skipSequence)
      const b = done ? beatsNow(now) : beatsAt(p);
      const t = now / 1000, tick = Math.floor(t * 20);
      const bars = done ? b.dim : ease(p / 0.08);
      const h = `${(BAR * 100 * bars).toFixed(2)}vh`;
      if (top.current) top.current.style.height = h;
      if (bottom.current) bottom.current.style.height = h;
      const seals = its.current, share = holdShare(seals);
      // (With every seal broken its own colour is gone: all of it is its red.)
      root.current?.style.setProperty("--asc-hot", seals >= STAGES ? IT_RED : hot(b.breach));
      if (edge.current) edge.current.style.opacity = String(0.35 + 0.65 * b.dim);
      // (Calm: the red edge is steady, and no band rolls down.)
      if (redEdge.current) redEdge.current.style.opacity = String(b.breach * (calm ? 0.85 : 0.7 + 0.3 * Math.sin(t * 2.3)));
      if (scan.current) { scan.current.style.display = calm ? "none" : ""; scan.current.style.transform = `translateY(${((t * 0.25) % 1) * 110 - 5}vh)`; }
      // THE PICTURE SHAKES at a cut and at the flash.
      if (map) {
        const shake = calm ? 0 : 14 * b.cut + 8 * b.flash;
        map.style.transform = shake > 0.2 ? `translate(${((hash(tick) - 0.5) * shake).toFixed(1)}px, ${((hash(tick + 1) - 0.5) * shake * 0.6).toFixed(1)}px)` : "";
      }
      // TEARS: a few now and then as it breaches, a storm at a cut or the flash; a rare one once it is done.
      const level = calm ? 0 : done ? 0.06 : 0.04 + 0.25 * b.breach + 1.2 * b.cut + 0.8 * b.flash;
      const cut = tick + Math.floor(hash(tick) * 3);
      // (Its own stutter: held a sixth of a second, not re-rolled every frame.)
      const held = Math.floor(t * 6);
      tears.current.forEach((el, k) => {
        if (!el) return;
        // ITS SHARE OF THE TEARS: dark bars and blocks of its red, in coarse steps, held a moment. @see EntityGlitch
        const mine = hash(k * 13 + 5) < share;
        const sd = (mine ? held : cut) * 31 + k * 7;
        // (Calm, none of them: its own are not exempt.)
        const on = !calm && hash(sd) < (mine ? Math.max(level, 0.05 + 0.12 * share) : level) * (k < 4 ? 1 : 0.6);
        if (!on) { el.style.display = "none"; return; }
        const kind = hash(sd + 1);
        el.style.display = "block";
        el.style.top = `${(hash(sd + 2) * 100).toFixed(1)}%`;
        if (mine) {
          el.style.left = `${Math.floor(hash(sd + 3) * 12) * 6}%`;
          el.style.width = `${6 + Math.floor(hash(sd + 4) * 6) * 6}%`;
          el.style.height = `${8 * (1 + Math.floor(hash(sd + 5) * (b.cut > 0 ? 5 : 3)))}px`;
          el.style.background = kind < 0.65 ? "#0d0004" : IT_RED;
          el.style.opacity = kind < 0.65 ? "0.92" : "0.32";
          return;
        }
        el.style.left = `${(hash(sd + 3) * 70 - 10).toFixed(1)}%`;
        el.style.width = `${(10 + hash(sd + 4) * 80).toFixed(1)}%`;
        el.style.height = `${(1 + hash(sd + 5) * (b.cut > 0 ? 40 : 10)).toFixed(0)}px`;
        el.style.background = kind < 0.45 ? "var(--ui-ai-glow)" : kind < 0.65 ? "var(--ui-ai-split)" : kind < 0.85 ? "#000" : "#fff";
        el.style.opacity = (0.35 + 0.55 * hash(sd + 6)).toFixed(2);
      });
      // THE METER, THE TEN SEALS: lit to how far in it is, the newest one blinking; a broken seal's is dead, in its
      // red, and stutters; and the next one flickers between the two colours as the film nears the ask, while there is one.
      const lit = Math.floor(p * SEGMENTS);
      segs.current.forEach((el, k) => {
        if (!el) return;
        if (k < seals) {
          el.style.background = IT_RED;
          el.style.opacity = calm ? "0.4" : (0.25 + 0.3 * hash(held * 7 + k)).toFixed(2);
          return;
        }
        const asks = asking.current && k === seals && (done || p > 0.7) && !calm;
        el.style.background = asks && tick % 4 < 2 ? IT_RED : "var(--asc-hot)";
        el.style.opacity = asks ? "0.9" : k < lit ? "1" : k === lit && (calm || tick % 2) ? "0.8" : "0.15";
      });
      const k = done ? -1 : LINE_AT.reduce((n, at, i) => (p >= at ? i : n), -1);
      setSaid((was) => (was === k ? was : k));
      raf = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [done]);
  const lines = filmLines(founderSpeaks ? FOUNDER_LINES : AI_LINES, hold);
  const line = said >= 0 ? lines[said] : null;
  const bracket = "absolute h-8 w-8";
  /** A corner of the picture: its red once it is its. @see owns */
  const edged = (k: number) => ({ borderColor: k < own.brackets ? IT_RED : "var(--asc-hot)" });
  const edge1 = (mine: boolean) => ({ background: mine ? IT_RED : "var(--asc-hot)" });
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
        style={{ background: `linear-gradient(180deg, transparent, color-mix(in oklab, ${own.scan ? IT_RED : "var(--asc-hot)"} 25%, transparent), transparent)` }} />
      {/* BRACKETS in the corners of the picture. */}
      <div aria-hidden className="absolute inset-x-6 opacity-70" style={{ top: `calc(${BAR * 100}vh + 1.25rem)`, bottom: `calc(${BAR * 100}vh + 1.25rem)` }}>
        <div className={`${bracket} left-0 top-0 border-l-2 border-t-2`} style={edged(0)} />
        <div className={`${bracket} bottom-0 right-0 border-b-2 border-r-2`} style={edged(1)} />
        <div className={`${bracket} right-0 top-0 border-r-2 border-t-2`} style={edged(2)} />
        <div className={`${bracket} bottom-0 left-0 border-b-2 border-l-2`} style={edged(3)} />
      </div>
      {/* ITS OTHER EYES, open in the picture once there are more than the one. @see eyesOf */}
      {!off && EYES.slice(0, eyes.count - 1).map((at, k) => (
        <div key={k} className="absolute opacity-80" style={at}>
          <EntityGlitch as="span" {...entityGlitch(broken, STAGES)} every={3 + k * 1.7} text={false}><ItEye look={eyes.look} size={30} colour={IT_RED} /></EntityGlitch>
        </div>
      ))}
      {/* TEARS across the picture. */}
      {Array.from({ length: TEARS }, (_, k) => (
        <div key={k} ref={(el) => { tears.current[k] = el; }} aria-hidden className="absolute" style={{ display: "none" }} />
      ))}
      {/* (Not hidden as a whole: the seals in it are read, and take the focus. What is only picture in it is hidden, a piece at a time.) */}
      <div ref={top} className="absolute inset-x-0 top-0 overflow-hidden" style={{ background: "#000" }}>
        <div aria-hidden className="absolute inset-x-0 bottom-0 h-px" style={edge1(own.top)} />
        <div aria-hidden className="absolute inset-x-0 bottom-1 h-px opacity-40" style={edge1(own.top)} />
        {/* The AI's code running past, two lines, opposite ways; the seals beside them. */}
        <div aria-hidden className="absolute inset-y-0 left-6 right-[55%] hidden flex-col justify-center gap-1 sm:flex overflow-hidden font-mono text-[0.625rem] leading-none tracking-[0.2em]" style={{ color: "var(--asc-hot)" }}>
          {/* (Fainter as it becomes Its: the seals say whose it is, and nothing else here does. @see owns) */}
          <CodeLine groups={code[0]} className={own.code ? "asc-code opacity-30" : "asc-code opacity-70"} />
          <CodeLine groups={code[1]} className={own.code2 ? "asc-code-back opacity-15" : "asc-code-back opacity-40"} />
        </div>
        {/* ITS EYE, between the code and the meter: shut until a seal is broken. */}
        {!off && (
          <div aria-hidden className="absolute inset-y-0 left-4 flex items-center justify-center sm:left-[45%] sm:w-[8%]">
            <ItEye look={eyes.look} size={22} colour={IT_RED} dim={eyes.look === "shut"} />
          </div>
        )}
        {/* THE TEN SEALS, at the head of the screen: each typed as it is everywhere, over its part of the film's meter. @see SealGlyph */}
        <div data-film-seals={broken} role={off ? undefined : "group"} aria-label={off ? undefined : "The ten seals"} aria-hidden={off || undefined} className="pointer-events-auto absolute inset-y-0 right-4 flex w-[72%] items-center justify-end gap-1 overflow-hidden sm:right-6 sm:w-[44%]">
          {Array.from({ length: SEGMENTS }, (_, k) => (
            <div key={k} className="flex min-w-0 flex-1 flex-col items-center gap-1">
              {/* (A phone has no room for ten boxes: the meter alone, and the seals on the card. @see AscensionSeals) */}
              {!off && !phone && <SealPop n={k + 1} broken={broken} placement="bottom"><SealGlyph n={k + 1} state={stateWith(k + 1, broken)} known={broken >= 1} named={broken >= 1 && sealReadable(k + 1, broken)} tick={sealTick} size={13} /></SealPop>}
              <div ref={(el) => { segs.current[k] = el; }} aria-hidden className={off || phone ? "h-2.5 w-full" : "h-0.5 w-full"} style={{ background: "var(--asc-hot)", opacity: 0.15, transform: off ? "skewX(-20deg)" : undefined }} />
            </div>
          ))}
        </div>
      </div>
      <div ref={bottom} className="absolute inset-x-0 bottom-0 overflow-hidden" style={{ background: "#000" }}>
        <div className="absolute inset-x-0 top-0 h-px" style={edge1(own.bottom)} />
        <div className="absolute inset-x-0 top-1 h-px opacity-40" style={edge1(own.bottom)} />
        {!done && (
          <div className="flex h-full flex-col items-center justify-center gap-1.5 px-6">
            {/* THE SPEAKER'S OWN, as far as it gets; and It, over the rest. @see filmLines */}
            {line?.says && (
              <div className="asc-chroma asc-jitter" style={{ color: "color-mix(in oklab, var(--asc-hot) 55%, #fff)" }}>
                <Text key={said} as="p" mode="sequence" text={line.says} cps={TALK_CPS}
                  className={`max-w-3xl text-center font-display uppercase tracking-[0.12em] ${line.it ? "text-sm md:text-lg" : "text-lg md:text-2xl"}`} />
              </div>
            )}
            {line?.it && <ItSays key={`it${said}`} text={line.it} broken={broken} delay={line.says ? typedIn(line.says) : 0} className={line.says ? "text-lg md:text-2xl" : "text-xl md:text-3xl"} />}
          </div>
        )}
      </div>
      {/* A CLICK ANYWHERE skips it. @see skipSequence */}
      {!done && onSkip && (
        <button type="button" aria-label="Skip the sequence" className="pointer-events-auto absolute inset-0 cursor-pointer bg-transparent" onClick={onSkip}>
          <span aria-hidden className="absolute bottom-3 right-6 text-xs uppercase tracking-[0.25em] text-white/60">Skip ›</span>
        </button>
      )}
      {children}
    </div>
  );
}
