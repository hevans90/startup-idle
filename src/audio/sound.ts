/**
 * SOUND: every sound the game makes but its music, made here in Web Audio — no
 * files, so nothing to load; the music is files, and its own. @see audio/music
 * Three buses under a master, each at its own
 * level: the game's effects, the interface's, and the town's ambience.
 *
 *  - EFFECTS (`sfx`): a click for a button, a thud for a building going up, a
 *    pop for a house growing, a coin for a port's fee, a crumble for a
 *    demolition; a soft rising chirp as the AI's transmission comes in, and a
 *    confirm tone for a decision made. The same one again within `REPEAT_MS`
 *    is dropped, so AI mode building a block is a patter and not a roar.
 *  - THE INTERFACE (`INTERFACE`, on its own bus): a click, a tick under the
 *    pointer (if asked for), a panel opening and closing, a purchase
 *    confirmed, a refusal, an alert, the AI's transmission and a decision —
 *    pitched up a little as the AI takes the console over. @see setConsoleMix
 *  - AMBIENCE (`ambience`): a low hum that swells with the town, birds by
 *    day, crickets by night.
 *
 * Browsers will not start audio before a gesture, so nothing is made until the
 * first pointer or key; and where there is no `AudioContext` at all (tests,
 * old browsers) every call is a no-op. Volume and mute are the player's, in
 * settings. @see SoundControls
 */
export type Sfx = "click" | "build" | "pop" | "coin" | "crumble" | "transmission" | "decision"
  | "tick" | "open" | "close" | "confirm" | "deny" | "alert" | "horn" | "ascend" | "surge" | "glitch";
/** The interface's sounds, on its own bus. */
export const INTERFACE: ReadonlySet<Sfx> = new Set(["click", "transmission", "decision", "tick", "open", "close", "confirm", "deny", "alert"]);

/** The same sound again within this long is dropped, ms. */
export const REPEAT_MS = 70;
/** How loud the ambience sits under the effects, at its fullest. */
const AMBIENT = 0.35;

type Bus = { ctx: AudioContext; master: GainNode; sfx: GainNode; ui: GainNode; amb: GainNode; ambLevel: GainNode; noise: AudioBuffer; hum: GainNode | null; birds: number; crickets: number };

let bus: Bus | null = null;
let level = { volume: 0.6, muted: false };
/** Each bus's share of the level, and whether the interface ticks. */
let mix = { effects: 1, interface: 0.5, ambience: 1, ticks: false };
/** What may give leave to play: a press, its lift (a touch gives leave only then), a key, a click. */
export const GESTURES = ["pointerdown", "pointerup", "keydown", "click"] as const;

/** How far the AI has taken the console over, 0–1: the interface's pitch rises with it. @see installTheme */
let consoleMix = 0;
const last: Partial<Record<Sfx, number>> = {};
let mood = { town: 0, night: 0 };
/** When the ambience was last told about the town; it fades out if that stops — the map hidden. */
let heardAt = 0;
const QUIET_AFTER_MS = 2000;

/** Whether this browser can play sound at all. */
export const canPlay = () => typeof AudioContext !== "undefined";

/** The level the player set: 0–1, and muted or not. */
export function setLevel(volume: number, muted: boolean) {
  level = { volume: Math.max(0, Math.min(1, volume)), muted };
  if (bus) bus.master.gain.setTargetAtTime(gainNow(), bus.ctx.currentTime, 0.05);
}
/** What the master gain is, for the level set. */
export const gainNow = () => (level.muted ? 0 : level.volume * level.volume);

/** Each bus's share of the level, and whether the interface ticks under the pointer. */
export function setMix(m: Partial<typeof mix>) {
  mix = { ...mix, ...m };
  if (!bus) return;
  const t = bus.ctx.currentTime;
  bus.sfx.gain.setTargetAtTime(mix.effects, t, 0.05);
  bus.ui.gain.setTargetAtTime(mix.interface, t, 0.05);
  bus.ambLevel.gain.setTargetAtTime(mix.ambience, t, 0.05);
}
export const mixNow = () => mix;
/** The takeover's mix, for the interface's pitch. */
export const setConsoleMix = (m: number) => { consoleMix = Math.max(0, Math.min(1, m)); };

