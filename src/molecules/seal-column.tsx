/**
 * THE TEN SEALS, down the left of home — TYPED, not drawn: ten small boxes of characters on a line of characters, in
 * the face and the faint colour the rest of what has got out is typed in. No ground of its own, no glow, no shapes.
 * IT IS KEPT IN A BOX IT CANNOT LEAVE: under the header, over the footer, left of the choices — measured, and cut off
 * at those edges whatever the window or its scale. Where that box is too small to read it in, it is not shown.
 * BEFORE THE FIRST IS BROKEN nothing of it can be read: ten blanked boxes, and blocks where every word would be.
 * ONCE IT IS, only what is in play can be read: the broken seals, and the one asked for next. Every seal past that
 * stays blocked out, name and all, since none of it is in force. What the next one COSTS stays blocked out until it
 * is broken or held. The last is never named until it is broken.
 * A SEAL HOLDING is faint. THE NEXT is in the AI's colour, and something works at its sides. ONE HELD is bracketed,
 * bright. ONE BROKEN has its box parted, and what is in it looks where the pointer is.
 * @see SEALS, sealState, SealAsk
 */
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";

import { twMerge } from "tailwind-merge";

import { STAGES } from "../home/breach-art";
import { SEALS, heldGives, heldTimes, sealReadable, sealState, type Seal, type SealState } from "../home/seals";
import { Text } from "../ui/console";

/** The face it is typed in: the terminal's, as the containment log is. */
const TYPED = "'VT323', 'Share Tech Mono', Consolas, monospace";
const READOUT = TYPED;
const REVEALED_KEY = "home-seals-revealed";
const INK: Record<SealState, string> = { intact: "var(--ui-console)", next: "var(--ui-ai)", held: "var(--ui-console)", broken: "var(--ui-bad)" };
const STATE_SAYS: Record<SealState, string> = { intact: "Sealed", next: "Asked next", held: "Held", broken: "Broken" };
/** Whether what it gives is in play, beside its name: the thing a list of bonuses must say first. */
const IN_FORCE: Record<SealState, string> = { intact: "", next: "Not in force", held: "Half in force", broken: "In force" };
/** A seal is four lines of type: three of box and one of the line they are on. So high, at the least and the most. */
const LINES = 4, PITCH = { least: 40, most: 68 };
/** How wide its box must be to be shown at all, and to have its words beside it. In its own measure. */
const LEAST = 236, WORDS = 318, GAP = 24, EDGE = 10;
const JUNK = "#%&$/\\?!;";

/** Where what is in a broken one looks. */
type Gaze = { side: -1 | 0 | 1; rise: -1 | 0 | 1 };

/** A SEAL, in characters: three lines, seven across. */
function typed(n: number, state: SealState, shown: boolean, beat: boolean, gaze: Gaze, shut: boolean): [string, string, string] {
  const d = String(n).padStart(2, "0"), no = `${d[0]} ${d[1]}`;
  if (!shown) return [".-----.", "|▒▒▒▒▒|", "'-----'"];
  if (state === "broken") {
    const pupil = shut ? "-" : gaze.rise < 0 ? "°" : gaze.rise > 0 ? "." : "@";
    const eye = shut || gaze.side === 0 ? `( ${pupil} )` : gaze.side > 0 ? `(  ${pupil})` : `(${pupil}  )`;
    return [".-/ \\-.", ` ${eye} `, "'-\\ /-'"];
  }
  if (state === "held") return ["[=====]", `[ ${no} ]`, "[=====]"];
  if (state === "next") return beat ? [".- - -.", `>>${no}<<`, "'- - -'"] : [".-----.", `> ${no} <`, "'-----'"];
  return [".-----.", `| ${no} |`, "'-----'"];
}

