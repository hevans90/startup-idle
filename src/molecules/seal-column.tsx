/**
 * THE TEN SEALS, down the left of home: a plate a seal on one rail, top to bottom, and what each is worth beside it.
 * BEFORE THE FIRST IS BROKEN nothing of it can be read: ten plates, and bars where every word would be — bars that
 * move a little under the pointer, as if something were behind them. ONCE IT IS, every seal's name and what it
 * gives come up out of the bars, once, in the AI's colour: it is the company's account of what approving is worth.
 * What each COSTS stays under its bar until that seal is broken, and then it is written in red, and not by the AI.
 * The last never reads. A plate says how its seal stands — whole, next, held, broken — and opens a card.
 * Not shown on a small screen. @see SEALS, sealState, SealAsk
 */
import { useEffect, useId, useState, type CSSProperties } from "react";

import { twMerge } from "tailwind-merge";

import { STAGES, containmentLeft } from "../home/breach-art";
import { SEALS, heldTimes, sealState, type Seal, type SealState } from "../home/seals";
import { Text } from "../ui/console";

const VIOLET = "#b48cff", RED = "#ff2d4a", DARK = "#0a0612";
const READOUT = "'VT323', 'Share Tech Mono', Consolas, monospace";
const REVEALED_KEY = "home-seals-revealed";
const OCT = "M14 2H34L46 14V34L34 46H14L2 34V14Z";
/** Where a broken plate cracks: one line, top to bottom, not straight. */
const CRACK = "25,0 21,11 27,19 20,28 26,37 22,48";

/** BARS where words would be: one a word, its length. Read aloud as redacted, and as nothing else. */
function Bars({ text, colour = "currentColor", className }: { text: string; colour?: string; className?: string }) {
  return (
    <span role="img" aria-label="Redacted" className={twMerge("inline-flex flex-wrap items-center gap-x-[0.45em] gap-y-[0.3em] align-middle", className)}>
      {text.split(/\s+/).filter(Boolean).map((w, i) => (
        <span key={i} aria-hidden className="seal-bar inline-block h-[0.72em]" style={{ width: `${Math.max(1.2, w.length * 0.56)}em`, background: colour, animationDelay: `${-(i * 0.37) % 1.3}s` }} />
      ))}
    </span>
  );
}

