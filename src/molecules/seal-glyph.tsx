/**
 * A SEAL, AS IT IS SHOWN EVERYWHERE: typed, not drawn — a small box of
 * characters, three lines of seven, in the terminal's face. The one look of a
 * seal in the whole game: down the left of home, in a strip on the founding
 * screens and the Ascension's card, by its name on the AI tab, on the fight
 * for one. Where it stands and how it is laid out is each screen's; what a
 * seal looks like is not.
 *  - HOLDING: its number in a box, faint. Past what can be read, fainter.
 *  - THE NEXT asked for: in the AI's colour, and something works at its sides.
 *  - HELD: bracketed, bright.
 *  - BROKEN: its box parted, and what is in it looks where the pointer is;
 *    now and then it shuts, or a character of its box is another for a moment.
 *  - BEFORE THE FIRST IS BROKEN: ten blanked boxes.
 * UNDER THE POINTER, each says the same thing wherever it is: its name, how it
 * stands, what it gives and what it costs — as far as each can be read yet.
 * Nothing moves where nothing is to move. @see SealColumn, SealRow, SealPop, sealState
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";

import { STAGES } from "../home/breach-art";
import { heldGives, redacted, sealOf, sealReadable, sealState, type SealState } from "../home/seals";
import { EntityGlitch, Label, entityGlitch } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { isCalm } from "../ui/motion";
import { TYPED } from "./it-eye";
import { rem } from "../ui/scale";

export const SEAL_INK: Record<SealState, string> = { intact: "var(--ui-console)", next: "var(--ui-ai)", held: "var(--ui-console)", broken: "var(--ui-bad)" };
const JUNK = "#%&$/\\?!;";

/** Where what is in a broken one looks. */
export type Gaze = { side: -1 | 0 | 1; rise: -1 | 0 | 1 };
/** What moves in them now: the next one's beat; the broken one that is shut; and a character of one's box, slipped. */
export type SealTick = { beat: boolean; shut: number; slip: { n: number; at: number; as: string } | null };
export const STILL: SealTick = { beat: false, shut: 0, slip: null };
const AHEAD: Gaze = { side: 0, rise: 0 };

