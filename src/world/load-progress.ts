/**
 * World v2 — WHAT A MAP'S FIRST LOAD IS WAITING FOR, kept in one place for the screen that says so.
 *
 * Told by whoever does each thing: the GPU's device opened, the scenery's pictures asked for and come, the first
 * frame of the map handed over, the water's solver built. The screen over the canvas reads it and lifts when all of
 * it is done and the GPU has caught up. @see map-loading.tsx
 *
 * THE SCENERY, NOT WHAT MOVES: the houses, trees, street furniture, landmarks, cranes and boats are counted — the
 * people's and the vehicles' sheets are four times all of those together, and a street its traffic drives into a
 * moment late is not a map popping in.
 */
import { onPipelinesPending, pipelinesPending, pipelinesWarming } from "./render/pipelines-soon";

export type LoadProgress = {
  /** The GPU's device is open (or there is none to wait for). */
  device: boolean;
  /** The map's first frame has been handed to the GPU. */
  frame: boolean;
  /** The water's solver is built (or the water is not the GPU's). */
  water: boolean;
  /** Scenery pictures asked for, and how many of them have come. */
  asked: number;
  come: number;
  /** Pipelines being built in the background that have not come. @see render/pipelines-soon */
  pipes: number;
};

let now: LoadProgress = { device: false, frame: false, water: false, asked: 0, come: 0, pipes: 0 };
const told = new Set<() => void>();
const set = (p: Partial<LoadProgress>) => {
  now = { ...now, ...p };
  for (const fn of [...told]) fn();
};

export const loadProgress = (): LoadProgress => now;
export const onLoadProgress = (fn: () => void): (() => void) => { told.add(fn); return () => told.delete(fn); };

/** A map's canvas is being put up: its frame and its water are to come again. (What is fetched stays fetched.) */
export const loadBegan = () => { lifted = false; pipelinesWarming(true); set({ frame: false, water: false }); };
/** The screen over the map is lifting, or gone: what is asked for from here is built as it is asked for. */
export const loadShown = () => pipelinesWarming(false);

/**
 * WHETHER THE SCREEN OVER THE MAP HAS LIFTED: gone, the map seen whole under it — not while it is up or fading, nor
 * once its canvas has been taken down. What the tutorial waits for before it says anything. @see MapLoading, mapReading
 */
let lifted = false;
export const loadLifted = (): boolean => lifted;
/** Told by the screen itself: gone, or taken down with its canvas. */
export const loadLift = (gone: boolean) => { lifted = gone; };
onPipelinesPending(() => { if (now.pipes !== pipelinesPending()) set({ pipes: pipelinesPending() }); });
export const loadDeviceOpen = () => { if (!now.device) set({ device: true }); };
export const loadFrameDrawn = () => { if (!now.frame) set({ frame: true }); };
export const loadWaterReady = () => { if (!now.water) set({ water: true }); };

/** One of the scenery's pictures being fetched: counted when asked for, and when it has come or failed. */
export function sceneryLoad<T>(p: Promise<T>): Promise<T> {
  set({ asked: now.asked + 1 });
  const done = () => set({ come: now.come + 1 });
  p.then(done, done);
  return p;
}

/** The last of it: pipelines still being built, and the GPU finishing what it was handed. */
export const LAST_STAGE = "Turning on the lights";
/** And while the map itself is made. */
export const MAP_STAGE = "Laying out the land";

/** What the load is at, in a few words and the game's, not the engine's: the first of these not yet done. Null when nothing is left but the GPU. */
export function loadStage(p: LoadProgress): string | null {
  // (The GPU's device opening.)
  if (!p.device) return "Opening the site";
  if (!p.frame) return MAP_STAGE;
  if (p.come < p.asked) return `Raising the town · ${p.come} of ${p.asked}`;
  if (!p.water) return "Letting the water in";
  if (p.pipes > 0) return LAST_STAGE;
  return null;
}