/** Start the bus, on the first gesture. Safe to call again. */
export function unlock(): void {
  if (bus || !canPlay()) { if (bus && bus.ctx.state !== "running") void bus.ctx.resume(); return; }
  const ctx = new AudioContext();
  const master = ctx.createGain();
  master.gain.value = gainNow();
  master.connect(ctx.destination);
  const sfx = ctx.createGain();
  sfx.gain.value = mix.effects;
  sfx.connect(master);
  const ui = ctx.createGain();
  ui.gain.value = mix.interface;
  ui.connect(master);
  // The ambience swells and fades by itself; its level sits after that.
  const ambLevel = ctx.createGain();
  ambLevel.gain.value = mix.ambience;
  ambLevel.connect(master);
  const amb = ctx.createGain();
  amb.gain.value = 0;
  amb.connect(ambLevel);
  // A second of white noise, for the thuds, crumbles and the hum.
  const noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  bus = { ctx, master, sfx, ui, amb, ambLevel, noise, hum: null, birds: 0, crickets: 0 };
  startHum(bus);
  // The map's ticker drives the ambience; with the map away, it goes quiet.
  setInterval(() => {
    if (bus && performance.now() - heardAt > QUIET_AFTER_MS) bus.amb.gain.setTargetAtTime(0, bus.ctx.currentTime, 0.5);
  }, 500);
}

/** What can be acted on: a click on it clicks, a pointer arriving on it ticks. */
const ACTABLE = "button:not(:disabled), [role=button], [role=tab], input[type=checkbox], select";
/** A tick at most this often, ms; never twice for the same thing. */
const TICK_MS = 60;

/** A sound asked for before the context runs is still worth playing this long after, ms. */
const LATE_MS = 250;

/** Listen for the first gesture, for clicks on buttons and, if asked for, for the pointer arriving on one. Returns how to stop. */
export function listen(): () => void {
  if (typeof window === "undefined") return () => {};
  const first = () => unlock();
  const click = (e: MouseEvent) => {
    const t = e.target as HTMLElement | null;
    if (t?.closest?.(ACTABLE)) sfx("click");
  };
  let over: Element | null = null, tickedAt = 0;
  const hover = (e: PointerEvent) => {
    if (!mix.ticks || e.pointerType === "touch") return;
    const el = (e.target as HTMLElement | null)?.closest?.(ACTABLE) ?? null;
    if (el === over) return;
    over = el;
    const now = performance.now();
    if (el && now - tickedAt >= TICK_MS) { tickedAt = now; sfx("tick"); }
  };
  // (Every one of them: a touch gives leave to play on its lift, not its press. @see GESTURES)
  for (const type of GESTURES) window.addEventListener(type, first, { capture: true });
  window.addEventListener("click", click, { capture: true });
  window.addEventListener("pointerover", hover, { capture: true, passive: true });
  return () => {
    for (const type of GESTURES) window.removeEventListener(type, first, { capture: true });
    window.removeEventListener("click", click, { capture: true });
    window.removeEventListener("pointerover", hover, { capture: true });
  };
}

