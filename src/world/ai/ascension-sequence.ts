/**
 * World v2 — THE ASCENSION SEQUENCE: when the singularity reaches 100 with the
 * map up, a few seconds of it on the map before the AI asks — the camera to
 * the Data Centre, light flooding out to every rack, the holograms pouring
 * into the streets, the sky going violet — and then the card. Its beats are
 * timed here, so the map, the sound and the captions keep together. Live state;
 * not saved: a reload plays it again. @see AiLayer, AscensionCard
 */

/** How long it plays, ms. */
export const SEQUENCE_MS = 18_000;

let started: number | null = null;

/**
 * The sequence, moved on: started the moment the meter is full, forgotten as
 * soon as it is not (a shutdown). Returns whether it started just now — the
 * scene's cue to move the camera.
 */
export function stepSequence(value: number, now: number): boolean {
  if (value < 100) { started = null; return false; }
  if (started !== null) return false;
  started = now;
  return true;
}

/** Played to its end at once: a click skipped it, or it was seen already at this 100%. */
export function skipSequence(now: number): void {
  if (started !== null) started = now - SEQUENCE_MS;
}

/** How far into it, 0 to 1; 0 with none playing. */
export const sequenceProgress = (now: number) => (started === null ? 0 : Math.min(1, (now - started) / SEQUENCE_MS));

/** Its intensity on the map: building over the first half, held after. */
export const sequenceIntensity = (now: number) => Math.min(1, sequenceProgress(now) / 0.5);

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
 *   FLASH   it is gone: a burst of light over the town;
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
    flash: p < FLASH_AT ? 0 : Math.max(0, 1 - (p - FLASH_AT) / 0.08),
    after,
    breach: ease((p - 0.3) / 0.4),
    cut: CUTS.reduce((n, c) => Math.max(n, p >= c && p < c + CUT ? 1 - (p - c) / CUT : 0), 0),
  };
}
/** The beats now; all nought with none playing. */
export const beatsNow = (now: number): Beats => beatsAt(sequenceProgress(now));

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
