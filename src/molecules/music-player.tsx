import { IconMusic, IconPlayerPauseFilled, IconPlayerPlayFilled, IconPlayerSkipBackFilled, IconPlayerSkipForwardFilled } from "@tabler/icons-react";
import { type ClassNameValue, twMerge } from "tailwind-merge";

import { TRACKS, clock, seek, skip, toggleMusic, useMusicStore } from "../audio/music";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { Button, FOCUS, IconButton, PopCard, POPOVER_BARE, Slider } from "../ui/console";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";

/**
 * THE MUSIC PLAYER, behind a note in the HUD: the track and where it is in
 * the list, how far in — drag to move — back, play or pause, on, and how loud.
 * The note is lit while music is on, and the game's sound with it. @see audio/music
 */
export function MusicPlayer({ className }: { className?: ClassNameValue }) {
  const { index, playing, time, duration } = useMusicStore();
  const on = useGlobalSettingsStore((s) => s.musicOn);
  const music = useGlobalSettingsStore((s) => s.music);
  const muted = useGlobalSettingsStore((s) => s.muted);
  const set = useGlobalSettingsStore((s) => s.setSound);
  return (
    <Popover openOnHover openOnClick persistOnHoverContent placement="bottom-start">
      <PopoverTrigger asChild>
        <button type="button" aria-label="Music" data-music={on && !muted ? (playing ? "playing" : "on") : "off"}
          className={twMerge("flex cursor-pointer items-center justify-center hover:bg-surface-2 hover:text-fg", on && !muted ? "text-console" : "text-fg-muted", FOCUS, className)}>
          <IconMusic className="h-5 w-5" stroke={1.6} />
        </button>
      </PopoverTrigger>
      <PopoverContent className={POPOVER_BARE}>
        <PopCard title={TRACKS[index].title} value={`${index + 1}/${TRACKS.length}`} icon={<IconMusic className="h-3.5 w-3.5 text-console" stroke={1.6} />}>
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2 tabular-nums text-fg-muted">
              <span>{clock(time)}</span>
              <Slider label="Position in the track" className="w-auto min-w-0 flex-1" value={Math.min(time, duration)} min={0} max={duration || 1} step={1} disabled={!duration} onChange={seek} />
              <span>{clock(duration)}</span>
            </div>
            <div className="flex items-center gap-1">
              <IconButton label="Previous track" onClick={() => skip(-1)}><IconPlayerSkipBackFilled className="h-3.5 w-3.5" /></IconButton>
              <IconButton label={on && playing ? "Pause" : "Play"} onClick={toggleMusic}>
                {on && playing ? <IconPlayerPauseFilled className="h-3.5 w-3.5" /> : <IconPlayerPlayFilled className="h-3.5 w-3.5" />}
              </IconButton>
              <IconButton label="Next track" onClick={() => skip(1)}><IconPlayerSkipForwardFilled className="h-3.5 w-3.5" /></IconButton>
              {/* THE GAME'S SOUND OFF: none of it is heard, whatever is pressed here. A press turns it on. */}
              {muted
                ? <Button size="sm" className="ml-auto" title="Turn the game's sound on" onClick={() => set({ muted: false })}>Sound off</Button>
                : <Slider label="Music volume" className="ml-auto" value={music} onChange={(v) => set({ music: v })} />}
            </div>
          </div>
        </PopCard>
      </PopoverContent>
    </Popover>
  );
}