/** Play an effect, if the bus has started and it is not a repeat. */
export function sfx(name: Sfx): void {
  if (!bus || level.muted || level.volume <= 0) return;
  const now = performance.now();
  // NOT RUNNING YET: its clock stands still, and all that was asked for meanwhile would sound at once when it starts.
  // Played if that is in a moment, as on the first press; else dropped.
  if (bus.ctx.state !== "running") {
    void bus.ctx.resume().then(() => { if (bus?.ctx.state === "running" && performance.now() - now < LATE_MS) sfx(name); }, () => {});
    return;
  }
  if (now - (last[name] ?? -Infinity) < REPEAT_MS) return;
  last[name] = now;
  const { ctx } = bus, t = ctx.currentTime;
  // THE INTERFACE'S, on its bus, a little higher as the AI takes the console over.
  const ui = INTERFACE.has(name) ? bus.ui : bus.sfx, p = INTERFACE.has(name) ? 1 + 0.12 * consoleMix : 1;
  const note = (type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number) => tone(bus!, type, f0 * p, f1 * p, at, dur, peak, ui);
  switch (name) {
    case "click": note("sine", 1400, 900, t, 0.035, 0.12); break;
    case "tick": note("sine", 2600, 2400, t, 0.012, 0.04); break;
    case "open": note("sine", 660, 990, t, 0.09, 0.07); note("sine", 1320, 1320, t + 0.05, 0.06, 0.04); break;
    case "close": note("sine", 990, 600, t, 0.08, 0.06); break;
    case "confirm": note("triangle", 880, 880, t, 0.06, 0.1); note("triangle", 1320, 1320, t + 0.06, 0.12, 0.09); break;
    case "deny": note("square", 220, 180, t, 0.07, 0.05); note("square", 180, 150, t + 0.08, 0.09, 0.05); break;
    case "alert": for (let k = 0; k < 2; k++) note("triangle", 1046, 1046, t + k * 0.16, 0.1, 0.1); break;
    case "pop": tone(bus, "sine", 420, 980, t, 0.09, 0.25); tone(bus, "triangle", 1960, 1960, t + 0.05, 0.08, 0.06); break;
    // A SHIP'S HORN: two low notes together, long. @see Traffic.firsts
    case "horn": tone(bus, "sawtooth", 146, 146, t, 0.9, 0.16); tone(bus, "sawtooth", 110, 110, t, 0.9, 0.14); break;
    case "coin": tone(bus, "square", 988, 988, t, 0.07, 0.06); tone(bus, "square", 1319, 1319, t + 0.07, 0.16, 0.06); break;
    case "build": tone(bus, "sine", 120, 55, t, 0.22, 0.5); burst(bus, t, 0.12, 900, 0.25); break;
    case "crumble": burst(bus, t, 0.45, 600, 0.4); burst(bus, t + 0.08, 0.3, 1800, 0.15); break;
    // THE AI'S TRANSMISSION: three soft rising chirps, each a little higher. @see quest-ui
    case "transmission": for (let k = 0; k < 3; k++) note("sine", 520 * 1.26 ** k, 780 * 1.26 ** k, t + k * 0.09, 0.14, 0.09); break;
    // A DECISION: two notes up a fifth, the second held.
    case "decision": note("triangle", 660, 660, t, 0.08, 0.14); note("triangle", 990, 990, t + 0.08, 0.24, 0.12); break;
    // THE ASCENSION BEGINS: the alert, then a long swell under it — a detuned
    // pair climbing, its filter opening, a sub sine beneath — to the surge. @see FLASH_AT
    case "ascend":
      for (let k = 0; k < 3; k++) note("triangle", 1046, 1046, t + k * 0.16, 0.1, 0.1);
      swell(bus, "sawtooth", 55, 220, t + 0.3, 15, 0.09, 200, 4200);
      swell(bus, "sawtooth", 55.6, 222, t + 0.3, 15, 0.09, 200, 4200);
      swell(bus, "sine", 41, 82, t + 0.3, 15, 0.22, 400, 400);
      break;
    // A SIGNAL CUT: the picture tearing, heard — stuttering square chirps over chopped noise. @see CUTS
    case "glitch":
      for (let k = 0; k < 7; k++) {
        const at = t + k * 0.032 + Math.random() * 0.01;
        tone(bus, "square", 180 + Math.random() * 2400, 90 + Math.random() * 600, at, 0.025, 0.05);
        if (k % 2 === 0) burst(bus, at, 0.03, 1200 + Math.random() * 5000, 0.18);
      }
      tone(bus, "sawtooth", 60, 40, t, 0.25, 0.12);
      break;
    // THE SURGE at its height: a low boom, a wash of noise, a shimmer going up.
    case "surge":
      tone(bus, "sine", 90, 28, t, 1.6, 0.6);
      burst(bus, t, 1.4, 2400, 0.35);
      burst(bus, t + 0.05, 2.2, 700, 0.3);
      for (let k = 0; k < 5; k++) tone(bus, "sine", 880 * 1.5 ** (k / 2), 1760 * 1.5 ** (k / 2), t + 0.1 + k * 0.07, 1.2, 0.035);
      break;
  }
}

/**
 * THE HOME SCREEN'S WALL, heard — and all of it low: nothing here is a bleep. A knock for each press of the logo, a
 * sub's thud with more growl in it the nearer the last; the tearing — a bass climbing and its filter opening, gated
 * growls under it as it worsens, a low horn's fall as each reading is thrown up; the cut, a drop into nothing, and a
 * drone under what is behind it, which mutters each line in a voice under any voice; a long horn when it notices; and
 * the snap, a thump. `depth`, 0–1, is how far gone the wall is: quieter and duller at none. @see WallBreach
 */
export type BreachSound = "knock" | "tear" | "stutter" | "alarm" | "cut" | "drone" | "voice" | "notice" | "snap" | "approach" | "after"
  | "relay" | "crt" | "shear" | "roll" | "rush" | "write" | "drip" | "lid" | "take" | "merge" | "close" | "sign";

