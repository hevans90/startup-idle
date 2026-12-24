/**
 * QUEST UI — A CHAPTER, AS A FILM: when the AI reaches a chapter of its book
 * the whole screen is its, until you answer.
 *  - black bars close in top and bottom, edged in its colour; in the top one
 *    the chapter and its code running past, a meter draining as its patience
 *    does; in the lower one how long before it chooses for itself;
 *  - the picture goes dark behind scanlines and a rolling scan, tears of its
 *    colour and its opposite across it, a storm as it arrives;
 *  - the title huge, torn; its words typed a line at a time, large (a click
 *    on them shows the rest at once);
 *  - then the options, large, side by side: one click arms one, a second
 *    chooses it — its own frame closes in, and the film ends. All of it fades
 *    in and out, Calm too: nothing lights or darkens the whole screen at once.
 * Nothing else can be touched while it plays, and it cannot be put away.
 * Always dark, in its stance's colour. No CSS filter or blur over the map.
 * @see QuestLayer, DecisionCard, Cinematic
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { twMerge } from "tailwind-merge";

import { clock } from "../game/quests/describe";
import type { Disposition, Option } from "../game/quests/types";
import { CodeLine } from "../molecules/code-line";
import { codeLine, hash } from "../molecules/code-hex";
import { TALK_CPS, Text, useFocusKept } from "../ui/console";
import { isCalm } from "../ui/motion";
import { DecisionCard } from "./decision-card";
import { useKeysKept } from "../molecules/keys-kept";

/** How far the bars close in, as a share of the screen's height. */
const BAR = 0.11;
/** Tears on the screen at once, at most. */
const TEARS = 12;
/** The patience meter's segments. */
const SEGMENTS = 40;
/** How long the storm of its arrival lasts, s. */
const ARRIVE_S = 0.9;
/** From the choice to the answer, ms: its card closing in. */
const CLOSE_MS = 520;
/** How long the whole of it takes to come up and to go, ms: not a decoration, so Calm has it too. */
const FADE_MS = 600;

export type ChapterFilmProps = {
  kicker: string;
  title: string;
  lines: readonly string[];
  options: readonly Option[];
  preferred: number;
  at: Disposition;
  /** Seconds before it chooses for itself, and of how many. */
  left: number;
  total: number;
  onChoose: (option: number) => void;
  /** Answered: it fades, and takes nothing more. @see QuestArcChapter */
  over?: boolean;
};