/** A SEAL'S PLATE: eight-sided, a ring of marks in it, its number in the middle — and how it stands. */
function Plate({ n, state, hidden, calm, held }: { n: number; state: SealState; hidden: boolean; calm: boolean; held: number }) {
  const id = useId();
  const broken = state === "broken", ink = hidden ? "rgba(255,255,255,0.32)" : broken ? RED : VIOLET;
  const face = (
    <>
      <path d={OCT} fill={state === "held" && !hidden ? VIOLET : DARK} fillOpacity={state === "held" && !hidden ? 0.92 : 0.94} stroke={ink} strokeWidth={broken ? 2 : 1.5} />
      <path d="M16 6H32L42 16V32L32 42H16L6 32V16Z" fill="none" stroke={ink} strokeOpacity={0.28} strokeWidth={1} />
      <circle cx={24} cy={24} r={14.5} fill="none" stroke={state === "held" && !hidden ? DARK : ink} strokeOpacity={hidden ? 0.35 : 0.7} strokeWidth={2.4} strokeDasharray="1.2 4.87"
        className={state === "next" && !hidden && !calm ? "seal-spin" : undefined} style={{ transformOrigin: "24px 24px" }} />
      {hidden
        ? <rect x={13} y={19.5} width={22} height={9} fill="#000" stroke="rgba(255,255,255,0.18)" strokeWidth={0.6} />
        : <text x={24} y={31} textAnchor="middle" fontSize={21} fontFamily={READOUT} fill={state === "held" ? DARK : ink}>{String(n).padStart(2, "0")}</text>}
    </>
  );
  return (
    <svg viewBox="-3 -3 54 54" aria-hidden className={twMerge("block h-full w-full overflow-visible", broken && !hidden && !calm && "seal-flicker")}
      style={{ filter: hidden ? undefined : `drop-shadow(0 0 ${broken ? 7 : state === "intact" ? 2 : 5}px ${broken ? RED : VIOLET})` }}>
      {broken && !hidden ? (
        <>
          <defs>
            <clipPath id={`${id}l`}><polygon points={`-3,-3 ${CRACK} -3,51`} /></clipPath>
            <clipPath id={`${id}r`}><polygon points={`51,-3 ${CRACK} 51,51`} /></clipPath>
          </defs>
          <g clipPath={`url(#${id}l)`} transform="translate(-2.2 1.2) rotate(-3.5 24 24)">{face}</g>
          <g clipPath={`url(#${id}r)`} transform="translate(2.2 -1) rotate(3 24 24)">{face}</g>
          <polyline points={CRACK} fill="none" stroke="#fff" strokeOpacity={0.85} strokeWidth={0.9} />
          <path d="M4 41l3-2 1 3zM43 6l3 1-2 3zM39 44l2-3 2 2z" fill={RED} />
        </>
      ) : face}
      {state === "held" && !hidden && (
        <>
          <path d="M36.5 2.5h9v9h-9z" fill={DARK} stroke={VIOLET} strokeWidth={1} />
          <path d="M39 7.6v-1.5a2 2 0 0 1 4 0v1.5M38.4 7.6h5.2v3h-5.2z" fill="none" stroke={VIOLET} strokeWidth={1} />
          {Array.from({ length: Math.min(5, held) }, (_, k) => <rect key={k} x={3 + k * 4} y={44.5} width={2.6} height={2.6} fill={VIOLET} />)}
        </>
      )}
      {state === "next" && !hidden && <path d={OCT} fill="none" stroke={VIOLET} strokeWidth={3} strokeOpacity={0.55} className={calm ? undefined : "seal-pulse"} />}
    </svg>
  );
}

const STATE_SAYS: Record<SealState, string> = { intact: "Holding", next: "Next", held: "Held", broken: "Broken" };

/** A row of the card: what it is, and what is said of it. */
function Fact({ label, colour, children }: { label: string; colour: string; children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-[4.6rem_1fr] items-baseline gap-x-2">
      <dt className="font-display text-[9px] uppercase tracking-[0.24em] opacity-60" style={{ color: colour }}>{label}</dt>
      <dd className="text-[17px] leading-tight" style={{ color: colour }}>{children}</dd>
    </div>
  );
}

