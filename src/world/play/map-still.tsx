/**
 * THE MAP, PUT AWAY FOR THE ASCENSION: once its film has played and the camera
 * has come to rest, the town is not drawn again till the choice is made. One
 * frame of it is kept as a picture, shown where the map was, and the canvas —
 * the renderer, the scene, every tick of it — is taken down. Under the choice,
 * the talk, a fight for a seal, the map was costing a whole frame for nothing.
 *  - TAKEN DOWN: the meter full, a founder in, not told "not yet", the film
 *    done, and a moment more for the camera. @see choiceCamera
 *  - PUT BACK: told "not yet", or shut down — the meter under 100. Ascended or
 *    sold, the company's map goes with the company, and the next has its own.
 * The town stands still meanwhile, an event under way with it: the scene's
 * ticks are the map's. The economy's readers stay in — they are the host's, not the canvas's.
 * @see CompanyMap, AscensionCard, useFoundWorld
 */
import { useApplication } from "@pixi/react";
import { UPDATE_PRIORITY } from "pixi.js";
import { useEffect } from "react";
import { create } from "zustand";

import { mapPutAway, mapPutBack } from "../../game/pause-clocks";
import { useAiSingularityStore } from "../../state/ai-singularity.store";
import { useAscensionUiStore } from "../../state/ascension-ui.store";
import { useFounderStore } from "../../state/founder.store";
import { sequenceDone } from "../ai/ascension-sequence";

/** After the film, how long the camera is given to settle before the frame is kept, ms. @see choiceCamera */
const SETTLE_MS = 1900;
/** The picture's longest side, in pixels: a backdrop under bars and tears, not the map. */
const LONGEST = 1920;

type StillState = {
  /** Asked for: the next frame drawn is to be kept. */
  wanted: boolean;
  /** The map is down. */
  down: boolean;
  /** The frame kept, as an address; none, if it could not be read — then the map's own dark. */
  picture: string | null;
};
export const useMapStillStore = create<StillState>()(() => ({ wanted: false, down: false, picture: null }));

/** The map back up, and the picture let go. */
function putBack() {
  const { picture } = useMapStillStore.getState();
  if (picture) URL.revokeObjectURL(picture);
  useMapStillStore.setState({ wanted: false, down: false, picture: null });
  // (What was under way on it has the time left it had. @see mapPutAway)
  mapPutBack();
}

/**
 * Whether the map is down, for its host; and the asking, the settling and the putting back.
 * `play` is the game's map, on a tab that is showing. @see CompanyMap
 */
export function useMapDown(play: boolean): { down: boolean; picture: string | null } {
  const full = useAiSingularityStore((s) => s.value >= 100);
  const founder = useFounderStore((s) => s.selectedFounderId);
  const waiting = useAscensionUiStore((s) => s.waiting);
  const down = useMapStillStore((s) => s.down);
  const picture = useMapStillStore((s) => s.picture);
  const asking = play && full && founder != null && !waiting;
  useEffect(() => {
    if (!asking) { putBack(); return; }
    if (useMapStillStore.getState().down) return;
    // (The film's end is by the clock, not by a store: looked for till it has come.)
    let done: number | null = null;
    const id = window.setInterval(() => {
      const now = Date.now();
      if (!sequenceDone(now)) { done = null; return; }
      done ??= now;
      if (now - done >= SETTLE_MS) { window.clearInterval(id); useMapStillStore.setState({ wanted: true }); }
    }, 200);
    return () => window.clearInterval(id);
  }, [asking]);
  // (The host gone — the company sold or ascended: nothing kept for the next.)
  useEffect(() => putBack, []);
  return { down: asking && down, picture };
}

/**
 * IN THE CANVAS: when a frame is wanted, the one just drawn is kept, and the map is marked down — which unmounts this.
 * Read in the same turn as the draw, after it: a canvas's pixels are not promised to last beyond that. @see WorldCanvas
 */
export function StillTaker() {
  const { app } = useApplication();
  const wanted = useMapStillStore((s) => s.wanted);
  useEffect(() => {
    if (!wanted) return;
    const take = () => {
      app.ticker?.remove(take);
      let copy: HTMLCanvasElement | null = null;
      try {
        const from = app.canvas as HTMLCanvasElement, k = Math.min(1, LONGEST / Math.max(from.width, from.height, 1));
        copy = document.createElement("canvas");
        copy.width = Math.max(1, Math.round(from.width * k)); copy.height = Math.max(1, Math.round(from.height * k));
        copy.getContext("2d")?.drawImage(from, 0, 0, copy.width, copy.height);
      } catch { copy = null; }
      const end = (picture: string | null) => {
        // (No longer wanted — put back while the picture was being made: let it go.)
        if (!useMapStillStore.getState().wanted) { if (picture) URL.revokeObjectURL(picture); return; }
        mapPutAway();
        useMapStillStore.setState({ wanted: false, down: true, picture });
      };
      if (!copy) return end(null);
      copy.toBlob((blob) => end(blob ? URL.createObjectURL(blob) : null), "image/jpeg", 0.88);
    };
    // (After the frame is drawn: Pixi draws at LOW.)
    app.ticker.add(take, undefined, UPDATE_PRIORITY.UTILITY);
    // (Taken down with the canvas, the renderer's clock may be gone before this is.)
    return () => { app.ticker?.remove(take); };
  }, [app, wanted]);
  return null;
}
