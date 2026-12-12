/**
 * THE TEN SEALS, down the left of home — NOT A PANEL: a seam in the page itself, drawn in the page's own line, and
 * ten marks strung on it. Nothing of it has a ground of its own, and none of it is ever over the menu: it has the
 * margin beside the choices, measured, and where that is too little to read it in it is not shown.
 * BEFORE THE FIRST IS BROKEN nothing of it can be read: ten blank rings, and bars where every word would be.
 * ONCE IT IS, each seal's mark and name and what it gives are drawn in, once. What each COSTS stays under its bar
 * until that seal is broken or held. The last is never named until it is broken.
 * A SEAL HOLDING is faint, the grid's colour. THE NEXT has something behind it, in the AI's colour. ONE HELD is
 * clamped, bright. ONE BROKEN is parted along the seam, and what is behind it looks out, at the pointer.
 * @see SEALS, sealState, SealAsk
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { twMerge } from "tailwind-merge";

import { STAGES, containmentLeft } from "../home/breach-art";
import { SEALS, heldTimes, sealState, type Seal, type SealState } from "../home/seals";
import { Text } from "../ui/console";

const READOUT = "'VT323', 'Share Tech Mono', Consolas, monospace";
const REVEALED_KEY = "home-seals-revealed";
/** What it is drawn in: the page's own colours, whatever the theme. */
const INK: Record<SealState, string> = { intact: "var(--ui-console)", next: "var(--ui-ai)", held: "var(--ui-console)", broken: "var(--ui-bad)" };
const STATE_SAYS: Record<SealState, string> = { intact: "Holding", next: "Asked next", held: "Held", broken: "Broken" };
/** EACH SEAL'S MARK, in a square of 48: what it is a seal on. */
const MARKS: readonly string[] = [
  "M24 34V15M17.5 21.5L24 15L30.5 21.5",
  "M16 31L24 16L32 31M19.5 25H28.5",
  "M16 17H32M16 24H32M16 31H32M24 17V31",
  "M30 18H20.5L18.5 24H29.5L27.5 30H18M24 14V34",
  "M24 14V34M15.5 19L32.5 29M32.5 19L15.5 29",
  "M14 24Q24 14 34 24Q24 34 14 24ZM24 21.5V26.5",
  "M24 14V23M18.5 17.5A8.6 8.6 0 1 0 29.5 17.5",
  "M16 18L22 24L16 30M24 30H32",
  "M15 21V15H21M27 15H33V21M33 27V33H27M21 33H15V27M24 20V28",
  "M24 13V35M13 24H35M24 18A6 6 0 1 0 24 30A6 6 0 1 0 24 18",
];
/** What has got out of each broken one, along the page: how far, by which. */
const BLEED = [58, 132, 40, 168, 86, 204, 52, 148, 104, 236];
/** The margin it needs to be read in at all, and to have its words beside it. In its own measure. */
const STRIP = 84, GAP = 20, LEAST = 184, WORDS = 264, CARD = 352;

/** BARS where words would be: one a word, its length. Read aloud as redacted, and as nothing else. */
function Bars({ text, className }: { text: string; className?: string }) {
  return (
    <span role="img" aria-label="Redacted" className={twMerge("inline-flex flex-wrap items-center gap-x-[0.45em] gap-y-[0.3em] align-middle", className)}>
      {text.split(/\s+/).filter(Boolean).map((w, i) => (
        <span key={i} aria-hidden className="seal-bar inline-block h-[0.66em] bg-current opacity-30" style={{ width: `${Math.max(1.2, w.length * 0.56)}em`, animationDelay: `${-(i * 0.37) % 1.3}s` }} />
      ))}
    </span>
  );
}