/** Play one of the wall's sounds. `n` is the seconds a `tear` or a `drone` lasts, and the letters a `voice` says. */
/** How much louder than the game's effects the wall's sounds are sent. */
const BREACH_LIFT = 1.35;
let lifted: { of: Bus; to: GainNode } | null = null;
/** The times the wall comes down, as the sounds count them; and how far above the last the first is heard. */
const BREACH_STAGES = 10, BREACH_OCTAVES = 1.25;
/**
 * HOW HIGH A TIME IS HEARD, as a multiple of where the last is: the first an octave and a quarter up — clearer, nearly
 * harmless — and each after it lower, until the last is where it was always going: under everything, and muffled.
 */
export const breachPitch = (stage: number) => 2 ** (BREACH_OCTAVES * (1 - (Math.max(1, Math.min(BREACH_STAGES, stage)) - 1) / (BREACH_STAGES - 1)));
export function breachSfx(name: BreachSound, depth = 1, n = 1, stage = BREACH_STAGES): void {
  if (!bus || level.muted || level.volume <= 0) return;
  // (Through a lift of their own: a little louder than the game's effects, which they are not among.)
  if (!lifted || lifted.of !== bus) { const g = bus.ctx.createGain(); g.gain.value = BREACH_LIFT; g.connect(bus.sfx); lifted = { of: bus, to: g }; }
  const b: Bus = { ...bus, sfx: lifted.to }, t = b.ctx.currentTime, d = Math.max(0, Math.min(1, depth)), any = Math.random;
  // WHERE IT SITS: `up` times above where it ends — and brighter, and a little quieter, for being there. Every
  // tone, growl, thud and swell below is said through these. @see breachPitch
  const up = breachPitch(stage), cut = (c: number) => Math.min(9000, c * up), soft = 1 - 0.4 * Math.log2(up) / BREACH_OCTAVES;
  const tn = (type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number) => tone(b, type, f0 * up, f1 * up, at, dur, peak * soft);
  const gr = (f0: number, f1: number, at: number, dur: number, peak: number, c: number) => growl(b, f0 * up, f1 * up, at, dur, peak * soft, cut(c));
  const th = (at: number, dur: number, c: number, peak: number) => thud(b, at, dur, cut(c), peak * soft);
  const sw = (type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number, c0: number, c1: number) => swell(b, type, f0 * up, f1 * up, at, dur, peak * soft, cut(c0), cut(c1));
  const hd = (type: OscillatorType, f: number, at: number, dur: number, peak: number, c: number) => hold(b, type, f * up, at, dur, peak * soft, cut(c));
  // THE GRIT ABOVE: each low thing said again two and three times up, dirty — where a small speaker can say it at
  // all. The bottom is still the sound; this is how it is heard without one.
  const mid = (f0: number, f1: number, dur: number, peak: number, at = t) => {
    gr(f0 * 2, f1 * 2, at, dur, peak, 520);
    gr(f0 * 3.01, f1 * 3.01, at, dur, peak * 0.6, 820);
  };
  switch (name) {
    case "knock":
      tn("sine", 72 - 14 * d, 28, t, 0.55, 0.55 + 0.3 * d);
      th(t, 0.16, 140 + 160 * d, 0.3 + 0.3 * d);
      if (d > 0.3) gr(44, 36, t, 0.5 + 0.5 * d, 0.05 + 0.14 * d, 160 + 380 * d);
      mid(72 - 14 * d, 40, 0.3, 0.12 + 0.1 * d);
      break;
    case "tear":
      tn("sine", 58, 24, t, 0.9, 0.45 + 0.3 * d);
      th(t, 0.3, 180, 0.3 + 0.2 * d);
      sw("sawtooth", 32.7, 36.7 + 18 * d, t, n, 0.08 + 0.12 * d, 70, 260 + 900 * d);
      sw("sawtooth", 33.1, 37.2 + 18 * d, t, n, 0.08 + 0.12 * d, 70, 260 + 900 * d);
      sw("sine", 27.5, 27.5 + 14 * d, t, n, 0.2 + 0.25 * d, 200, 200);
      sw("sawtooth", 98, 110 + 54 * d, t, n, 0.05 + 0.07 * d, 220, 500 + 700 * d);
      mid(58, 30, 0.6, 0.14);
      break;
    case "stutter":
      for (let k = 0; k < 1 + Math.round(3 * d); k++) {
        const at = t + k * 0.07;
        gr(49 - 6 * any(), 41, at, 0.05, 0.08 + 0.16 * d, 220 + 500 * d);
        if (k % 2 === 0) th(at, 0.05, 260 + 500 * d, 0.1 + 0.16 * d);
        mid(49, 41, 0.05, 0.08 + 0.1 * d, at);
      }
      break;
    case "alarm":
      gr(82.4 - 20 * d, 41.2, t, 0.55, 0.07 + 0.1 * d, 240 + 420 * d);
      gr(83.3 - 20 * d, 41.6, t, 0.55, 0.07 + 0.1 * d, 240 + 420 * d);
      mid(82.4 - 20 * d, 41.2, 0.55, 0.08 + 0.08 * d);
      break;
    case "cut":
      tn("sine", 62, 18, t, 2.2, 0.5 + 0.35 * d);
      th(t, 0.7, 150, 0.3 + 0.25 * d);
      mid(62, 25, 1.2, 0.16);
      break;
    case "drone": {
      // WHAT IS HEARD WHILE IT IS LOOKED AT: not an effect but a room, and a worse room each time. A stage lays a
      // thing more on all the stages before it, and all of it sits lower:
      //   1  two thin tones, not quite one              6  a groan a long way down, wandering off its note
      //   2  a third a semitone off them                7  something fluttering, like wings on glass
      //   3  air, breathing                             8  a second groan under the first, and the breath close
      //   4  the devil's interval under it, throbbing   9  all of it sinking, slowly, the whole time
      //   5  a pulse — slow, then not so slow          10  and the bottom it was sinking to
      const S = stage, w = Math.min(1, 0.55 + 0.05 * S);
      hd("sine", 36.7, t, n, (0.16 + 0.1 * d) * w, 200);
      hd("sine", 37.2, t, n, (0.16 + 0.1 * d) * w, 200);
      if (S >= 2) { const h = hd("sine", 36.7 * 1.0595, t, n, 0.1 * w, 220); waver(b, h.g.gain, 0.31, 0.07 * w, t, n); }
      if (S >= 3) breath(b, t, n, 240 + 25 * S, 0.04 + 0.012 * S, S >= 8 ? 0.42 : 0.19);
      if (S >= 4) { const h = hd("sawtooth", 36.7 * 1.4142, t, n, 0.05 + 0.008 * S, 190); waver(b, h.g.gain, 0.7, 0.04, t, n); }
      if (S >= 5) { const h = hold(b, "sine", 46, t, n, 0.22, 120); waver(b, h.g.gain, 0.75 + 0.09 * S, 0.21, t, n); }
      if (S >= 6) { const h = hold(b, "sawtooth", 98, t, n, 0.05 + 0.005 * S, 300); waver(b, h.o.frequency, 0.11, 5, t, n); waver(b, h.g.gain, 0.17, 0.035, t, n); }
      if (S >= 7) { const h = hd("sawtooth", 73.4, t, n, 0.05, 260); waver(b, h.g.gain, 6.5 + 0.6 * S, 0.05, t, n, "square"); }
      if (S >= 8) { const h = hold(b, "sawtooth", 61.7, t, n, 0.07, 240); waver(b, h.o.frequency, 0.23, 4, t, n); waver(b, h.g.gain, 0.09, 0.05, t, n); }
      if (S >= 9) swell(b, "sawtooth", 110, 55, t, n, 0.07, 420, 180);
      if (S >= 10) {
        hold(b, "sawtooth", 36.7, t, n, 0.14, 410);
        hold(b, "sawtooth", 55, t, n, 0.08, 410);
        hold(b, "sawtooth", 73.6, t, n, 0.05, 240);
        hold(b, "sawtooth", 110, t, n, 0.08, 380);
        hold(b, "sawtooth", 146.8, t, n, 0.06, 440);
        hold(b, "sawtooth", 38.9, t + n * 0.2, n * 0.8, 0.14, 420);
      }
      break;
    }
    case "voice": {
      const base = 38 + 22 * (1 - d);
      for (let k = 0, at = t; k < Math.max(2, Math.min(9, Math.ceil(n / 3))); k++) {
        const f = base * (0.85 + 0.4 * any()), dur = 0.11 + 0.1 * any();
        gr(f, f * 0.78, at, dur, 0.14 + 0.2 * d, 260 + 380 * d);
        tn("sine", f * 0.5, f * 0.45, at, dur, 0.1 + 0.15 * d);
        gr(f * 2, f * 1.56, at, dur, 0.1 + 0.12 * d, 700);
        at += dur + 0.03 + 0.06 * any();
      }
      break;
    }
    case "notice":
      gr(55, 27.5, t, 2.6, 0.4, 700);
      gr(55.9, 27.9, t, 2.6, 0.4, 700);
      gr(82.4, 41.2, t, 2.2, 0.16, 500);
      tn("sine", 41, 18, t, 2.8, 0.7);
      th(t, 0.9, 220, 0.5);
      mid(55, 27.5, 2.4, 0.2);
      break;
    // IT COMES THROUGH: no blow, nothing sudden — the floor of the sound rising for `n` seconds, and a pulse in it.
    case "approach": {
      swell(b, "sine", 27.5, 41, t, n, 0.3, 200, 200);
      swell(b, "sawtooth", 55, 82, t, n, 0.07, 150, 520);
      const h = hold(b, "sine", 46, t, n, 0.2, 120);
      waver(b, h.g.gain, 2.3, 0.19, t, n);
      break;
    }
    // AND AFTER, while it only looks: almost nothing. One tone too low to be sure of, and something breathing.
    case "after":
      hold(b, "sine", 27.5, t, n, 0.13, 200);
      hold(b, "sine", 27.9, t, n, 0.13, 200);
      breath(b, t, n, 320, 0.022, 0.24);
      break;
    // THE WAYS THE WALL GOES, each heard as what it is. None of them high: a clack, a thunk, a twang, a buzz.
    // A sector's relay, dropping out.
    case "relay":
      th(t, 0.04, 700, 0.3 + 0.1 * d);
      tn("sine", 110, 48, t, 0.18, 0.38);
      mid(110, 60, 0.1, 0.1);
      break;
    // The tube, switched off: down, and a thump as the picture goes.
    case "crt":
      tn("sine", 160, 22, t, 0.9, 0.6);
      th(t, 0.12, 500, 0.35);
      gr(120, 30, t, 0.7, 0.12, 400);
      break;
    // An anchor shearing: the twang of what held it, and the weight coming onto the rest.
    case "shear":
      gr(196, 62, t, 0.35, 0.22, 900);
      th(t, 0.09, 1200, 0.32);
      tn("sine", 70, 26, t + 0.05, 0.8, 0.5);
      mid(70, 36, 0.4, 0.12, t + 0.05);
      break;
    // The picture coming round again: the buzz of the bar.
    case "roll":
      gr(55, 55, t, 0.22, 0.16, 300);
      gr(110, 104, t, 0.22, 0.08, 500);
      break;
    // Everything going to where it is: air, for as long as it takes.
    case "rush":
      sw("sawtooth", 40, 70, t, n, 0.1, 80, 700);
      breath(b, t, n, 260, 0.05, 0.5);
      break;
    // A line of it, written.
    case "write":
      th(t, 0.025, 500, 0.1 + 0.06 * d);
      tn("sine", 140, 120, t, 0.03, 0.07);
      break;
    // A drop of it, landing.
    case "drip":
      tn("sine", 120 - 40 * any(), 38, t, 0.25, 0.24 + 0.1 * d);
      th(t, 0.05, 220, 0.1);
      break;
    // The lid, opening all the way: nearly nothing, and very low.
    case "lid":
      tn("sine", 36, 24, t, n, 0.5);
      gr(41, 30, t, n, 0.1, 160);
      break;
    // ITS OWN: three notes going down, the same three every time, before it says anything — so that by the end they
    // are known, and are all there is. Faint the first times it is used, and plain by the last.
    case "sign":
      for (const [k, f] of [98, 82.4, 61.7].entries()) {
        const at = t + k * 0.24, dur = k === 2 ? 0.9 : 0.2;
        tn("sine", f, f * 0.985, at, dur, 0.16 + 0.3 * d);
        gr(f * 2, f * 1.97, at, dur, 0.05 + 0.12 * d, 600);
        gr(f * 3.01, f * 2.96, at, dur * 0.7, 0.03 + 0.06 * d, 900);
      }
      break;
    // A letter of the AI's, taken: not a key but a scrape — short, dirty, lower than the key it replaces.
    case "take":
      gr(92, 70, t, 0.05, 0.16 + 0.08 * d, 600);
      th(t, 0.03, 320, 0.12);
      break;
    // It is merged: the two notes a thing done makes, an octave and more under where anybody would have put them.
    case "merge":
      tn("triangle", 98, 98, t, 0.22, 0.3);
      tn("triangle", 147, 147, t + 0.2, 0.7, 0.34);
      gr(49, 49, t + 0.2, 0.9, 0.14, 300);
      th(t + 0.2, 0.12, 400, 0.25);
      mid(98, 98, 0.5, 0.1, t + 0.2);
      break;
    // It closes over the top: the air going out of the room for `n` seconds, and the weight of it landing.
    case "close":
      sw("sine", 70, 30, t, n, 0.3, 500, 90);
      breath(b, t, n, 300, 0.06, 0.4);
      tn("sine", 48, 20, t + n, 1.4, 0.6);
      th(t + n, 0.5, 140, 0.4);
      mid(48, 22, 0.8, 0.14, t + n);
      break;
    case "snap":
      tn("sine", 86, 24, t, 0.6, 0.6 + 0.2 * d);
      th(t, 0.1, 900, 0.3);
      mid(86, 30, 0.3, 0.15);
      break;
  }
}

