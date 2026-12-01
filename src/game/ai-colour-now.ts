/**
 * THE AI'S COLOUR NOW: where it stands, as the installer last set it — for
 * what draws it on the map (its lights, its buildings' bands, its mains),
 * and a key that changes when it does, so what is drawn once is drawn again.
 * Set only by installAiColour. @see game/ai-colour, ui/theme/install-ai
 */
import { NEUTRAL, rgbOf, type Hue } from "./ai-colour";

let hue: Hue = NEUTRAL;
let light = rgbOf(NEUTRAL, 60);
let key = `${NEUTRAL.h},${NEUTRAL.s}`;

/** The AI's colour where it stands now. */
export const aiHue = (): Hue => hue;
/** Its light on the map, 0xRRGGBB: windows, drones, bands and lamps of the AI's. */
export const aiLight = (): number => light;
/** Its colour at a lightness, 0–100, 0xRRGGBB. */
export const aiAt = (l: number): number => rgbOf(hue, l);
/** Changes when its colour does: for what is drawn once and kept. */
export const aiColourKey = (): string => key;

/** Where it stands has moved: its colour now. */
export function setAiHue(next: Hue): void {
  hue = next;
  light = rgbOf(next, 60);
  key = `${next.h},${next.s}`;
}

/** The violets its buildings were drawn in, by hue: what turns with it. (Not the blues a little below, its coolant's and its Lattice's.) */
const VIOLETS = [238, 300] as const;
const tints = new Map<number, number>();
let tintKey = "";

/**
 * ONE OF ITS BUILDINGS' COLOURS, TURNED TO WHERE IT STANDS: a violet of the
 * model (its dark glass and walls, its lights) re-hued from its violet at the
 * middle to its colour now, its darks a little off it as they were drawn, as
 * light as it was; any other colour as it is. @see project-renderer, makePen
 */
export function aiTint(c: number): number {
  if (tintKey !== key) { tints.clear(); tintKey = key; }
  const was = tints.get(c);
  if (was !== undefined) return was;
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
  let out = c;
  if (d > 0.02) {
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    if (h >= VIOLETS[0] && h <= VIOLETS[1]) {
      const l = (max + min) / 2, s = d / (1 - Math.abs(2 * l - 1));
      const turned = (hue.h + (h - NEUTRAL.h) * 0.5 + 360) % 360;
      out = rgbOf({ h: turned, s: Math.min(100, s * 100 * (hue.s / NEUTRAL.s)) }, l * 100);
    }
  }
  tints.set(c, out);
  return out;
}