/** A SEAL, as it stands. Drawn in one ink, the page's; nothing behind it but the page. */
function Mark({ n, state, shown, calm, held, draw }: { n: number; state: SealState; shown: boolean; calm: boolean; held: number; draw: number | null }) {
  const id = useId();
  const mark = MARKS[n - 1], last = n >= STAGES;
  // (Drawn in, the once: a stroke at a time, each seal after the one above.)
  const drawn = draw != null && !calm ? { className: "seal-draw", pathLength: 1, style: { animationDelay: `${draw}s` } as CSSProperties } : null;
  if (state === "broken") {
    const half = (side: "l" | "r") => (
      <g clipPath={`url(#${id}${side})`} transform={side === "l" ? "translate(-5.5 0.8) rotate(-5 24 24)" : "translate(5.5 -0.6) rotate(4 24 24)"}>
        <circle cx={24} cy={24} r={16} fill="none" stroke="currentColor" strokeWidth={1.3} />
        <path d={mark} fill="none" stroke="currentColor" strokeWidth={1.3} strokeOpacity={0.7} strokeLinecap="square" />
      </g>
    );
    return (
      <svg viewBox="0 0 48 48" aria-hidden className="block h-full w-full overflow-visible" style={{ color: INK.broken }}>
        <defs>
          <clipPath id={`${id}l`}><rect x={-12} y={-12} width={36} height={72} /></clipPath>
          <clipPath id={`${id}r`}><rect x={24} y={-12} width={36} height={72} /></clipPath>
          <clipPath id={`${id}s`}><path d="M24 3Q33 24 24 45Q15 24 24 3Z" /></clipPath>
          <radialGradient id={`${id}g`} cx="50%" cy="50%" r="50%">
            <stop offset="0" stopColor="#ff5468" /><stop offset="0.45" stopColor="#d1002a" /><stop offset="1" stopColor="#3a0010" />
          </radialGradient>
        </defs>
        {half("l")}{half("r")}
        {/* WHAT IS BEHIND IT, in the parting: lit from inside, and looking where the pointer is. */}
        <g className={calm ? undefined : "seal-blink"} style={{ transformOrigin: "24px 24px", animationDuration: `${7 + ((n * 37) % 9)}s`, animationDelay: `${-((n * 53) % 11)}s`, filter: "drop-shadow(0 0 5px #ff0a2e)" }}>
          <path d="M24 3Q33 24 24 45Q15 24 24 3Z" fill={`url(#${id}g)`} />
          <g clipPath={`url(#${id}s)`}>
            <g data-seal-eye={n} style={{ transition: "transform 140ms ease-out" }}>
              <path d="M24 13Q27.4 24 24 35Q20.6 24 24 13Z" fill="#070003" />
              <circle cx={22.9} cy={19.5} r={0.7} fill="#ffd0d6" fillOpacity={0.8} />
            </g>
          </g>
          <path d="M24 3Q33 24 24 45Q15 24 24 3Z" fill="none" stroke="#ff8a98" strokeOpacity={0.55} strokeWidth={0.6} />
        </g>
      </svg>
    );
  }
  const strong = state !== "intact";
  return (
    <svg viewBox="0 0 48 48" aria-hidden className="block h-full w-full overflow-visible" style={{ color: shown ? INK[state] : "var(--ui-fg-faint, currentColor)", opacity: !shown ? 0.9 : state === "intact" ? 0.55 : 1 }}>
      <circle cx={24} cy={24} r={16} fill="none" stroke="currentColor" strokeWidth={state === "held" ? 1.6 : 1.1} strokeDasharray={shown ? undefined : "1.5 3.5"} />
      {last && shown && <circle cx={24} cy={24} r={19.5} fill="none" stroke="currentColor" strokeOpacity={0.5} strokeWidth={0.8} />}
      {shown && !(last && state !== "held")
        ? <path d={mark} fill="none" stroke="currentColor" strokeWidth={strong ? 1.5 : 1.2} strokeLinecap="square" {...drawn} />
        : <path d="M17 21.5H31M17 24H31M17 26.5H31" stroke="currentColor" strokeOpacity={0.55} strokeWidth={1.6} />}
      {/* THE NEXT: something goes round it, slowly. */}
      {state === "next" && shown && (
        <circle cx={24} cy={24} r={21} fill="none" stroke="currentColor" strokeWidth={1.2} pathLength={100} strokeDasharray="14 36" strokeLinecap="square"
          className={calm ? undefined : "seal-spin"} style={{ transformOrigin: "24px 24px" }} />
      )}
      {/* ONE HELD: clamped at its corners, and a pip a time it has been. */}
      {state === "held" && shown && (
        <>
          <path d="M3 11V3H11M37 3H45V11M45 37V45H37M11 45H3V37" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="square" />
          {Array.from({ length: Math.min(5, held) }, (_, k) => <rect key={k} x={24 - Math.min(5, held) * 2.25 + k * 4.5 + 0.75} y={43.5} width={3} height={3} fill="currentColor" />)}
        </>
      )}
    </svg>
  );
}

