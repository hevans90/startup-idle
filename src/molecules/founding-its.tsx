/**
 * WHAT IS ITS, AT THE FOUNDING: its words in the terminal's face; its motes
 * among the console's; the seals in the HUD with what they have in force;
 * the fourth step; the name over the door, corrected; and what it says as
 * you sign. Nothing here is drawn with no seal broken, or with it turned off.
 * @see game/founding-hold, FoundingShell
 */
import { useEffect, type CSSProperties } from "react";

import { tierOf } from "../game/ascension-hold";
import { brandOf, forceRows, handOff, motesOf, railStep } from "../game/founding-hold";
import { STAGES } from "../home/breach-art";
import { breachCount, useHorrorOff } from "../home/breaches";
import { heldTimes, redacted, sealEffects, sealOf, sealReadable } from "../home/seals";
import { EntityGlitch, Frame, Text, entityGlitch } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { useConsoleMotion } from "../ui/motion";
import { SealStrip } from "./ascension-seals";
import { IT_RED, TYPED } from "./it-eye";
import { rem } from "../ui/scale";

/** The seals open now, kept in step with its switch in the settings. */
export function useSeals(): number {
  useHorrorOff();
  return breachCount();
}

const two = (n: number) => String(n).padStart(2, "0");
const ITS: CSSProperties = { fontFamily: TYPED, color: IT_RED };

/** A LINE OF ITS, small: as it stands, or typed in after `delay` seconds. */
export function ItLine({ text, size = 15, typed = false, delay = 0, className = "" }: { text: string; size?: number; typed?: boolean; delay?: number; className?: string }) {
  if (!text) return null;
  const style = { ...ITS, fontSize: rem(size), lineHeight: 1.05, letterSpacing: "0.05em" };
  return typed
    ? <span style={style} className={className}><Text mode="sequence" delay={delay} text={text.toUpperCase()} /></span>
    : <span style={style} className={className}>{text.toUpperCase()}</span>;
}

/** A hash of a number to nought-to-one: where a mote is, the same every time. */
const at = (k: number, salt: number) => { const x = Math.sin(k * 127.1 + salt * 311.7) * 43758.5453; return x - Math.floor(x); };

/** ITS MOTES, among the console's: red ones rising, as many as its share; and from seven seals, squares that run straight. */
export function ItMotes({ broken }: { broken: number }) {
  const { calm } = useConsoleMotion();
  const { rising, runners } = motesOf(broken);
  if (calm || rising + runners === 0) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden opacity-60">
      <style>{`
        @keyframes found-rise { from { transform: translateY(0); } to { transform: translateY(-112vh); } }
        @keyframes found-run-x { from { transform: translateX(-4vw); } to { transform: translateX(104vw); } }
        @keyframes found-run-y { from { transform: translateY(-4vh); } to { transform: translateY(104vh); } }
      `}</style>
      {Array.from({ length: rising }, (_, k) => (
        <span key={`r${k}`} className="absolute bottom-[-0.5rem] size-[0.1875rem] rounded-full"
          style={{ left: `${at(k, 1) * 100}%`, background: IT_RED, animation: `found-rise ${10 + at(k, 2) * 9}s linear ${-at(k, 3) * 19}s infinite` }} />
      ))}
      {Array.from({ length: runners }, (_, k) => (k % 2 === 0
        ? <span key={`x${k}`} className="absolute left-0 size-[0.3125rem]"
            style={{ top: `${8 + at(k, 4) * 84}%`, background: IT_RED, animation: `found-run-x ${7 + at(k, 5) * 6}s steps(${40 + k * 4}, end) ${-at(k, 6) * 13}s infinite` }} />
        : <span key={`y${k}`} className="absolute top-0 size-[0.3125rem]"
            style={{ left: `${6 + at(k, 7) * 88}%`, background: IT_RED, animation: `found-run-y ${6 + at(k, 8) * 6}s steps(${36 + k * 4}, end) ${-at(k, 9) * 12}s infinite` }} />))}
    </div>
  );
}

/** WHAT THE SEALS HAVE IN FORCE, as rows of figures; and the ones still shut, barred and showing through. */
export function ForceRows({ broken, veiled = 2 }: { broken: number; veiled?: number }) {
  const rows = forceRows(sealEffects(broken, heldTimes() > 0));
  const shut = Math.min(veiled, STAGES - broken);
  return (
    <div className="flex flex-col gap-1 text-xs tabular-nums">
      {rows.length === 0 && <div className="flex justify-between gap-6 text-fg-faint"><span>In force</span><span>Nothing yet</span></div>}
      {rows.map((r) => (
        <div key={r.key} className="flex justify-between gap-6">
          <span className="text-fg-muted">{r.label}</span>
          <span className={r.good ? "text-good" : "text-bad"}>{r.value}</span>
        </div>
      ))}
      {Array.from({ length: shut }, (_, k) => broken + 1 + k).map((n) => (
        <EntityGlitch key={n} {...entityGlitch(broken, STAGES)} every={4 + ((n * 5) % 7)} className="flex justify-between gap-6" style={{ ...ITS, fontSize: "0.875rem" }}>
          <span>{two(n)} {sealReadable(n, broken) ? sealOf(n).name.toUpperCase() : redacted(sealOf(n).name)}</span>
          <span aria-label="Sealed">███</span>
        </EntityGlitch>
      ))}
    </div>
  );
}

