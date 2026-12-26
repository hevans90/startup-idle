import { sfx } from "../audio/sound";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { twMerge } from "tailwind-merge";
import { useConsoleMotion } from "../ui/motion";
import { Field, Slider, Toggle } from "../ui/console";

/**
 * The game's sound — on or off and how loud, then each part's share: the
 * game's effects, the interface, the town's ambience (dimmed while it is off);
 * the music, and whether it plays; and whether the interface ticks under the
 * pointer. @see audio/sound, audio/music
 */
export const SoundControls = () => {
  const g = useGlobalSettingsStore();
  const set = g.setSound;
  const { calm } = useConsoleMotion();
  const bus = (key: "effects" | "interface" | "ambience", label: string, hear?: () => void) => (
    <Field label={label} className={twMerge("pl-3", g.muted && "opacity-50")}>
      <Slider label={`${label} volume`} value={g[key]} disabled={g.muted} onChange={(v) => set({ [key]: v })} onCommit={hear} />
    </Field>
  );
  return (
    <>
      <Field label="Sound">
        <span className="flex items-center gap-3">
          <Slider label="Volume" value={g.volume} disabled={g.muted} onChange={(v) => set({ volume: v })} />
          <Toggle label="Sound" on={!g.muted} onChange={(on) => set({ muted: !on })} />
        </span>
      </Field>
      {bus("effects", "Effects", () => sfx("build"))}
      {bus("interface", "Interface", () => sfx("confirm"))}
      {bus("ambience", "Ambience")}
      <Field label="Music" className={twMerge("pl-3", g.muted && "opacity-50")}>
        <span className="flex items-center gap-3">
          <Slider label="Music volume" value={g.music} disabled={g.muted || !g.musicOn} onChange={(v) => set({ music: v })} />
          <Toggle label="Music" on={g.musicOn} disabled={g.muted} onChange={(on) => set({ musicOn: on })} />
        </span>
      </Field>
      {/* A part of the sound, indented and dimmed with the parts above. */}
      <Field label="Tick on hover" hint={calm ? "Silent while Motion is calm" : undefined} className={twMerge("pl-3", (g.muted || calm) && "opacity-50")}>
        <Toggle label="Tick when the pointer reaches something clickable" on={g.ticks && !calm} disabled={g.muted || calm} onChange={(on) => set({ ticks: on })} />
      </Field>
    </>
  );
};