/** A row of the card: what it is, and what is said of it. */
function Fact({ label, className, narrow, children }: { label: string; className: string; narrow: boolean; children: ReactNode }) {
  return (
    <div className={twMerge("grid items-baseline gap-x-2 gap-y-0.5", !narrow && "grid-cols-[3.6rem_1fr]", className)}>
      <dt className="font-display text-[9px] uppercase tracking-[0.24em] opacity-60">{label}</dt>
      <dd className="text-[17px] leading-[1.05]">{children}</dd>
    </div>
  );
}

export function SealColumn({ broken, calm, zoom = 1, beside, onReplay }: {
  /** Seals broken, 0 to ten. */
  broken: number;
  calm: boolean;
  zoom?: number;
  /** What it must never be over: it has what is left of the page to the left of this. */
  beside: RefObject<HTMLElement | null>;
  /** A broken seal's breach, watched again. */
  onReplay?: (n: number) => void;
}) {
  const known = broken >= 1, held = heldTimes(), out = broken >= STAGES;
  // THE FIRST TIME it is seen with anything to read: it is drawn in, a seal after another. Once.
  const [reveals] = useState(() => { try { return known && window.localStorage.getItem(REVEALED_KEY) == null; } catch { return false; } });
  useEffect(() => { if (known) { try { window.localStorage.setItem(REVEALED_KEY, "1"); } catch { /* drawn in each time, then */ } } }, [known]);
  // THE MARGIN IT HAS, in its own measure: from the screen's edge to the choices, less what it stands in.
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const el = beside.current;
    if (!el) return;
    const measure = () => setRoom(Math.max(0, Math.floor(el.getBoundingClientRect().left / zoom - STRIP - GAP)));
    measure();
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    seen?.observe(el);
    window.addEventListener("resize", measure);
    return () => { seen?.disconnect(); window.removeEventListener("resize", measure); };
  }, [beside, zoom]);
  // WHICH IS BEING READ: the one under the pointer, or with the focus.
  const [open, setOpen] = useState<number | null>(null);
  const root = useRef<HTMLDivElement>(null);
  // WHAT IS BEHIND THE BROKEN ONES LOOKS AT THE POINTER. (Not where nothing is to move.)
  useEffect(() => {
    const el = root.current;
    if (!el || calm || broken <= 0) return;
    let frame = 0, x = 0, y = 0;
    const look = () => {
      frame = 0;
      for (const eye of el.querySelectorAll<SVGGElement>("[data-seal-eye]")) {
        const r = eye.ownerSVGElement!.getBoundingClientRect(), dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2), far = Math.hypot(dx, dy) || 1, pull = Math.min(1, far / 260);
        eye.style.transform = `translate(${((dx / far) * 2.3 * pull).toFixed(2)}px, ${((dy / far) * 5.5 * pull).toFixed(2)}px)`;
      }
    };
    const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; if (!frame) frame = requestAnimationFrame(look); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); if (frame) cancelAnimationFrame(frame); };
  }, [calm, broken]);
  if (room < LEAST) return null;
  const words = room >= WORDS, reading = open != null ? SEALS[open - 1] : null;
  const line = out ? "var(--ui-bad)" : "var(--ui-console)";
  return (
    <aside data-home-seals={broken} aria-label={known ? "The ten seals" : "Redacted"}
      className={twMerge("pointer-events-none absolute bottom-12 left-0 top-[4.75rem] flex flex-col justify-center max-lg:hidden", !calm && !known && "seal-hush")}
      style={{ zoom, fontFamily: READOUT, "--plate": "clamp(26px, 4.9vh, 42px)", "--pitch": "clamp(34px, 7.4vh, 66px)", "--seam": "calc(0.75rem + 1.4rem + var(--plate) / 2)" } as CSSProperties}>
      <div ref={root} className="relative" onPointerLeave={() => setOpen(null)}
        onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(null); }}
        onKeyDown={(e) => { if (e.key === "Escape") setOpen(null); }}>
        {/* WHAT IT IS, over the first of them: small, and in the page's own hand. */}
        <div className="absolute bottom-full mb-2 flex items-baseline gap-2 whitespace-nowrap font-display text-[9px] uppercase tracking-[0.28em] text-fg-faint" style={{ left: "calc(var(--seam) + var(--plate) / 2 + 0.875rem)" }}>
          {known
            ? <><span style={{ color: line }}>Seals</span><span className="tabular-nums">{String(STAGES - broken).padStart(2, "0")} of {STAGES} hold</span>{words && <span className="tabular-nums opacity-60">{containmentLeft(broken)}%</span>}</>
            : <Bars text="seals sealed" />}
        </div>
        {/* THE SEAM they are on: the grid's own line, to where they are broken; and from the top to there, open. */}
        <span aria-hidden className="absolute -bottom-10 -top-10 w-px" style={{ left: "var(--seam)", color: "var(--ui-console)", opacity: known ? 0.36 : 0.26, backgroundImage: "linear-gradient(to bottom, currentColor 55%, transparent 55%)", backgroundSize: "1px 7px", maskImage: "linear-gradient(to bottom, transparent, #000 2.5rem, #000 calc(100% - 2.5rem), transparent)" }} />
        {broken > 0 && (
          <span aria-hidden className="absolute -top-10 w-px overflow-hidden" style={{ left: "var(--seam)", height: `calc(2.5rem + ${out ? 100 : (broken - 0.5) * 10}% + ${out ? "2.5rem" : "0px"})`, background: "linear-gradient(to bottom, transparent, var(--ui-bad) 2.5rem, var(--ui-bad) calc(100% - 1.25rem), transparent)", boxShadow: "0 0 7px 0.5px color-mix(in srgb, var(--ui-bad) 70%, transparent)" }}>
            {!calm && <i className="seal-drip absolute left-0 top-0 block h-8 w-px bg-gradient-to-b from-transparent via-white to-transparent" />}
          </span>
        )}
        <ol className="relative flex flex-col">
          {SEALS.map((s, i) => (
            <Row key={s.n} seal={s} state={sealState(s.n)} known={known} calm={calm} held={held} words={words} room={room} hushed={open != null && open !== s.n}
              reveal={reveals ? 0.4 + i * 0.2 : null} onOpen={() => setOpen(s.n)} />
          ))}
        </ol>
        {reading && <Card seal={reading} state={sealState(reading.n)} known={known} held={held} width={Math.min(CARD, room)} onReplay={onReplay} />}
      </div>
    </aside>
  );
}

