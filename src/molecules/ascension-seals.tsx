/**
 * WHAT IS ITS, IN THE ASCENSION: its words, typed in the terminal's face over
 * the AI's own; and the ten seals as a strip, typed as they are everywhere. @see game/ascension-hold, Cinematic, AscensionCard
 */
import { STAGES } from "../home/breach-art";
import { EntityGlitch, TALK_CPS, Text, entityGlitch } from "../ui/console";
import { IT_RED, TYPED } from "./it-eye";
import { SealRow } from "./seal-glyph";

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

/** THE TEN SEALS, in a strip: as they are typed everywhere. @see SealRow */
export function SealStrip({ broken, size = 12, placement = "top" }: { broken: number; size?: number; placement?: "top" | "bottom" }) {
  return <SealRow broken={broken} size={size} placement={placement} />;
}