/** The bend a growl is put through: soft clipping, for the grit in it. Made once. */
let grit: Float32Array<ArrayBuffer> | null = null;

/** A growl: a saw falling `f0`→`f1`, driven into clipping, then low-passed at `cutoff` — a bass with teeth. */
function growl(b: Bus, f0: number, f1: number, at: number, dur: number, peak: number, cutoff: number) {
  if (!grit) { grit = new Float32Array(1024); for (let i = 0; i < grit.length; i++) grit[i] = Math.tanh(((i / (grit.length - 1)) * 2 - 1) * 4); }
  const o = b.ctx.createOscillator(), w = b.ctx.createWaveShaper(), lp = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
  w.curve = grit;
  lp.type = "lowpass";
  lp.frequency.value = cutoff;
  lp.Q.value = 4;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.02, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(w).connect(lp).connect(g).connect(b.sfx);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** A thud: noise with nothing left of it above `cutoff`. */
function thud(b: Bus, at: number, dur: number, cutoff: number, peak: number) { burst(b, at, dur, cutoff, peak); }

/** A tone held level for `dur` seconds through a low-pass, faded in and out; cut short with the swells. @see hushSwells */
function hold(b: Bus, type: OscillatorType, f: number, at: number, dur: number, peak: number, cutoff: number): { o: OscillatorNode; g: GainNode } {
  const o = b.ctx.createOscillator(), lp = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
  o.type = type;
  o.frequency.value = f;
  lp.type = "lowpass";
  lp.frequency.value = cutoff;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.5, dur / 3));
  g.gain.setValueAtTime(peak, at + dur - 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(lp).connect(g).connect(b.sfx);
  o.start(at);
  o.stop(at + dur + 0.05);
  const held = { o, g };
  swells.push(held);
  o.onended = () => { swells = swells.filter((x) => x !== held); };
  return held;
}

