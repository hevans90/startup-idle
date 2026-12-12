/**
 * EACH TIME THE WALL COMES DOWN, IN ONE PLACE: which way it goes and what that is called, what is behind it, what the
 * AI says and how much of that is taken from it, what is said back, how the last press is made, how long each part
 * runs, and what it is beaten out in. Nothing here is decided here — every part is read from where it is written —
 * but a time is one row of this, and what plays it reads the row.
 * @see TEAR_KINDS, SAYS, AI_WARNINGS, SCENES, WallBreach
 */
import type { BreachSound } from "../audio/sound";
import { SAYS, STAGES, TEAR_NAMES, faceSeconds, tearFor, tearKind, type TearKind } from "./breach-art";
import { aiRunsOn, aiShare, aiWarning, lastPress, type LastPress } from "./home-haunt";

/** What a way of going is beaten out in: a sound, and either so many of it across the whole of it or so many a second. */
export type TearBeat = { cue: BreachSound; steps: number } | { cue: BreachSound; rate: number } | null;
export const TEAR_BEATS: Record<TearKind, TearBeat> = {
  prompt: { cue: "write", rate: 5 },
  terminal: { cue: "write", rate: 5 },
  // (A check gone green, a commit written over, an agent started: counted, each of them.)
  pipeline: { cue: "relay", steps: 9 },
  context: { cue: "stutter", rate: 2 },
  bill: { cue: "write", rate: 5 },
  forcepush: { cue: "shear", steps: 14 },
  agents: { cue: "relay", steps: 5 },
  pullrequest: { cue: "write", rate: 5 },
  bleed: { cue: "drip", rate: 3 },
  // (The last goes quietly.)
  open: null,
};

/** What is behind it, each time, by name: in the order the scenes are drawn in. @see SCENES */
export const SCENE_NAMES = ["ask", "racks", "corpus", "ledger", "river", "camera", "sessions", "merge", "net", "last"] as const;

export type BreachEntry = {
  stage: number;
  /** Which way it goes, and what that is called. */
  kind: TearKind; name: string;
  /** What is behind it. */
  scene: (typeof SCENE_NAMES)[number];
  /** How the last press is made. */
  press: LastPress;
  /** What the AI says: at each press, as it goes, and after. A line with a bar in it is taken from it. */
  ai: { knocks: readonly string[]; tear: readonly string[]; after: string | null; runsOn: string; share: number; taken: number };
  /** What is said back. */
  says: readonly string[];
  /** The seconds of it: going, and gone. */
  seconds: { tear: number; face: number; all: number };
  beat: TearBeat;
};

export const BREACH_MANIFEST: readonly BreachEntry[] = Array.from({ length: STAGES }, (_, i) => {
  const stage = i + 1, kind = tearKind(stage), warn = aiWarning(stage), tear = tearFor(stage, warn.tear), face = faceSeconds(stage);
  return {
    stage, kind, name: TEAR_NAMES[kind], scene: SCENE_NAMES[i], press: lastPress(stage),
    ai: { knocks: warn.knocks, tear: warn.tear, after: warn.after, runsOn: aiRunsOn(stage), share: aiShare(stage), taken: [...warn.knocks, ...warn.tear].filter((l) => l.includes("|")).length },
    says: SAYS[i],
    seconds: { tear, face, all: tear + face },
    beat: TEAR_BEATS[kind],
  };
});

/** A time's row. */
export const breachEntry = (stage: number): BreachEntry => BREACH_MANIFEST[Math.max(1, Math.min(STAGES, Math.round(stage))) - 1];