/** BLOCKS where words would be: a block a letter. Read aloud as redacted, and as nothing else. */
function Blocks({ text, className }: { text: string; className?: string }) {
  return <span role="img" aria-label="Redacted" className={twMerge("seal-bar inline-block max-w-full truncate align-bottom opacity-40", className)}>{text.replace(/\S/g, "█")}</span>;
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
  // THE FIRST TIME it is seen with anything to read: it is typed in, a seal after another. Once.
  const [reveals] = useState(() => { try { return known && window.localStorage.getItem(REVEALED_KEY) == null; } catch { return false; } });
  useEffect(() => { if (known) { try { window.localStorage.setItem(REVEALED_KEY, "1"); } catch { /* typed in each time, then */ } } }, [known]);
  // THE BOX IT HAS, on the screen: under the header, over the footer, left of the choices. Nothing of it is outside.
  const box = useRef<HTMLElement>(null);
  const [fit, setFit] = useState<{ top: number; height: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current, screen = el?.parentElement, menu = beside.current;
    if (!el || !screen || !menu) return;
    const measure = () => {
      const s = screen.getBoundingClientRect(), head = screen.querySelector(":scope > header")?.getBoundingClientRect(), foot = screen.querySelector(":scope > footer")?.getBoundingClientRect();
      const top = (head ? head.bottom : s.top + 64) - s.top + EDGE, bottom = (foot ? foot.top : s.bottom - 48) - s.top - EDGE;
      const next = { top: Math.round(top), height: Math.max(0, Math.round(bottom - top)), width: Math.max(0, Math.round(menu.getBoundingClientRect().left - s.left - GAP * zoom)) };
      setFit((was) => (was && was.top === next.top && was.height === next.height && was.width === next.width ? was : next));
    };
    measure();
    const seen = typeof ResizeObserver === "undefined" ? null : new ResizeObserver(measure);
    seen?.observe(screen); seen?.observe(menu);
    window.addEventListener("resize", measure);
    return () => { seen?.disconnect(); window.removeEventListener("resize", measure); };
  }, [beside, zoom]);
  // In its own measure: how wide, and how high a seal can be for ten of them and a line over them to go in.
  const width = fit ? Math.floor(fit.width / zoom) : 0, pitch = fit ? Math.min(PITCH.most, Math.floor(fit.height / zoom / (STAGES + 0.5))) : 0;
  const shows = fit != null && width >= LEAST && pitch >= PITCH.least;
  // WHICH IS BEING READ: the one under the pointer, or with the focus.
  const [open, setOpen] = useState<number | null>(null);
  // WHAT IS IN THE BROKEN ONES LOOKS WHERE THE POINTER IS; now and then one of them shuts, or a character of its box
  // is another for a moment; and what works at the next one's sides, works. (Not where nothing is to move.)
  const [gaze, setGaze] = useState<Gaze>({ side: 0, rise: 0 });
  const [tick, setTick] = useState<{ beat: boolean; shut: number; slip: { n: number; at: number; as: string } | null }>({ beat: false, shut: 0, slip: null });
  useEffect(() => {
    const el = box.current;
    if (!el || calm || !shows || broken <= 0) return;
    let frame = 0, x = 0, y = 0;
    const look = () => {
      frame = 0;
      const r = el.getBoundingClientRect(), dx = x - (r.left + 40 * zoom), dy = y - (r.top + r.height * (Math.min(broken, STAGES) / 2 / STAGES));
      const side = dx > 90 * zoom ? 1 : dx < 0 ? -1 : 0, rise = dy < -150 * zoom ? -1 : dy > 150 * zoom ? 1 : 0;
      setGaze((was) => (was.side === side && was.rise === rise ? was : { side, rise }));
    };
    const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; if (!frame) frame = requestAnimationFrame(look); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); if (frame) cancelAnimationFrame(frame); };
  }, [calm, shows, broken, zoom]);
  useEffect(() => {
    if (calm || !shows || !known) return;
    let n = 0;
    const id = window.setInterval(() => {
      n++;
      const pick = 1 + Math.floor(Math.random() * Math.max(1, Math.min(broken, STAGES)));
      setTick({ beat: n % 2 === 1, shut: n % 9 === 4 ? pick : 0, slip: n % 5 === 2 ? { n: pick, at: Math.floor(Math.random() * 21), as: JUNK[Math.floor(Math.random() * JUNK.length)] } : null });
    }, 420);
    return () => window.clearInterval(id);
  }, [calm, shows, known, broken]);
  const font = pitch / LINES, reading = open != null ? SEALS[open - 1] : null, words = width >= WORDS;
  return (
    <aside ref={box} data-home-seals={broken} aria-label={known ? "The ten seals" : "Redacted"}
      className={twMerge("pointer-events-none absolute left-0 items-center overflow-clip max-lg:hidden", shows ? "flex" : "hidden", !calm && !known && "seal-hush")}
      style={fit ? { top: fit.top, height: fit.height, width: fit.width } : { top: 0, height: 0, width: 0 }}>
      {shows && (
        <div className="relative pl-4 sm:pl-8" style={{ zoom, width, fontFamily: TYPED, fontSize: font, lineHeight: `${font}px` }}
          onPointerLeave={() => setOpen(null)} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOpen(null); }}
          onKeyDown={(e) => { if (e.key === "Escape") setOpen(null); }}>
          {/* WHAT IT IS, over the first of them: a line of the same type. */}
          <div className="truncate whitespace-pre pb-[0.5em] text-fg-faint" style={{ color: out ? INK.broken : undefined }}>
            {known ? `:: SEALS ${String(STAGES - broken).padStart(2, "0")}/${STAGES} HOLD` : <Blocks text=":: seals sealed" />}
          </div>
          <ol className="relative flex flex-col">
            {SEALS.map((s, i) => {
              const state = sealState(s.n);
              return (
                <Row key={s.n} seal={s} state={state} known={known} calm={calm} words={words} hushed={open != null && open !== s.n} last={i === STAGES - 1}
                  art={typed(s.n, state, known, tick.beat, gaze, tick.shut === s.n)} slip={tick.slip?.n === s.n && state === "broken" ? tick.slip : null}
                  reveal={reveals ? 0.4 + i * 0.2 : null} onOpen={() => setOpen(s.n)} />
              );
            })}
          </ol>
          {reading && <Card seal={reading} state={sealState(reading.n)} known={known} held={held} pitch={pitch} narrow={!words} onReplay={onReplay} />}
        </div>
      )}
    </aside>
  );
}