/**
 * Something slow laid on a held thing — its loudness, or its pitch — so it pulses, flutters or drifts: `rate` times a
 * second, `depth` either way. Cut short with what it is laid on. @see hold, hushSwells
 */
function waver(b: Bus, on: AudioParam, rate: number, depth: number, at: number, dur: number, type: OscillatorType = "sine") {
  const o = b.ctx.createOscillator(), g = b.ctx.createGain();
  o.type = type;
  o.frequency.value = rate;
  g.gain.value = depth;
  o.connect(g).connect(on);
  o.start(at);
  o.stop(at + dur + 0.05);
  const held = { o, g };
  swells.push(held);
  o.onended = () => { swells = swells.filter((x) => x !== held); };
}

/**
 * Air, held: the noise through a narrow band, breathing in and out `rate` times a second. Cut short with the rest.
 * @see hushSwells
 */
function breath(b: Bus, at: number, dur: number, band: number, peak: number, rate: number) {
  const src = b.ctx.createBufferSource(), f = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
  src.buffer = b.noise;
  src.loop = true;
  f.type = "bandpass";
  f.frequency.value = band;
  f.Q.value = 3;
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + Math.min(1, dur / 3));
  g.gain.setValueAtTime(peak, at + dur - 0.2);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  src.connect(f).connect(g).connect(b.sfx);
  src.start(at);
  src.stop(at + dur + 0.05);
  const held = { o: src as unknown as OscillatorNode, g };
  swells.push(held);
  src.onended = () => { swells = swells.filter((x) => x !== held); };
  waver(b, g.gain, rate, peak * 0.85, at, dur);
}