/** A SEAL, in characters: three lines, seven across. */
export function sealArt(n: number, state: SealState, shown: boolean, beat: boolean, gaze: Gaze, shut: boolean): [string, string, string] {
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

/** A character of its box, another for a moment. (Never of its middle line: what is in it stays what it is.) */
export function slipped(art: readonly string[], slip: { at: number; as: string } | null): string[] {
  if (!slip) return [...art];
  return art.map((l, k) => { const at = slip.at - k * 7; return at >= 0 && at < 7 && l[at] !== " " && k !== 1 ? l.slice(0, at) + slip.as + l.slice(at + 1) : l; });
}

/** How a seal stands, with so many broken: as the game has it, or as a screen is told. */
export function stateWith(n: number, broken: number): SealState {
  if (n <= broken) return "broken";
  if (n === broken + 1) return sealState(n) === "held" ? "held" : "next";
  return "intact";
}

/** WHAT MOVES IN THEM, a beat at a time: none, where nothing is to move or none is broken. */
export function useSealTick(broken: number, on = true): SealTick {
  const [tick, setTick] = useState<SealTick>(STILL);
  useEffect(() => {
    if (!on || broken < 1) { setTick(STILL); return; }
    let n = 0;
    const id = window.setInterval(() => {
      n++;
      const pick = 1 + Math.floor(Math.random() * Math.max(1, Math.min(broken, STAGES)));
      setTick({ beat: n % 2 === 1, shut: n % 9 === 4 ? pick : 0, slip: n % 5 === 2 ? { n: pick, at: Math.floor(Math.random() * 21), as: JUNK[Math.floor(Math.random() * JUNK.length)] } : null });
    }, 420);
    return () => window.clearInterval(id);
  }, [broken, on]);
  return tick;
}

/** WHERE THE BROKEN ONES LOOK: toward the pointer, from where they are. */
export function useSealGaze(el: RefObject<HTMLElement | null>, on = true): Gaze {
  const [gaze, setGaze] = useState<Gaze>(AHEAD);
  useEffect(() => {
    if (!on) { setGaze(AHEAD); return; }
    let frame = 0, x = 0, y = 0;
    const look = () => {
      frame = 0;
      const r = el.current?.getBoundingClientRect();
      if (!r) return;
      const dx = x - (r.left + r.width / 2), dy = y - (r.top + r.height / 2);
      const side = dx > r.width / 2 + 40 ? 1 : dx < -r.width / 2 - 40 ? -1 : 0, rise = dy < -120 ? -1 : dy > 120 ? 1 : 0;
      setGaze((was) => (was.side === side && was.rise === rise ? was : { side, rise }));
    };
    const move = (e: PointerEvent) => { x = e.clientX; y = e.clientY; if (!frame) frame = requestAnimationFrame(look); };
    window.addEventListener("pointermove", move, { passive: true });
    return () => { window.removeEventListener("pointermove", move); if (frame) cancelAnimationFrame(frame); };
  }, [el, on]);
  return gaze;
}

/** ONE SEAL, typed. `size` is its type's, in pixels at 100%: it is three lines high and seven characters wide. */
export function SealGlyph({ n, state, known = true, named = true, tick = STILL, gaze = AHEAD, size = 12, className, style }: {
  n: number;
  state: SealState;
  /** Whether anything of the seals can be read yet: not before the first is broken. */
  known?: boolean;
  /** Whether this one can be read: the broken, and the next. */
  named?: boolean;
  tick?: SealTick;
  gaze?: Gaze;
  size?: number;
  className?: string;
  style?: CSSProperties;
}) {
  const art = slipped(sealArt(n, state, known, tick.beat, gaze, tick.shut === n), tick.slip?.n === n && state === "broken" ? tick.slip : null);
  return (
    <span aria-hidden data-seal={n} data-seal-state={known ? state : "redacted"} className={`inline-block shrink-0 whitespace-pre ${className ?? ""}`}
      style={{ fontFamily: TYPED, fontSize: rem(size), lineHeight: rem(size), color: known && named ? SEAL_INK[state] : "var(--ui-fg-faint)", opacity: !known ? 0.6 : !named ? 0.6 : state === "broken" ? 0.9 : 1, ...style }}>
      {art.join("\n")}
    </span>
  );
}

const STANDS: Record<SealState, string> = { intact: "Sealed", next: "Asked for next · not in force", held: "Held · half in force", broken: "Broken · in force" };
const two = (n: number) => String(n).padStart(2, "0");

/**
 * WHAT A SEAL SAYS OF ITSELF, with so many broken: how it stands, what it gives, what it costs. A broken one says
 * all of it; the next, what it gives, its cost barred; one held, the half it gives and no cost; past that, only that it is sealed.
 */
export function SealFacts({ n, broken }: { n: number; broken: number }) {
  const seal = sealOf(n), state = stateWith(n, broken), known = broken >= 1, named = known && sealReadable(n, broken);
  return (
    <div data-seal-facts={n} className="flex flex-col gap-1.5" style={{ fontFamily: TYPED, fontSize: "0.9375rem", lineHeight: 1.15 }}>
      <span style={{ color: named ? SEAL_INK[state] : undefined }}>{!known ? "Redacted" : named ? STANDS[state] : "Sealed · not in force"}</span>
      {named && (
        <div className="flex flex-col">
          <Label>Gives</Label>
          <span className="text-fg">{(state === "held" ? heldGives(n) : seal.benefit) || "Nothing."}</span>
        </div>
      )}
      {named && seal.cost && state !== "held" && state !== "intact" && (
        <div className="flex flex-col">
          <Label>Costs</Label>
          {state === "broken"
            ? <span className="text-bad">{seal.cost}</span>
            : <span role="img" aria-label="Its cost: redacted" className="break-all text-bad opacity-60">{redacted(seal.cost)}</span>}
        </div>
      )}
    </div>
  );
}

/** A SEAL'S POPOVER, round whatever shows it: the same on every screen. @see InfoPop */
export function SealPop({ n, broken, placement = "top", className, children }: { n: number; broken: number; placement?: "top" | "bottom" | "left" | "right"; className?: string; children: ReactNode }) {
  const named = broken >= 1 && sealReadable(n, broken);
  return (
    <InfoPop placement={placement} className={className}
      title={<span style={{ fontFamily: TYPED, fontSize: "1rem" }}>{two(n)} {named ? sealOf(n).name.toUpperCase() : <span role="img" aria-label="Redacted">{redacted(sealOf(n).name)}</span>}</span>}
      trigger={children}>
      <SealFacts n={n} broken={broken} />
    </InfoPop>
  );
}

/**
 * THE TEN SEALS, IN A ROW: the same ten, side by side — for a bar, a card, a panel. What is past the next one shows
 * through, each in its own time, the harder the more are broken. @see entityGlitch
 */
export function SealRow({ broken, size = 12, gap = 4, className, placement = "top" }: { broken: number; size?: number; gap?: number; className?: string; placement?: "top" | "bottom" | "left" | "right" }) {
  const calm = isCalm(), known = broken >= 1;
  const box = useRef<HTMLOListElement>(null);
  const tick = useSealTick(broken, !calm), gaze = useSealGaze(box, !calm && known);
  return (
    <ol ref={box} data-seal-row={broken} aria-label={known ? `Seals: ${Math.min(broken, STAGES)} of ${STAGES} broken` : "Redacted"} className={`flex items-center ${className ?? ""}`} style={{ gap: rem(gap) }}>
      {Array.from({ length: STAGES }, (_, k) => k + 1).map((n) => {
        const state = stateWith(n, broken), named = known && sealReadable(n, broken);
        const glyph = <SealGlyph n={n} state={state} known={known} named={named} tick={tick} gaze={gaze} size={size} />;
        return (
          <li key={n} className="flex">
            <SealPop n={n} broken={broken} placement={placement}>
              {known && !named && !calm ? <EntityGlitch as="span" {...entityGlitch(broken, STAGES)} every={4 + ((n * 7) % 9)} className="flex">{glyph}</EntityGlitch> : glyph}
            </SealPop>
          </li>
        );
      })}
    </ol>
  );
}
