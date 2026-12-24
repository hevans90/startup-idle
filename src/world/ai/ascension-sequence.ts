/**
 * World v2 — THE ASCENSION SEQUENCE: when the singularity reaches 100 with the
 * map up, a few seconds of it on the map before the AI asks — the camera to
 * the Data Centre, light flooding out to every rack, the holograms pouring
 * into the streets, the sky going violet — and then the card. Its beats are
 * timed here, so the map, the sound and the captions keep together. Live state;
 * not saved: a reload goes to its end, or plays it if it was never seen. Told
 * "not yet", it goes off the map, and the town is as it ever was till the
 * player begins. @see AiLayer, AscensionCard, useAscensionUiStore
 */

/** How long it plays, ms. */
export const SEQUENCE_MS = 18_000;
/** How long its dark takes to go off the map when it is told to wait, and to come over it when it is skipped or taken up at its end, ms. */
export const SHADE_MS = 1600;

let started: number | null = null;
/** When it began to go off the map, told to wait; and when it began to come over it, taken up at its end. */
let leaving: number | null = null;
let coming: number | null = null;
/** Skipped by a click: when, and how it stood on the map then — it goes on from there to its end. @see SHADE_MS */
let skipped: { at: number; p: number } | null = null;

/**
 * The sequence, moved on: started the moment the meter is full, forgotten as
 * soon as it is not (a shutdown), and let go off the map while the AI has been
 * told to wait. Returns whether it started just now — the scene's cue to move
 * the camera.
 */
export function stepSequence(value: number, now: number, waiting = false): boolean {
  if (value < 100) { started = leaving = coming = skipped = null; return false; }
  if (waiting) {
    if (started === null) return false;
    leaving ??= now;
    if (now - leaving >= SHADE_MS) started = leaving = coming = skipped = null;
    return false;
  }
  // (Begun before its dark was off the map: it comes back from where it had got to, not in a frame. The ease is the same both ways.)
  if (leaving !== null) {
    const back = 1 - Math.min(1, (now - leaving) / SHADE_MS);
    coming = now - SHADE_MS * (coming === null ? back : Math.min(back, (now - coming) / SHADE_MS));
    leaving = null;
  }
  if (started !== null) return false;
  started = now;
  coming = skipped = null;
  return true;
}

/**
 * Played to its end at once, for the card — a click skipped it; or, `seen` already at this 100% — while on the map its
 * last frame comes over the town gently: from nothing, or from how it stood when it was skipped.
 */
export function skipSequence(now: number, seen = false): void {
  if (started === null) return;
  skipped = seen ? null : { at: now, p: sequenceProgress(now) };
  started = now - SEQUENCE_MS;
  coming = seen ? now : null;
}

/** How far into it, 0 to 1; 0 with none playing. */
export const sequenceProgress = (now: number) => (started === null ? 0 : Math.min(1, (now - started) / SEQUENCE_MS));

/** How much of it is on the map, 0 to 1: less as it goes, told to wait. @see SHADE_MS */
export function sequenceShade(now: number): number {
  const out = leaving === null ? 1 : 1 - ease((now - leaving) / SHADE_MS);
  return coming === null ? out : Math.min(out, ease((now - coming) / SHADE_MS));
}

/** Skipped, how far it has come from how it stood then to its end, 0 to 1; 1 with nothing to come from. */
const arrived = (now: number) => (skipped === null ? 1 : ease((now - skipped.at) / SHADE_MS));

/** Its intensity on the map: building over the first half, held after. */
export function sequenceIntensity(now: number): number {
  const at = (p: number) => Math.min(1, p / 0.5), k = arrived(now), end = at(sequenceProgress(now));
  return (k >= 1 ? end : at(skipped!.p) + (end - at(skipped!.p)) * k) * sequenceShade(now);
}

/**
 * ITS BEATS, from how far in it is (0–1), each 0–1 — what the map, the sound
 * and the lines play to:
 *   DIM     the town's lights go down, and the grade turns violet;
 *   GATHER  light drawn out of every building in town, streaming to the Data Centre;
 *   LINKS   the racks ignite one by one, nearest first, arcs to its roof;
 *   SIGIL   a great turning sigil burns into the ground round it;
 *   RINGS   shockwaves out across the ground;
 *   BOLTS   lightning between the racks and it, more and more;
 *   BEAM    the column climbs off its roof into the sky;
 *   FORM    the AI gathers itself, a sun above the roof;
 *   RISE    and it goes up the column, out of the sky, a gate opening for it;
 *   FLASH   it is gone: a swell of light at the column, risen over half a second, never over the whole map;
 *   AFTER   embers falling, the column thinning, the sigil cooling — for the card.
 *   BREACH  its colour turning from violet to red, as it breaks out;
 *   CUT     the signal lost for a moment, at each turn of it. @see CUTS
 */