/** The town's ambience: `town` 0–1 how big it is, `night` 0–1 how dark. Call a few times a second. */
export function ambience(town: number, night: number): void {
  mood = { town: Math.max(0, Math.min(1, town)), night: Math.max(0, Math.min(1, night)) };
  heardAt = performance.now();
  if (!bus) return;
  const t = bus.ctx.currentTime;
  bus.amb.gain.setTargetAtTime(AMBIENT * (0.25 + 0.75 * mood.town), t, 1);
  if (bus.hum) bus.hum.gain.setTargetAtTime(0.5 * mood.town * (1 - 0.5 * mood.night), t, 1);
  // Now and then a bird by day, a run of crickets by night; more of both in a bigger town.
  if (t > bus.birds && mood.night < 0.5 && Math.random() < 0.15 + 0.2 * mood.town) {
    chirp(bus, t);
    bus.birds = t + 1.5 + Math.random() * 4;
  }
  if (t > bus.crickets && mood.night >= 0.5) {
    crickets(bus, t);
    bus.crickets = t + 0.8 + Math.random() * 1.5;
  }
}

/** A tone swept from `f0` to `f1`, `dur` seconds, with a quick attack and a decay. */
function tone(b: Bus, type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number, out: AudioNode = b.sfx) {
  const o = b.ctx.createOscillator(), g = b.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + Math.min(0.01, dur / 4));
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(out);
  o.start(at);
  o.stop(at + dur + 0.02);
}