/** THE SEALS, IN THE HUD: the ten in a strip, and under the pointer, what they have in force this run. */
export function HudSeals({ broken }: { broken: number }) {
  if (broken < 1) return null;
  return (
    <span className="flex items-center gap-2">
      {/* (Each seal says what it is, under the pointer; the count beside them, what all of them have in force.) */}
      <SealStrip broken={broken} size={11} placement="bottom" />
      <InfoPop placement="bottom" title={`${broken} of ${STAGES} seals open`}
        trigger={<span className="text-bad" style={{ fontFamily: TYPED, fontSize: "1rem" }}>{broken}/{STAGES}</span>}>
        <ForceRows broken={broken} />
      </InfoPop>
    </span>
  );
}

/** THE FOURTH STEP on the rail: there, numbered, and not to be pressed. */
export function ItRailStep({ broken }: { broken: number }) {
  const name = railStep(broken);
  if (!name) return null;
  return (
    <li aria-label="A fourth step, sealed" className="flex items-center gap-2">
      <span aria-hidden className="h-px w-8" style={{ background: IT_RED, opacity: 0.2 + 0.08 * broken }} />
      <Frame kind="corners" tone="bad" inner="px-2.5 py-1">
        <EntityGlitch as="span" {...entityGlitch(broken, STAGES)} active={name !== "IT"} style={{ ...ITS, fontSize: "0.9375rem", lineHeight: 1, letterSpacing: "0.12em" }}>
          04 {name}
        </EntityGlitch>
      </Frame>
    </li>
  );
}

/** THE NAME OVER THE DOOR: as it was with fewer than four seals open; then its T and its I are Its, and from eight the rest is struck. */
export function Brand({ name, broken, className }: { name: string; broken: number; className: string }) {
  if (tierOf(broken) < 2) return <Text mode="decipher" text={name} className={className} />;
  return (
    <EntityGlitch as="span" {...entityGlitch(broken, STAGES)} text={false} className={className}>
      <span role="img" aria-label={name}>
        {brandOf(name, broken).map((l, k) => (l.its
          ? <span key={k} aria-hidden style={{ ...ITS, fontSize: "1.35em", lineHeight: 0.8 }}>{l.ch}</span>
          : l.struck ? <s key={k} aria-hidden className="text-fg-faint decoration-[color:#ff0a2e]">{l.ch}</s> : <span key={k} aria-hidden>{l.ch}</span>))}
      </span>
    </EntityGlitch>
  );
}

/** How long the hand-off holds before the company loads, ms. */
export const HAND_MS = 2400;
/** Bars it strikes across the screen, by how much is Its. */
const BARS = [0, 5, 9, 14] as const;

/**
 * THE HAND-OFF: as the term sheet is signed, bars struck across the console
 * one after another — dark, each drawn in steps, none of them lit — and one
 * line of Its. Then the company loads. Nothing with no seal broken.
 */
export function HandOff({ broken, onDone }: { broken: number; onDone: () => void }) {
  useEffect(() => { const id = window.setTimeout(onDone, HAND_MS); return () => window.clearTimeout(id); }, [onDone]);
  const bars = BARS[tierOf(broken)];
  return (
    <div role="status" className="fixed inset-0 z-[70] flex items-center justify-center overflow-hidden">
      <style>{`@keyframes found-bar { from { transform: scaleX(0); } to { transform: scaleX(1); } }`}</style>
      {Array.from({ length: bars }, (_, k) => (
        <span key={k} aria-hidden className="absolute inset-x-0"
          style={{
            top: `${at(k, 11) * 94}%`, height: `${2 + at(k, 12) * 7}%`, background: "#0d0004", borderTop: "1px solid #5c0312", borderBottom: "1px solid #5c0312",
            transformOrigin: k % 2 ? "right" : "left", animation: `found-bar 0.5s steps(7, end) ${0.08 * k}s both`,
          }} />
      ))}
      <div className="relative border px-5 py-3" style={{ background: "#0d0004", borderColor: "#5c0312" }}>
        <ItLine text={handOff(broken)} size={24} typed delay={0.5} />
      </div>
    </div>
  );
}