function Row({ seal, state, known, calm, words, hushed, last, art, slip, reveal, onOpen }: {
  seal: Seal; state: SealState; known: boolean; calm: boolean; words: boolean; hushed: boolean; last: boolean; art: [string, string, string];
  slip: { at: number; as: string } | null; reveal: number | null; onOpen: () => void;
}) {
  const broken = state === "broken";
  // What can be read of it: the broken and the next, and nothing past that. @see sealReadable
  const named = known && sealReadable(seal.n), ink = named ? INK[state] : "var(--ui-fg-faint)";
  // (A character of its box, another for a moment.)
  const lines = slip ? art.map((l, k) => { const at = slip.at - k * 7; return at >= 0 && at < 7 && l[at] !== " " && k !== 1 ? l.slice(0, at) + slip.as + l.slice(at + 1) : l; }) : art;
  const word = (text: string) => reveal != null && !calm ? <Text key="w" mode="decipher" delay={reveal} text={text} /> : text;
  return (
    <li>
      <button type="button" onPointerEnter={onOpen} onFocus={onOpen} onClick={onOpen}
        aria-label={named ? `Seal ${seal.n}, ${seal.name}: ${STATE_SAYS[state].toLowerCase()}, ${IN_FORCE[state].toLowerCase()}` : `Seal ${seal.n}: redacted`} aria-describedby="seal-card"
        className="group pointer-events-auto flex w-full cursor-help items-start gap-[1.2em] text-left outline-none">
        <span aria-hidden className="shrink-0 whitespace-pre transition-opacity duration-150 group-hover:opacity-100 group-focus-visible:opacity-100"
          style={{ color: ink, opacity: !known ? 0.5 : !named ? 0.38 : broken ? 0.9 : 1 }}>
          {lines.join("\n")}{"\n"}
          {/* (The line they are on: whole between two that hold, and not, under one that does not.) */}
          <span style={{ opacity: last ? 0 : 0.7 }}>{broken ? "   :   " : "   |   "}</span>
        </span>
        {/* BESIDE IT, where there is the room: its name, how it stands, and what it gives. */}
        {words && (
          <span className="flex min-w-0 flex-1 flex-col whitespace-pre transition-opacity duration-150" style={{ opacity: hushed ? 0.15 : 1 }}>
            <span className="truncate uppercase" style={{ color: ink, opacity: !known ? 0.6 : !named ? 0.55 : 1 }}>
              {named ? word(seal.name) : <Blocks text={seal.name} />}
              {named && <span className="opacity-70">{` -- ${IN_FORCE[state]}`}</span>}
            </span>
            <span className={twMerge("line-clamp-2 whitespace-normal", named && state === "next" ? "text-ai" : "text-fg-faint")}>
              {named ? word(state === "held" ? heldGives(seal.n) : seal.benefit || "Nothing.") : <Blocks text={seal.benefit || "nothing is offered for this"} />}
            </span>
          </span>
        )}
      </button>
    </li>
  );
}