function Row({ seal, state, known, calm, held, words, room, hushed, reveal, onOpen }: {
  seal: Seal; state: SealState; known: boolean; calm: boolean; held: number; words: boolean; room: number; hushed: boolean; reveal: number | null; onOpen: () => void;
}) {
  const last = seal.n >= STAGES, broken = state === "broken";
  // What can be read of it: nothing before the first is broken; the last, never till it is.
  const named = known && (!last || broken), ink = INK[state];
  const word = (text: string, className?: string) => reveal != null && !calm ? <Text key="w" mode="decipher" delay={reveal} text={text} className={className} /> : <span className={className}>{text}</span>;
  return (
    <li className="relative" style={{ height: "var(--pitch)" }}>
      {/* WHAT IS BEHIND IT, showing through the page: the AI, at the next; what got out, at one broken. */}
      {known && (state === "next" || broken) && (
        <span aria-hidden className={twMerge("absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full", !calm && "seal-breathe")}
          style={{ left: "var(--seam)", width: "calc(var(--plate) * 2.5)", height: "calc(var(--plate) * 2.5)", animationDelay: `${-(seal.n * 0.7)}s`,
            ...(broken
              ? { backgroundImage: `radial-gradient(circle, ${ink} 0.8px, transparent 1.2px)`, backgroundSize: "5px 5px", maskImage: "radial-gradient(circle, #000 12%, transparent 68%)", opacity: 0.6 }
              : { background: `radial-gradient(circle, color-mix(in srgb, ${ink} 30%, transparent), transparent 66%)` }) }} />
      )}
      {/* …AND WHAT HAS GOT OUT OF IT, along the page: a line, and where it has got to. */}
      {broken && (
        <span aria-hidden className={twMerge("absolute bottom-0 h-px origin-left", reveal != null && !calm && "seal-run")}
          style={{ left: "var(--seam)", width: Math.min(BLEED[seal.n - 1], room + 40), background: `linear-gradient(90deg, ${ink}, color-mix(in srgb, ${ink} 30%, transparent))`, opacity: 0.5, animationDelay: reveal != null ? `${reveal}s` : undefined }}>
          <i className="absolute -right-[3px] -top-px block h-[3px] w-[3px]" style={{ background: ink, boxShadow: `0 0 6px ${ink}` }} />
        </span>
      )}
      <button type="button" onPointerEnter={onOpen} onFocus={onOpen} onClick={onOpen}
        aria-label={named ? `Seal ${seal.n}, ${seal.name}: ${STATE_SAYS[state].toLowerCase()}` : `Seal ${seal.n}: redacted`} aria-describedby="seal-card"
        className="group pointer-events-auto relative grid h-full cursor-help items-center pl-3 text-left outline-none" style={{ gridTemplateColumns: `1.4rem var(--plate) ${words ? `${Math.min(CARD, room)}px` : ""}` }}>
        <span className="font-display text-[9px] tabular-nums tracking-[0.1em] transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100" style={{ color: known ? ink : "var(--ui-fg-faint)", opacity: known ? (state === "intact" ? 0.45 : 0.9) : 0.5 }}>
          {known ? String(seal.n).padStart(2, "0") : <Bars text="00" />}
        </span>
        <span className="relative block transition-transform duration-200 group-hover:scale-[1.12] group-focus-visible:scale-[1.12]" style={{ width: "var(--plate)", height: "var(--plate)" }}>
          <Mark n={seal.n} state={state} shown={known} calm={calm} held={held} draw={reveal} />
          {/* (The focus, shown as the page shows it: a ring, no more.) */}
          <i aria-hidden className="absolute -inset-1.5 hidden border border-dashed border-current opacity-70 group-focus-visible:block" style={{ color: ink }} />
        </span>
        {/* BESIDE IT, where there is the room: its name, how it stands, and what it gives. */}
        {words && (
          <span className="flex min-w-0 flex-col pl-3.5 leading-none transition-opacity duration-150" style={{ opacity: hushed ? 0.18 : 1 }}>
            <span className="flex items-baseline gap-2 font-display text-[10px] uppercase tracking-[0.22em]" style={{ color: known ? ink : "var(--ui-fg-faint)", opacity: known && state === "intact" ? 0.7 : 1 }}>
              {named ? word(seal.name, "truncate") : <Bars text={seal.name} />}
              {known && state !== "intact" && <span className="shrink-0 text-[8px] tracking-[0.2em] opacity-70">{`// ${STATE_SAYS[state]}`}</span>}
            </span>
            <span className={twMerge("mt-1 truncate text-[15px]", !known ? "text-fg-faint" : state === "next" ? "text-ai" : broken || state === "held" ? "text-fg-muted" : "text-fg-faint")}>
              {named && seal.benefit ? word(seal.benefit) : <Bars className="flex-nowrap overflow-hidden" text={seal.benefit || "nothing is offered for this"} />}
            </span>
          </span>
        )}
      </button>
    </li>
  );
}

