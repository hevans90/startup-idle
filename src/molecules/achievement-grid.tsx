/**
 * THE ACHIEVEMENTS, as a grid: earned, in good's colour; to come, dashed; a hidden one a "???" until it is had.
 * What each is for is behind it, on a hover or a focus. The game's tab shows it, and home's trophy. @see AchievementsTab
 */
import { IconLock, IconTrophy } from "@tabler/icons-react";
import { twMerge } from "tailwind-merge";

import type { AchievementDef } from "../game/achievements.catalog";
import { FOCUS, PopCard, POPOVER_BARE } from "../ui/console";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";

export function AchievementGrid({ list, unlocked, above, fresh }: {
  list: readonly AchievementDef[]; unlocked: ReadonlySet<string>;
  /** What its cards must be laid above, where it is itself laid above something. */ above?: number;
  /** Those only just earned: lit. */ fresh?: ReadonlySet<string>;
}) {
  return (
    <div className="grid grid-cols-2 gap-1">
      {list.map((a) => {
        const done = unlocked.has(a.id), hiddenLocked = a.isHidden && !done;
        return (
          <Popover key={a.id} openOnHover openOnClick placement="top">
            <PopoverTrigger asChild>
              <div tabIndex={0} data-achievement={a.id} data-earned={done || undefined}
                className={twMerge(
                  "flex cursor-help items-center gap-1.5 border px-2 py-1 text-[0.6875rem] leading-tight", FOCUS,
                  done ? "border-good-line bg-good-soft text-good" : "border-dashed border-line-quiet text-fg-muted",
                  fresh?.has(a.id) && "animate-pulse",
                )}>
                {done ? <IconTrophy size="0.8125rem" className="shrink-0" /> : <IconLock size="0.8125rem" className="shrink-0 opacity-60" />}
                <span className="line-clamp-2 min-w-0 break-words">{hiddenLocked ? "???" : a.name}</span>
                <span className="ml-auto shrink-0 tabular-nums opacity-80">+{a.juiceReward}</span>
              </div>
            </PopoverTrigger>
            <PopoverContent className={POPOVER_BARE} style={above != null ? { zIndex: above } : undefined}>
              <PopCard title={hiddenLocked ? "Hidden achievement" : a.name} value={`+${a.juiceReward}`} tone={done ? "good" : "juice"}
                icon={done ? <IconTrophy size="0.8125rem" /> : <IconLock size="0.8125rem" />}
                foot={done ? "Earned." : `Earn it for ${a.juiceReward} juice.`}>
                {!hiddenLocked && <p className="text-fg-muted">{a.description}</p>}
              </PopCard>
            </PopoverContent>
          </Popover>
        );
      })}
    </div>
  );
}