/** A line of the card: what it is, and what is said of it. */
function Fact({ label, className, narrow, children }: { label: string; className: string; narrow: boolean; children: ReactNode }) {
  return (
    <div className={twMerge("grid items-baseline gap-x-2", !narrow && "grid-cols-[3.4rem_1fr]", className)}>
      <dt className="text-[13px] uppercase opacity-60">{label}</dt>
      <dd className="text-[16px] leading-[1.05]">{children}</dd>
    </div>
  );
}

/** ITS CARD: in the same box, beside its seal, over its own words and nothing else. */
function Card({ seal, state, known, held, pitch, narrow, onReplay }: { seal: Seal; state: SealState; known: boolean; held: number; pitch: number; narrow: boolean; onReplay?: (n: number) => void }) {
  const final = seal.n >= STAGES, broken = state === "broken", named = known && sealReadable(seal.n), costed = named && (broken || state === "held");
  const ink = named ? INK[state] : "var(--ui-fg-faint)", upper = seal.n <= STAGES / 2;
  return (
    <div id="seal-card" role="tooltip" data-seal-card={seal.n} className="pointer-events-auto absolute right-0 z-10 border border-dashed bg-surface-0 px-2.5 py-2 text-fg"
      style={{ left: `calc(${narrow ? "1rem" : "2rem"} + 8.2em)`, fontFamily: READOUT, ...(upper ? { top: `calc(1.5em + ${pitch * (seal.n - 1)}px)` } : { bottom: pitch * (STAGES - seal.n) + pitch / LINES }),
        borderColor: `color-mix(in srgb, ${ink} 55%, transparent)` }}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-[14px] uppercase leading-none" style={{ color: ink }}>
        <span className="min-w-0 truncate">{named ? `#${String(seal.n).padStart(2, "0")} ${seal.name}` : <Blocks text={`#00 ${seal.name}`} />}</span>
        <span className="shrink-0 opacity-80">{named ? `[${STATE_SAYS[state]}${state === "held" && held > 1 ? ` x${held}` : ""}]` : known ? "[Sealed]" : "[Redacted]"}</span>
      </div>
      <dl className="mt-2 flex flex-col gap-1.5">
        <Fact label="Gives" narrow={narrow} className={named ? "text-ai" : "text-fg-faint"}>{named ? seal.benefit || "Nothing." : <Blocks className="whitespace-normal" text={seal.benefit || "nothing is offered for this"} />}</Fact>
        <Fact label="Costs" narrow={narrow} className={costed ? "text-bad" : "text-fg-faint"}>{costed ? seal.cost : <Blocks className="whitespace-normal" text={seal.cost} />}</Fact>
        <p className="border-t border-dashed border-line-quiet pt-1.5 text-[15px] leading-[1.1] text-fg-muted">
          {!known ? "You are not cleared to read this."
            : !named ? "Sealed, and not in force. It can be read once the seal before it is broken."
              : broken ? (final ? "Broken. It is out." : "Broken. Both are in force in every run.")
                : state === "held" ? `You held it${held > 1 ? ` ${held} times` : ""}. You get half of what it gives: ${heldGives(seal.n)} You pay none of its cost. The AI asks for it again at the end of your next run.`
                  : final ? "Not in force. The AI does not ask for this one. You fight for it at the end of a run."
                    : seal.n === 1 ? "Not broken. Press the logo."
                      : "Not in force yet. The AI asks for it at the end of your next run. Approve, and both apply in every run after. Refuse, and you fight to hold it."}
        </p>
        {broken && onReplay && (
          <button type="button" onClick={() => onReplay(seal.n)} className="self-start text-[15px] uppercase leading-none text-bad outline-none hover:bg-bad hover:text-black focus-visible:bg-bad focus-visible:text-black">
            {"[ > Watch again ]"}
          </button>
        )}
      </dl>
    </div>
  );
}