export type Beats = {
  p: number; dim: number; gather: number; links: number; sigil: number; rings: number; bolts: number;
  beam: number; form: number; rise: number; flash: number; after: number;
  breach: number; cut: number;
};
/** Where the signal is lost for a moment: the town going dark, the column, the rise, just before the flash. */
export const CUTS = [0.1, 0.36, 0.58, 0.845] as const;
/** How long a cut lasts, as a share of the sequence. */
const CUT = 0.014;
const ease = (x: number) => { const k = Math.max(0, Math.min(1, x)); return k * k * (3 - 2 * k); };
const lin = (x: number) => Math.max(0, Math.min(1, x));
export const FLASH_AT = 0.86;
/** How long the flash lasts, and how much of that it takes to rise — half a second, never in a frame — as shares of the sequence. */
export const FLASH_LASTS = 0.11, FLASH_RISES = 0.03;
export function beatsAt(p: number): Beats {
  const after = p < FLASH_AT ? 0 : ease((p - FLASH_AT) / 0.12);
  return {
    p,
    dim: ease(p / 0.1),
    gather: ease((p - 0.04) / 0.12) * (1 - ease((p - 0.6) / 0.2)),
    links: lin((p - 0.08) / 0.3),
    sigil: ease((p - 0.1) / 0.22) * (1 - 0.4 * after),
    rings: p < 0.14 ? 0 : ease((p - 0.14) / 0.1) * (1 - after),
    bolts: p < 0.28 ? 0 : lin((p - 0.28) / 0.4) * (1 - after),
    beam: ease((p - 0.36) / 0.18),
    form: ease((p - 0.42) / 0.14),
    rise: p < 0.58 ? 0 : Math.pow(lin((p - 0.58) / (FLASH_AT - 0.58)), 2.2),
    flash: p < FLASH_AT ? 0 : p < FLASH_AT + FLASH_RISES ? ease((p - FLASH_AT) / FLASH_RISES) : 1 - lin((p - FLASH_AT - FLASH_RISES) / (FLASH_LASTS - FLASH_RISES)),
    after,
    breach: ease((p - 0.3) / 0.4),
    cut: CUTS.reduce((n, c) => Math.max(n, p >= c && p < c + CUT ? 1 - (p - c) / CUT : 0), 0),
  };
}
/**
 * The beats as the MAP plays them now; all nought with none playing. Going off
 * it, each fades with the shade — but what is over stays over (`after`), or
 * what it put away would come back. CALM: no flash, no bolts, no cuts. @see sequenceShade
 */
export function beatsNow(now: number, calm = false): Beats {
  const b = beatsAt(sequenceProgress(now)), k = sequenceShade(now), on = arrived(now);
  // (Skipped: each from where it stood to where it ends. @see skipSequence)
  if (on < 1) {
    const from = beatsAt(skipped!.p);
    for (const x of Object.keys(b) as (keyof Beats)[]) if (x !== "p") b[x] = from[x] + (b[x] - from[x]) * on;
  }
  const c = calm ? { flash: 0, bolts: 0, cut: 0 } : {};
  if (k >= 1) return { ...b, ...c };
  return {
    p: b.p, after: b.after, dim: b.dim * k, gather: b.gather * k, links: b.links * k, sigil: b.sigil * k, rings: b.rings * k, bolts: b.bolts * k,
    beam: b.beam * k, form: b.form * k, rise: b.rise * k, flash: b.flash * k, breach: b.breach * k, cut: b.cut * k, ...c,
  };
}

/** Whether it has played to the end, so the card can ask. */
export const sequenceDone = (now: number) => started !== null && now - started >= SEQUENCE_MS;

/** Seconds the `singularity` fixture takes over each stage, and over the Ascension at the end. */
export const FIXTURE_STAGE_SECONDS = 15;
export const FIXTURE_ASCENSION_SECONDS = 18;

/**
 * THE `singularity` FIXTURE'S PREVIEW: the meter run up through every stage,
 * `FIXTURE_STAGE_SECONDS` each, then the Ascension played out, and round again.
 * `t` in seconds. @see buildSingularity
 */
export function aiFixturePreview(t: number): { value: number; ascension: number; beats?: Beats; training: boolean; plan?: undefined } {
  const rise = 5 * FIXTURE_STAGE_SECONDS, k = t % (rise + FIXTURE_ASCENSION_SECONDS);
  if (k < rise) return { value: (k / rise) * 100, ascension: 0, training: Math.floor(k / FIXTURE_STAGE_SECONDS) % 2 === 1 };
  const p = (k - rise) / FIXTURE_ASCENSION_SECONDS;
  return { value: 100, ascension: Math.min(1, p / 0.5), beats: beatsAt(p), training: false };
}
