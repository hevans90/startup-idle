/**
 * A TIP'S WORDS with the kinds in their own colours: "vibe coder" in its
 * rainbow, "10x dev" deciphering itself, as everywhere else in the game — or
 * `still`, in a line to be read: a word that comes and goes cannot be.
 * @see RainbowText, TenXDevText
 */
import { TenXDevText } from "../../utils/ten-x-utils";
import { RainbowText } from "../../utils/vibe-utils";

const KINDS = /(vibe coders?|10x devs?)/gi;

export function KindWords({ text, still = false }: { text: string; still?: boolean }) {
  return (
    <>
      {text.split(KINDS).map((part, i) =>
        i % 2 === 0 ? part
          : /^vibe/i.test(part) ? <RainbowText key={i} text={part} inline />
          : <TenXDevText key={i} text={part} static={still} />)}
    </>
  );
}