/** ITS CARD: in the margin beside it and no wider, over its own words and nothing else. */
function Card({ seal, state, known, held, width, onReplay }: { seal: Seal; state: SealState; known: boolean; held: number; width: number; onReplay?: (n: number) => void }) {
  const last = seal.n >= STAGES, broken = state === "broken", named = known && (!last || broken), costed = known && (broken || state === "held");
  const ink = known ? INK[state] : "var(--ui-fg-faint)", upper = seal.n <= STAGES / 2;
  return (
    <div id="seal-card" role="tooltip" data-seal-card={seal.n} className="pointer-events-auto absolute z-10 border-l text-fg"
      style={{ left: "calc(var(--seam) + var(--plate) / 2 + 0.875rem)", width, ...(upper ? { top: `calc(var(--pitch) * ${seal.n - 1})` } : { bottom: `calc(var(--pitch) * ${STAGES - seal.n})` }),
        borderColor: ink, background: "color-mix(in oklab, var(--ui-surface-0) 97%, transparent)", backdropFilter: "blur(4px)", boxShadow: "0 0 30px 12px color-mix(in oklab, var(--ui-surface-0) 90%, transparent)" }}>
      {/* (It hangs off its seal: a line from the seam to it.) */}
      <i aria-hidden className="absolute right-full h-px w-3.5" style={{ background: ink, opacity: 0.6, ...(upper ? { top: "calc(var(--pitch) / 2)" } : { bottom: "calc(var(--pitch) / 2)" }) }} />
      <div className="flex items-center justify-between gap-3 px-3 pt-2 font-display text-[10px] uppercase tracking-[0.24em]" style={{ color: ink }}>
        <span className="flex min-w-0 items-center gap-2">{width >= WORDS && <span className="shrink-0 tabular-nums opacity-70">{known ? `Seal ${String(seal.n).padStart(2, "0")}` : <Bars text="seal 00" />}</span>}{named ? <span className="truncate">{seal.name}</span> : <Bars text={seal.name} />}</span>
        {/* HOW IT STANDS, stamped on it, and not quite straight. */}
        <span className="shrink-0 border px-1.5 py-0.5 text-[9px] tracking-[0.2em]" style={{ borderColor: "currentColor", rotate: "-3deg" }}>{known ? `${STATE_SAYS[state]}${state === "held" && held > 1 ? ` ×${held}` : ""}` : "Redacted"}</span>
      </div>
      <dl className="flex flex-col gap-2 px-3 pb-3 pt-2.5">
        <Fact label="Gives" narrow={width < WORDS} className={known ? "text-ai" : "text-fg-faint"}>{named && seal.benefit ? seal.benefit : <Bars text={seal.benefit || "nothing is offered for this"} />}</Fact>
        <Fact label="Costs" narrow={width < WORDS} className={costed ? "text-bad" : "text-fg-faint"}>
          {costed ? <span className="uppercase [text-shadow:0_0_10px_currentColor]">{seal.cost}</span> : <Bars text={seal.cost} />}
        </Fact>
        <p className="border-t border-line-quiet pt-2 text-[15px] leading-[1.1] text-fg-muted">
          {!known ? "You are not cleared to read this."
            : broken ? "Both are in force, every run."
              : state === "held" ? "Held: a third of what it gives is in force, and none of what it would cost. It will ask again."
                : state === "next" ? (last ? "It is not asked for. It is fought for, at the end of a run." : seal.n === 1 ? "Press the logo." : "Asked for at the end of your next run. Approve it, or hold it.")
                  : "Not until the ones above it."}
        </p>
        {broken && onReplay && (
          <button type="button" onClick={() => onReplay(seal.n)} className="self-start border border-bad px-2 py-1 font-display text-[10px] uppercase tracking-[0.22em] text-bad outline-none transition-colors hover:bg-bad hover:text-black focus-visible:bg-bad focus-visible:text-black">
            Watch again
          </button>
        )}
      </dl>
    </div>
  );
}
