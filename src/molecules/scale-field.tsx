/**
 * HOW LARGE THE INTERFACE IS, as a setting: taken up as the slider moves, all but the settings it is in, which keep
 * their size and place till they are shut. Its end is the most this window has room for. @see ui/scale, Popover still
 */
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { Button, Field, Slider } from "../ui/console";
import { SCALE, useFitScale, useUiScale } from "../ui/scale";

export function ScaleField() {
  const set = useGlobalSettingsStore((s) => s.setUiScale);
  const scale = useUiScale(), most = useFitScale();
  return (
    <Field label="UI scale" hint={most < SCALE.most ? `Up to ${Math.round(most * 100)}% in this window` : undefined}>
      <span className="flex items-center gap-2">
        {scale !== 1 && <Button size="sm" variant="quiet" className="-mr-1 px-1.5" onClick={() => set(1)}>Reset</Button>}
        <Slider label="UI scale" min={SCALE.least} max={most} step={SCALE.step} value={scale} onChange={set} />
        <output className="w-10 text-right text-xs tabular-nums text-fg-muted">{Math.round(scale * 100)}%</output>
      </span>
    </Field>
  );
}
