/**
 * WHETHER AI MODE IS DRIVING: on, and on a run that has it — the Model's, or
 * any founder's once there has been an Ascension. While it is, the player's
 * hands are off: every control that changes the company is gone or still, and
 * the pilot acts through the same actions — all of them: there are no desks
 * to hand back, and the sidebar is its single view. @see AiAtWork
 * @see Manual, pilot, plans/ai-mode-rebuild.md
 */
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { useSessionStore } from "../state/session.store";

/** Whether this run may switch AI mode on at all. */
export const aiModeOpen = (): boolean =>
  useFounderStore.getState().selectedFounderId === "model" || useGenerationStore.getState().generation > 1;

/** Asked outside React: by the scene's tick, and by a handler. */
export const aiDriving = (): boolean => useSessionStore.getState().aiMode && aiModeOpen();

export function useAiModeOpen(): boolean {
  const model = useFounderStore((s) => s.selectedFounderId) === "model";
  const later = useGenerationStore((s) => s.generation) > 1;
  return model || later;
}

/** Whether AI mode is driving. */
export function useAiDriving(): boolean {
  const on = useSessionStore((s) => s.aiMode);
  const open = useAiModeOpen();
  return on && open;
}
