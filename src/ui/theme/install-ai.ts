/**
 * THE AI'S COLOUR, INSTALLED: its role's faces (`--ui-ai`, `-soft`, `-line`,
 * and `--ui-ai-glow`, `--ui-ai-split`) written over the tokens in a second
 * `<style>`, and rewritten as its stance moves — so every frame, label and
 * console tinted the AI's, and its things on the map, are red when it stands
 * free and machine, cyan held among people, violet in the middle.
 * The map reads `aiHue()`; `__aiStance` (debug) holds a stance to look at.
 * @see game/ai-colour, tokens aiTokens
 */
import { stanceHue, type Hue } from "../../game/ai-colour";
import { setAiHue } from "../../game/ai-colour-now";
import { stanceNow } from "../../game/negotiation-now";
import type { Disposition } from "../../game/quests/types";
import { useGenerationStore } from "../../state/generation.store";
import { useQuestStore } from "../../state/quest.store";
import { aiTokens, type Theme } from "./tokens";

let held: Disposition | null = null;
let resync: (() => void) | null = null;

export { aiHue, aiLight } from "../../game/ai-colour-now";

/** Hold a stance to see it (debug); null lets go. */
export function holdStance(d: Disposition | null): void {
  held = d;
  resync?.();
}

const block = (theme: Theme, h: Hue) => Object.entries(aiTokens(theme, h)).map(([k, v]) => `--ui-${k}: ${v};`).join(" ");

/** The CSS for a colour. */
export const aiCss = (h: Hue): string => `:root { ${block("light", h)} }\n.dark { ${block("dark", h)} }`;

/** Write the AI's colour after the tokens, and keep it to the stance. Returns how to stop. */
export function installAiColour(doc: Document = document): () => void {
  const style = doc.createElement("style");
  style.dataset.ui = "ai";
  const tokens = doc.head.querySelector('style[data-ui="tokens"]');
  if (tokens) tokens.after(style); else doc.head.prepend(style);
  let was = "";
  const sync = () => {
    const d = held ?? stanceNow();
    const next = stanceHue(d);
    const key = `${next.h},${next.s}`;
    if (key === was) return;
    was = key;
    setAiHue(next);
    style.textContent = aiCss(next);
  };
  resync = sync;
  sync();
  const stops = [useQuestStore.subscribe(sync), useGenerationStore.subscribe(sync)];
  return () => { for (const s of stops) s(); resync = null; style.remove(); };
}
