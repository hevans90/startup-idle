import { lazy, Suspense, useMemo } from "react";
import { ACHIEVEMENT_CATALOG } from "../game/achievements.catalog";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { Locked, Panel } from "../ui/console";
import { AchievementGrid } from "./achievement-grid";

const StillPanel = lazy(() => import("./still/still-panel").then((m) => ({ default: m.StillPanel })));

export const AchievementsTab = () => {
  const unlockedIds = useVapeAchievementsStore((s) => s.unlockedAchievementIds);
  const hasVibeArmy = unlockedIds.includes("vibe_army");
  const unlockedSet = useMemo(() => new Set(unlockedIds), [unlockedIds]);
  const unlockedCount = useMemo(
    () => ACHIEVEMENT_CATALOG.filter((a) => unlockedSet.has(a.id)).length,
    [unlockedSet],
  );

  return (
    <div className="flex w-full flex-col gap-3 p-2 text-sm">
      {/* THE SHOP: what juice is poured into; locked behind vibe_army (100 vibe coders). */}
      {hasVibeArmy
        ? <Suspense fallback={<Panel title="Vape shop" tone="juice">{null}</Panel>}><StillPanel /></Suspense>
        : <Panel title="Vape shop" tone="juice"><Locked needs="Hire 100 vibe coders to open the shop" /></Panel>}

      {/* THE ACHIEVEMENTS: earned, in good's colour; to come, dashed; hidden ones a "???". */}
      <Panel title="Achievements" hint="achievements" controls={<span className="text-[0.6875rem] tabular-nums text-fg-muted">{unlockedCount} / {ACHIEVEMENT_CATALOG.length}</span>}>
        <AchievementGrid list={ACHIEVEMENT_CATALOG} unlocked={unlockedSet} />
      </Panel>
    </div>
  );
};
