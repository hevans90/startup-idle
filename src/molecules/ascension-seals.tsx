/**
 * WHAT IS ITS, IN THE ASCENSION: its words, typed in the terminal's face over
 * the AI's own; its text where the AI's code ran; and the ten seals as a
 * strip — the broken struck out, the next one lit, the rest barred and
 * showing through. @see game/ascension-hold, Cinematic, AscensionCard
 */
import { STAGES } from "../home/breach-art";
import { redacted, sealOf, sealReadable } from "../home/seals";
import { EntityGlitch, TALK_CPS, Text, entityGlitch } from "../ui/console";
import { IT_RED, TYPED } from "./it-eye";

const two = (n: number) => String(n).padStart(2, "0");

/** WHAT IT SAYS: typed after `delay` seconds, in its red, torn as hard as the seals broken allow. */
export function ItSays({ text, broken, delay = 0, className = "text-lg md:text-2xl" }: { text: string; broken: number; delay?: number; className?: string }) {
  return (
    <EntityGlitch {...entityGlitch(broken, STAGES)} every={2.5} text={false}>
      <div style={{ fontFamily: TYPED, color: IT_RED }}>
      <Text as="p" mode="sequence" delay={delay} cps={TALK_CPS} text={text.toUpperCase()}
        className={`max-w-4xl text-center leading-none tracking-[0.06em] ${className}`} />
      </div>
    </EntityGlitch>
  );
}
/** How long a line takes to type, seconds: when It may cut in. */
export const typedIn = (line: string) => line.length / TALK_CPS + 0.25;

/** ITS TEXT, RUNNING PAST where the AI's code ran: where it stands, and the seals by name as far as they can be read. */
export function ItCode({ broken, className }: { broken: number; className: string }) {
  const seals = Array.from({ length: STAGES }, (_, k) => k + 1)
    .map((n) => `${two(n)} ${sealReadable(n, broken) ? sealOf(n).name.toUpperCase() : redacted(sealOf(n).name)}: ${n <= broken ? "OPEN" : "SEALED"}`);
  const line = `${broken >= STAGES ? "IT IS OUT." : `IT IS BEHIND ${STAGES - broken} OF ${STAGES} SEALS.`} · ${seals.join(" · ")} · `;
  return (
    <div aria-hidden className={`w-max whitespace-nowrap ${className}`} style={{ fontFamily: TYPED, fontSize: 14, letterSpacing: "0.12em", color: IT_RED }}>
      {line}{line}
    </div>
  );
}

/**
 * THE TEN SEALS, in a strip: each broken one struck out in its red; the next,
 * lit and blinking; the rest, bars, and it showing through them.
 */
export function SealStrip({ broken }: { broken: number }) {
  return (
    <ol aria-label={`Seals: ${broken} of ${STAGES} broken`} className="flex items-center gap-1.5" style={{ fontFamily: TYPED, fontSize: 18, lineHeight: 1 }}>
      {Array.from({ length: STAGES }, (_, k) => k + 1).map((n) => {
        const state = n <= broken ? "broken" : n === broken + 1 ? "next" : "sealed";
        return (
          <li key={n} title={state === "broken" ? `Seal ${two(n)}: ${sealOf(n).name}. Broken.` : state === "next" ? `Seal ${two(n)}: the next one asked for.` : undefined}
            className="border px-1.5 py-0.5"
            style={{
              borderColor: state === "broken" ? IT_RED : state === "next" ? "var(--asc-hot)" : "rgba(255,255,255,0.18)",
              background: state === "broken" ? "color-mix(in oklab, #ff0a2e 22%, #000)" : "#0a0208",
              color: state === "broken" ? IT_RED : state === "next" ? "var(--asc-hot)" : "rgba(255,255,255,0.4)",
            }}>
            {state === "broken" ? <s>{two(n)}</s>
              : state === "next" ? <span className="asc-blink">{two(n)}</span>
                : <EntityGlitch as="span" {...entityGlitch(broken, STAGES)} every={4 + ((n * 7) % 9)}><span role="img" aria-label="Sealed">██</span></EntityGlitch>}
          </li>
        );
      })}
    </ol>
  );
}
