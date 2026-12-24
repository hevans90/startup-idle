import { IconSettings } from "@tabler/icons-react";
import { useState, type ReactNode } from "react";
import { ClassNameValue, twMerge } from "tailwind-merge";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { goHome } from "../home/home-route";
import { report } from "../state/comms.store";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { useSessionStore } from "../state/session.store";
import { seasonsOn, useCalendarStore } from "../state/calendar.store";
import { useThemeStore } from "../state/theme.store";
import { useTutorialStore } from "../state/tutorial.store";
import { setHorrorOff, useHorrorOff } from "../home/breaches";
import { Button, FOCUS, Field, Label, POPOVER_BARE, POPOVER_BODY, Segmented, Toggle } from "../ui/console";
import { SoundControls } from "./sound-controls";
import { WaterDiagnostic } from "./water-diagnostic";

/** A group of settings: its name, then a row a setting. */
function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="flex flex-col gap-1 border-t border-line-quiet px-4 py-3 first:border-t-0">
      <Label className="mb-1">{title}</Label>
      {children}
    </section>
  );
}

/**
 * SETTINGS: how it looks (theme, motion, day and night, map events), how it
 * sounds, and the reset — a second press to be sure. @see SoundControls
 */
export const SettingsPopover = ({
  className,
}: {
  className?: ClassNameValue;
}) => {
  const theme = useThemeStore((s) => s.theme);
  const setTheme = useThemeStore((s) => s.setTheme);
  const motion = useGlobalSettingsStore((s) => s.motion);
  const setMotion = useGlobalSettingsStore((s) => s.setMotion);
  const dayNight = useGlobalSettingsStore((s) => s.dayNight);
  const setDayNight = useGlobalSettingsStore((s) => s.setDayNight);
  const seasons = useCalendarStore(seasonsOn);
  const setSeasons = useCalendarStore((s) => s.setRunning);
  const eventsOff = useSessionStore((s) => s.mapEventsOff);
  const setEventsOff = useSessionStore((s) => s.setMapEventsOff);
  const showFps = useGlobalSettingsStore((s) => s.showFps);
  const tutorialOff = useTutorialStore((s) => s.off);
  const horrorIsOff = useHorrorOff();
  const setTutorialOff = useTutorialStore((s) => s.setOff);
  const setShowFps = useGlobalSettingsStore((s) => s.setShowFps);
  // Open or shut, kept here: "Main menu" shuts it, as the game stays loaded behind home and it would be open on the way back.
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      openOnHover={true}
      persistOnHoverContent={true}
      placement="bottom-start"
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Settings"
          className={twMerge("flex cursor-pointer items-center justify-center text-fg-muted hover:bg-surface-2 hover:text-fg", FOCUS, className)}
        >
          <IconSettings className="h-5 w-5" stroke={1.6} />
        </button>
      </PopoverTrigger>

      <PopoverContent className={twMerge(POPOVER_BARE, "w-80 border border-line-strong border-t-2 border-t-console bg-surface-3 text-fg")}>
        <header className="flex shrink-0 items-center gap-2 border-b border-line-quiet px-4 py-2">
          <IconSettings className="h-3.5 w-3.5 text-console" stroke={1.6} />
          <h2 className="font-display text-[11px] uppercase tracking-widest">Settings</h2>
        </header>
        {/* The groups scroll under the header, on a window too short for them all. @see POPOVER_BODY */}
        <div data-settings-body className={POPOVER_BODY}>
        <Group title="Display">
          <Field label="Theme">
            <Segmented label="Theme" value={theme} onChange={setTheme}
              options={[{ value: "light", label: "Light" }, { value: "dark", label: "Dark" }]} />
          </Field>
          <Field label="Motion" hint="Calm: nothing moves that need not">
            <Segmented label="Motion" value={motion} onChange={setMotion}
              options={[{ value: "full", label: "Full" }, { value: "calm", label: "Calm" }]} />
          </Field>
          <Field label="Day and night">
            <Toggle label="Day and night on the map" on={dayNight} onChange={setDayNight} />
          </Field>
          {/* The year on the map: off holds it where it is. @see useCalendarStore */}
          <Field label="Seasons">
            <Toggle label="Seasons on the map" on={seasons} onChange={(on) => setSeasons(on)} />
          </Field>
          {/* Floods, overflows and the like on the company map. @see stepEvents */}
          <Field label="Map events" hint="Floods, overflows and the like">
            <Toggle label="Map events" on={!eventsOff} onChange={(on) => setEventsOff(!on)} />
          </Field>
          {/* The frame rate in the bottom right; ?fps shows it too. @see FpsCounter */}
          <Field label="Show FPS">
            <Toggle label="Show the frame rate" on={showFps} onChange={setShowFps} />
          </Field>
          {/* How the water is solved and drawn, for a lag report. @see WaterDiagnostic */}
          <WaterDiagnostic />
        </Group>
        <Group title="Sound">
          <SoundControls />
        </Group>
        <Group title="Progress">
          {/* The tutorial's tips, off from any of them, back on here: what was finished stays shown, what was skipped comes back. @see TutorialTip */}
          <Field label="Tutorial" hint="A short tutorial as you unlock each system">
            <Toggle label="Tutorials" on={!tutorialOff} onChange={(on) => setTutorialOff(!on)} />
          </Field>
          {/* The menu's own horror: said what it is, and off here. What has been counted is kept. @see horrorOff */}
          <Field label="Menu horror" hint="18+. The home menu can be broken into something disturbing: threats of death, a thing that hates you, flicker. Off: none of it.">
            <Toggle label="Disturbing events at the home menu" on={!horrorIsOff} onChange={(on) => setHorrorOff(!on)} />
          </Field>
          {/* Back to home: continue, a new game, the creative map. In place: the game is kept behind it, paused. @see goHome */}
          <Button className="w-full" onClick={() => { setOpen(false); goHome(); }}>Main menu</Button>
          <Button variant="danger" confirm="Press again: wipe everything" className="w-full"
            onClick={() => {
              // Every game store (the founder too), so a reset returns to founding.
              resetAllGameStores();
              report("Game fully reset. All progress wiped.");
            }}>
            Reset game
          </Button>
        </Group>
        </div>
      </PopoverContent>
    </Popover>
  );
};
