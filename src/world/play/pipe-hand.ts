/** World v2 — THE PIPE IN HAND, for its cards and the line by the pointer. @see strokeVerdict */
import { mainWet, useWorldStore } from "../../state/world.store";
import { strokeVerdict, type Verdict } from "../pipes/verdict";

/** The cards at the foot of the map for a pipe in hand: one width, so they do not shift as they change. */
export const PIPE_CARD = "w-96 max-w-full border border-line-quiet bg-surface-1/95 px-2.5 py-1.5 text-xs text-fg";

/** The verdict on the pipe in hand, or null with none. @see strokeVerdict */
export function verdictNow(): Verdict | null {
  const st = useWorldStore.getState(), s0 = st.stroke;
  return s0 && st.playing && (s0.tool === "pipe" || s0.tool === "sewer") ? strokeVerdict(st.grid, st.getWaterField(), s0, mainWet(st.grid)) : null;
}