export function SealColumn({ broken, calm, zoom = 1, onReplay }: {
  /** Seals broken, 0 to ten. */
  broken: number;
  calm: boolean;
  zoom?: number;
  /** A broken seal's breach, watched again. */
  onReplay?: (n: number) => void;
}) {
  const known = broken >= 1, held = heldTimes(), out = broken >= STAGES;
  // THE FIRST TIME it is seen with anything to read: the words come up out of the bars, a seal after another. Once.
  const [reveals] = useState(() => { try { return known && window.localStorage.getItem(REVEALED_KEY) == null; } catch { return false; } });
  useEffect(() => { if (known) { try { window.localStorage.setItem(REVEALED_KEY, "1"); } catch { /* shown each time, then */ } } }, [known]);
  const lit = (broken / STAGES) * 100;
  return (
    <aside data-home-seals={broken} aria-label={known ? "The ten seals" : "Redacted"}
      className={twMerge("pointer-events-none absolute bottom-12 left-4 top-[4.75rem] z-[2] flex flex-col justify-center max-lg:hidden sm:left-8", !calm && !known && "seal-hush")}
      style={{ zoom, fontFamily: READOUT, ["--plate" as string]: "clamp(30px, 5.6vh, 50px)" } as CSSProperties}>
      <div className="pointer-events-auto relative flex flex-col border-l-2 py-2 pl-2 pr-3" style={{ borderColor: out ? RED : known ? VIOLET : "rgba(255,255,255,0.2)", background: `linear-gradient(90deg, ${DARK}f0 0%, ${DARK}d0 70%, ${DARK}00 100%)` }}>
        <div className="mb-[clamp(4px,1.2vh,12px)] flex items-baseline gap-2 pl-1 font-display text-[9px] uppercase tracking-[0.28em]" style={{ color: out ? RED : known ? VIOLET : "rgba(255,255,255,0.4)" }}>
          {known ? <><span>Seals</span><span className="opacity-50">//</span><span className="tabular-nums">{String(STAGES - broken).padStart(2, "0")} hold</span><span className="tabular-nums opacity-60">{containmentLeft(broken)}%</span></> : <Bars text="seals sealed" />}
        </div>
        <ol className="relative flex flex-col gap-[clamp(3px,1.1vh,12px)]">
          {/* THE RAIL they are on: red as far down as they are broken. */}
          <span aria-hidden className="absolute bottom-[calc(var(--plate)/2)] top-[calc(var(--plate)/2)] w-[2px]"
            style={{ left: "calc(var(--plate) / 2 - 1px)", background: known ? `linear-gradient(to bottom, ${RED} 0%, ${RED} ${lit}%, color-mix(in srgb, ${VIOLET} 45%, transparent) ${lit}%, color-mix(in srgb, ${VIOLET} 45%, transparent) 100%)` : "rgba(255,255,255,0.14)" }} />
          {SEALS.map((s, i) => (
            <Row key={s.n} seal={s} state={sealState(s.n)} known={known} calm={calm} held={held} reveal={reveals ? 0.5 + i * 0.22 : null} onReplay={onReplay} />
          ))}
        </ol>
      </div>
    </aside>
  );
}

function Row({ seal, state, known, calm, held, reveal, onReplay }: { seal: Seal; state: SealState; known: boolean; calm: boolean; held: number; reveal: number | null; onReplay?: (n: number) => void }) {
  const last = seal.n >= STAGES, broken = state === "broken";
  // What can be read of it: nothing before the first is broken; the last, never till it is; a cost, only of a seal broken or held.
  const named = known && (!last || broken), costed = known && (broken || state === "held");
  const ink = broken ? RED : VIOLET, dim = state === "intact" ? 0.62 : 1;
  const tilt = broken && !calm ? { rotate: `${((seal.n * 37) % 5 - 2) * 0.5}deg`, translate: `${((seal.n * 13) % 5) - 2}px 0` } : undefined;
  const word = (text: string, className?: string) => reveal != null && !calm ? <Text key="w" mode="decipher" delay={reveal} text={text} className={className} /> : <span className={className}>{text}</span>;
  return (
    <li className="group relative flex items-center gap-3" style={tilt}>
      <button type="button" aria-label={named ? `Seal ${seal.n}, ${seal.name}: ${STATE_SAYS[state].toLowerCase()}` : `Seal ${seal.n}: redacted`} aria-describedby={`seal-card-${seal.n}`}
        className="relative z-[1] shrink-0 cursor-help outline-none transition-transform duration-150 hover:scale-110 focus-visible:scale-110" style={{ width: "var(--plate)", height: "var(--plate)" }}>
        <Plate n={seal.n} state={state} hidden={!known} calm={calm} held={held} />
      </button>
      {/* BESIDE IT, where there is the room: its name, how it stands, and what it gives. */}
      <span className="hidden min-w-0 flex-col leading-none min-[1440px]:flex" style={{ width: "13.5rem", opacity: dim }}>
        <span className="flex items-center gap-2 font-display text-[10px] uppercase tracking-[0.22em]" style={{ color: known ? ink : "rgba(255,255,255,0.4)" }}>
          {named ? word(seal.name, "truncate") : <Bars text={seal.name} />}
          {known && state !== "intact" && <span className="shrink-0 border px-1 py-px text-[8px] tracking-[0.2em]" style={{ borderColor: ink, background: state === "next" ? "transparent" : ink, color: state === "next" ? ink : DARK }}>{STATE_SAYS[state]}</span>}
        </span>
        <span className="mt-1 truncate text-[15px]" style={{ color: known ? `color-mix(in srgb, ${VIOLET} 82%, #fff)` : "rgba(255,255,255,0.28)" }}>
          {named && seal.benefit ? word(seal.benefit) : <Bars className="flex-nowrap overflow-hidden" text={seal.benefit || "nothing is offered for this"} />}
        </span>
      </span>
      {/* ITS CARD, under the pointer or the focus. */}
      <div id={`seal-card-${seal.n}`} role="tooltip"
        className="pointer-events-none invisible absolute left-[calc(var(--plate)+0.9rem)] top-1/2 z-10 w-[23rem] -translate-y-1/2 translate-x-1 border opacity-0 transition-[opacity,translate] duration-150 group-focus-within:pointer-events-auto group-focus-within:visible group-focus-within:translate-x-0 group-focus-within:opacity-100 group-hover:pointer-events-auto group-hover:visible group-hover:translate-x-0 group-hover:opacity-100 min-[1440px]:left-[calc(var(--plate)+15.2rem)]"
        style={{ borderColor: known ? ink : "rgba(255,255,255,0.25)", background: "#06030c", boxShadow: `0 0 0 1px #000, 0 0 28px -6px ${known ? ink : "#000"}`, clipPath: "polygon(0 0, calc(100% - 14px) 0, 100% 14px, 100% 100%, 14px 100%, 0 calc(100% - 14px))" }}>
        <div className="flex items-center justify-between gap-3 border-b px-3 py-1.5 font-display text-[10px] uppercase tracking-[0.24em]" style={{ borderColor: "inherit", color: known ? ink : "rgba(255,255,255,0.45)" }}>
          <span className="flex min-w-0 items-center gap-2"><span className="tabular-nums">Seal {String(seal.n).padStart(2, "0")}</span><span className="opacity-50">//</span>{named ? <span className="truncate">{seal.name}</span> : <Bars text={seal.name} />}</span>
          {known ? <span className="shrink-0">{STATE_SAYS[state]}{state === "held" && held > 1 ? ` ×${held}` : ""}</span> : <Bars text="state" />}
        </div>
        <dl className="flex flex-col gap-2 px-3 py-2.5">
          <Fact label="Gives" colour={known ? VIOLET : "rgba(255,255,255,0.4)"}>{named && seal.benefit ? seal.benefit : <Bars text={seal.benefit || "nothing is offered for this"} />}</Fact>
          <Fact label="Costs" colour={known ? RED : "rgba(255,255,255,0.4)"}>
            {costed ? <span className="uppercase [text-shadow:0_0_10px_currentColor]">{seal.cost}</span> : <Bars text={seal.cost} />}
          </Fact>
          {known && (
            <p className="border-t pt-2 text-[15px] leading-tight text-white/55" style={{ borderColor: "rgba(255,255,255,0.12)" }}>
              {broken ? "Both are in force, every run."
                : state === "held" ? "Held: a third of what it gives is in force, and none of what it would cost. It will ask again."
                  : state === "next" ? (last ? "It is not asked for. It is fought for, at the end of a run." : seal.n === 1 ? "Press the logo." : "Asked for at the end of your next run. Approve it, or hold it.")
                    : "Not until the ones above it."}
            </p>
          )}
          {broken && onReplay && (
            <button type="button" onClick={() => onReplay(seal.n)} className="self-start border px-2 py-1 font-display text-[10px] uppercase tracking-[0.22em] outline-none transition-colors hover:bg-[#ff2d4a] hover:text-black focus-visible:bg-[#ff2d4a] focus-visible:text-black" style={{ borderColor: RED, color: RED }}>
              Watch again
            </button>
          )}
        </dl>
      </div>
    </li>
  );
}