/** The swells still sounding, to be cut short. @see hushSwells */
let swells: { o: OscillatorNode; g: GainNode }[] = [];

/** Cut the swells short, quickly faded: the Ascension's sequence skipped. */
export function hushSwells(): void {
  if (!bus) return;
  const t = bus.ctx.currentTime;
  for (const { o, g } of swells) {
    g.gain.cancelScheduledValues(t);
    g.gain.setTargetAtTime(0.0001, t, 0.05);
    o.stop(t + 0.3);
  }
  swells = [];
}

/** A swell: a tone climbing `f0`→`f1` and its low-pass opening `c0`→`c1` over `dur`, loudest at its end, then cut. */
function swell(b: Bus, type: OscillatorType, f0: number, f1: number, at: number, dur: number, peak: number, c0: number, c1: number) {
  const o = b.ctx.createOscillator(), f = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, at);
  o.frequency.exponentialRampToValueAtTime(f1, at + dur);
  f.type = "lowpass";
  f.frequency.setValueAtTime(c0, at);
  f.frequency.exponentialRampToValueAtTime(c1, at + dur);
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(peak, at + dur);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur + 0.15);
  o.connect(f).connect(g).connect(b.sfx);
  o.start(at);
  o.stop(at + dur + 0.2);
  const held = { o, g };
  swells.push(held);
  o.onended = () => { swells = swells.filter((x) => x !== held); };
}

/** A burst of noise through a low-pass at `cutoff`, `dur` seconds. */
function burst(b: Bus, at: number, dur: number, cutoff: number, peak: number) {
  const s = b.ctx.createBufferSource(), f = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
  s.buffer = b.noise;
  f.type = "lowpass";
  f.frequency.value = cutoff;
  g.gain.setValueAtTime(peak, at);
  g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  s.connect(f).connect(g).connect(b.sfx);
  s.start(at, Math.random() * 0.5);
  s.stop(at + dur + 0.02);
}

/** The town's hum: noise, looped, low-passed hard, under everything. */
function startHum(b: Bus) {
  const s = b.ctx.createBufferSource(), f = b.ctx.createBiquadFilter(), g = b.ctx.createGain();
  s.buffer = b.noise;
  s.loop = true;
  f.type = "lowpass";
  f.frequency.value = 220;
  g.gain.value = 0;
  s.connect(f).connect(g).connect(b.amb);
  s.start();
  b.hum = g;
}

/** A bird: two or three quick rising whistles. */
function chirp(b: Bus, at: number) {
  const base = 2400 + Math.random() * 1600;
  const n = 2 + Math.floor(Math.random() * 2);
  for (let k = 0; k < n; k++) tone(b, "sine", base, base * 1.35, at + k * 0.11, 0.07, 0.12, b.amb);
}

/** Crickets: a short train of high pulses. */
function crickets(b: Bus, at: number) {
  for (let k = 0; k < 6; k++) tone(b, "sine", 4600, 4500, at + k * 0.045, 0.025, 0.05, b.amb);
}