export function ChapterFilm({ kicker, title, lines, options, preferred, at, left, total, onChoose, over = false }: ChapterFilmProps) {
  const [shown, setShown] = useState(1);
  const [armed, setArmed] = useState<number | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  useEffect(() => { setShown(1); setArmed(null); setChosen(null); }, [title]);
  const code = useMemo(() => [codeLine(title.length * 13, 48), codeLine(title.length * 29 + 7, 48)], [title]);
  const tears = useRef<(HTMLDivElement | null)[]>([]);
  const scan = useRef<HTMLDivElement>(null);
  const [bars, setBars] = useState(false);
  // (A figure pressed at it is not a tool taken on the map underneath. @see useKeysKept)
  useKeysKept();
  // (Nor a key pressed at it one for a button of the page behind it. @see useFocusKept)
  const box = useRef<HTMLDivElement>(null);
  useFocusKept(box);

  // THE BARS CLOSE IN, a frame after it mounts.
  useEffect(() => {
    const raf = requestAnimationFrame(() => setBars(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  // ITS FRAME LOOP: the tears and the rolling scan, straight to the elements.
  useEffect(() => {
    const born = performance.now();
    let raf = 0;
    const frame = () => {
      raf = requestAnimationFrame(frame);
      const calm = isCalm();
      const now = performance.now(), t = now / 1000, tick = Math.floor(t * 20);
      const arriving = Math.max(0, 1 - (now - born) / 1000 / ARRIVE_S);
      // (Calm: no band rolls down, as in the Ascension's film.)
      if (scan.current) { scan.current.style.display = calm ? "none" : ""; scan.current.style.transform = `translateY(${((t * 0.25) % 1) * 110 - 5}vh)`; }
      const level = calm ? 0 : 0.05 + 1.1 * arriving;
      const cut = tick + Math.floor(hash(tick) * 3);
      tears.current.forEach((el, k) => {
        if (!el) return;
        const sd = cut * 31 + k * 7;
        if (hash(sd) >= level * (k < 3 ? 1 : 0.5)) { el.style.display = "none"; return; }
        const kind = hash(sd + 1);
        el.style.display = "block";
        el.style.top = `${(hash(sd + 2) * 100).toFixed(1)}%`;
        el.style.left = `${(hash(sd + 3) * 70 - 10).toFixed(1)}%`;
        el.style.width = `${(10 + hash(sd + 4) * 80).toFixed(1)}%`;
        el.style.height = `${(1 + hash(sd + 5) * (arriving > 0.2 ? 30 : 6)).toFixed(0)}px`;
        el.style.background = kind < 0.5 ? "var(--ui-ai-glow)" : kind < 0.75 ? "var(--ui-ai-split)" : "#000";
        el.style.opacity = (0.3 + 0.5 * hash(sd + 6)).toFixed(2);
      });
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [title]);

  const pick = (i: number) => {
    if (chosen !== null || over) return;
    if (armed !== i) { setArmed(i); return; }
    setChosen(i);
    window.setTimeout(() => onChoose(i), CLOSE_MS);
  };
  const said = shown > lines.length;
  const patience = Math.max(0, Math.min(1, left / total));
  const lit = Math.ceil(patience * SEGMENTS);
  const h = bars ? `${BAR * 100}vh` : "0vh";
  const bar = "absolute inset-x-0 overflow-hidden bg-black transition-[height] duration-700 ease-out";

  return createPortal(
    <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} data-film="chapter" data-hint="chapter"
      className={twMerge("dark fixed inset-0 z-[70] select-none overflow-hidden text-fg outline-none", over && "pointer-events-none")}
      // (Chosen, it is already going while its card closes in.)
      style={{ opacity: bars && chosen === null && !over ? 1 : 0, transition: `opacity ${FADE_MS}ms ease-in-out` }}
      onKeyDown={(e) => { if (e.key === "Escape") e.stopPropagation(); }}>
      {/* THE PICTURE GONE DARK: the map a ghost behind, its colour at the edges. */}
      <div aria-hidden className="absolute inset-0" style={{ background: "color-mix(in oklab, #05010c 90%, transparent)" }} />
      <div aria-hidden className="absolute inset-0"
        style={{ background: "radial-gradient(ellipse 75% 70% at 50% 50%, transparent 35%, color-mix(in oklab, var(--ui-ai-glow) 22%, #05010c) 100%)" }} />
      <div aria-hidden className="absolute inset-0 opacity-50"
        style={{ background: "repeating-linear-gradient(0deg, rgba(0,0,0,0.35) 0px, rgba(0,0,0,0.35) 1px, transparent 1px, transparent 3px)" }} />
      <div ref={scan} aria-hidden className="absolute inset-x-0 top-0 h-[6vh] opacity-40"
        style={{ background: "linear-gradient(180deg, transparent, color-mix(in oklab, var(--ui-ai-glow) 25%, transparent), transparent)" }} />
      {Array.from({ length: TEARS }, (_, k) => (
        <div key={k} ref={(el) => { tears.current[k] = el; }} aria-hidden className="pointer-events-none absolute" style={{ display: "none" }} />
      ))}

      {/* THE CHAPTER: its title, its words, then the choice. */}
      {/* (Centred by its margins, which never go under nought: taller than the picture, it is scrolled from its title.) */}
      <div className="absolute inset-x-0 flex flex-col overflow-y-auto overflow-x-hidden" style={{ top: `${BAR * 100}vh`, bottom: `${BAR * 100}vh` }}>
      <div className="my-auto flex w-full flex-col items-center gap-6 px-6 py-6 max-md:px-4">
        <h1 key={title} data-text={title} className="asc-chroma asc-tear asc-rise text-center font-display text-4xl uppercase leading-none tracking-[0.12em] md:text-6xl"
          style={{ color: "color-mix(in oklab, var(--ui-ai-glow) 55%, #fff)" }}>
          <Text mode="decipher" text={title} />
        </h1>
        <div className={twMerge("flex max-w-3xl flex-col gap-3 text-center", !said && "cursor-pointer")}
          onClick={() => setShown(lines.length + 1)}>
          {lines.slice(0, Math.min(shown, lines.length)).map((line, i) => (
            said
              ? <p key={`${title}:${i}`} className="text-lg leading-snug md:text-xl">{line}</p>
              : <Text mode="sequence" key={`${title}:${i}`} as="p" text={line} className="text-lg leading-snug md:text-xl"
                cps={TALK_CPS} delay={i === 0 ? 0.9 : 0.15}
                onDone={() => setShown((n) => Math.max(n, Math.min(lines.length + 1, i + 2)))} />
          ))}
        </div>
        {said && (
          <div className={twMerge("grid w-full max-w-5xl gap-4", options.length > 2 ? "md:grid-cols-3" : "md:grid-cols-2")}>
            {options.map((o, i) => (
              <div key={i} className="asc-rise" style={{ animationDelay: `${i * 0.12}s` }}>
                <DecisionCard big option={o} at={at} armed={armed === i} chosen={chosen === i} preferred={i === preferred} onPick={() => pick(i)} />
              </div>
            ))}
          </div>
        )}
      </div>
      </div>

      {/* THE TOP BAR: the chapter, its code, its patience draining. */}
      <div className={twMerge(bar, "top-0")} style={{ height: h }}>
        <div className="absolute inset-x-0 bottom-0 h-px" style={{ background: "var(--ui-ai-glow)" }} />
        <div className="absolute inset-x-0 bottom-1 h-px opacity-40" style={{ background: "var(--ui-ai-glow)" }} />
        <div className="absolute inset-y-0 left-6 flex items-center font-display text-xs uppercase tracking-[0.3em] md:text-sm" style={{ color: "var(--ui-ai-glow)" }}>
          {kicker}
        </div>
        <div className="absolute inset-y-0 left-[30%] right-[34%] flex flex-col justify-center gap-1 overflow-hidden font-mono text-[0.625rem] leading-none tracking-[0.2em]" style={{ color: "var(--ui-ai-glow)" }}>
          <CodeLine groups={code[0]} className="asc-code opacity-60" />
          <CodeLine groups={code[1]} className="asc-code-back opacity-30" />
        </div>
        <div className="absolute inset-y-0 right-6 flex w-[28%] items-center gap-[0.125rem]" title={`It chooses for itself in ${clock(left)}`}>
          {Array.from({ length: SEGMENTS }, (_, k) => (
            <div key={k} className={twMerge("h-2 flex-1", k === lit - 1 && patience < 0.25 && "asc-blink")}
              style={{ background: "var(--ui-ai-glow)", opacity: k < lit ? 1 : 0.12, transform: "skewX(-20deg)" }} />
          ))}
        </div>
      </div>

      {/* THE LOWER BAR: how long it waits. */}
      <div className={twMerge(bar, "bottom-0")} style={{ height: h }}>
        <div className="absolute inset-x-0 top-0 h-px" style={{ background: "var(--ui-ai-glow)" }} />
        <div className="absolute inset-x-0 top-1 h-px opacity-40" style={{ background: "var(--ui-ai-glow)" }} />
        <p className="flex h-full items-center justify-center text-xs uppercase tracking-[0.25em] text-fg-muted">
          Unanswered, it chooses for itself in <span className="ml-2 tabular-nums" style={{ color: "var(--ui-ai-glow)" }}>{clock(left)}</span>
        </p>
      </div>
    </div>,
    document.body,
  );
}
