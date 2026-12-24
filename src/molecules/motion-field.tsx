/**
 * WHETHER IT MOVES, as a setting: Full, or Calm. Where the system itself asks for less motion the game is calm
 * whatever is chosen here, and it says so: Calm, held by the system. @see isCalm
 */
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { Chip, Field, Segmented } from "../ui/console";
import { useReducedMotion } from "../ui/motion";

export function MotionField() {
  const motion = useGlobalSettingsStore((s) => s.motion);
  const setMotion = useGlobalSettingsStore((s) => s.setMotion);
  const system = useReducedMotion();
  return (
    <Field label="Motion" hint={system ? "Your system asks for less motion" : "Calm: nothing moves that need not"}>
      <span className="flex items-center gap-2">
        {system && <Chip tone="info">System</Chip>}
        <Segmented label="Motion" value={system ? "calm" : motion} disabled={system} onChange={setMotion}
          options={[{ value: "full", label: "Full" }, { value: "calm", label: "Calm" }]} />
      </span>
    </Field>
  );
}
