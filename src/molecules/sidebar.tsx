import { useEffect, type ReactNode } from "react";
import { ClassNameValue, twMerge } from "tailwind-merge";

import { useAiSingularityStore } from "../state/ai-singularity.store";
import { useGlobalSettingsStore, type SidebarTab } from "../state/global-settings.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useInnovationStore } from "../state/innovation.store";
import { useValuationStore } from "../state/valuation.store";
import { useVapeAchievementsStore } from "../state/vape-achievements.store";
import { OverseerBackdrop, Tabs, type TabItem } from "../ui/console";
import { AcquisitionTab } from "./acquisition-tab";
import { AchievementsTab } from "./achievements-tab";
import { AiTab } from "./ai-tab";
import { projectDef, projectReading } from "../game/projects";
import { useGeneratorStore } from "../state/generators.store";
import { useWorldStore } from "../state/world.store";
import { useGateUnlocks } from "../world/play/gates";
import type { Grid } from "../world/grid";
import { sitesNow } from "../world/projects/works";
import { useGenerationStore } from "../state/generation.store";
import { LeadersPanel } from "./leaders-panel";
import { MoralePanel } from "./morale-panel";
import { Generators } from "./generators";
import { InnovationManagers } from "./innovation/innovation-managers";
import { InnovationSummary } from "./innovation/innovation-summary";
import { PurchaseModeToggle } from "./purchase-mode-toggle";
import { Manual } from "../ui/manual";
import { useAiDriving } from "../hooks/use-ai-driving";
import { AiAtWork } from "./ai-at-work";
import { Upgrades } from "./upgrades";
import { ValuationTab } from "./valuation-tab";
import { useValuationVisible } from "../hooks/use-valuation-visible";

function useVapeVisible() {
  return useVapeAchievementsStore((s) => s.unlockedAchievementIds.length > 0);
}

/** Whether the Data Centre has its site, looked for once for each change of the map; null before there is a map. */
let looked: { grid: Grid; revision: number; mapped: boolean; sited: boolean | null } | null = null;
function sitedDataCentre(grid: Grid, revision: number): boolean | null {
  const mapped = projectReading() !== null;
  if (looked?.grid !== grid || looked.revision !== revision || looked.mapped !== mapped)
    looked = { grid, revision, mapped, sited: mapped ? sitesNow(grid).has("datacentre") : null };
  return looked.sited;
}

export const Sidebar = ({ className }: { className: ClassNameValue }) => {
  const { sidebarTab, setSidebarTab } = useGlobalSettingsStore();
  const vapeVisible = useVapeVisible();
  const driving = useAiDriving();
  const managersOpen = useInnovationStore((s) => s.unlocks.managers?.unlocked ?? false);
  const leadersOpen = useInnovationStore((s) => s.unlocks.leaders?.unlocked ?? false);
  const valuationVisible = useValuationVisible();
  // (Whether, not how much: the sum moves every second, and the whole sidebar was drawn again for each.)
  const anyAccrued = useValuationStore((s) => s.accruedThisRun.gte(100));
  const everEarnedEquity = usePrestigeStore((s) => s.everEarnedEquity);
  // ONCE THERE IS SOMETHING TO SELL on a first run; from the start once any Equity has ever been earned.
  const acquisitionVisible = anyAccrued || everEarnedEquity;
  // THE AI: once the Data Centre stands, the AI has reached the singularity, or any Ascension has been made.
  const generation = useGenerationStore((s) => s.generation);
  // (And from the HQ on: the pilot is bought there, and the Data Centre commissioned. @see AiDataCentre)
  const everCompleted = useAiSingularityStore((s) => s.everCompleted);
  const aiVisible = managersOpen || everCompleted || generation > 1 || (projectReading()?.built.has("datacentre") ?? false);
  // THE DATA CENTRE READY to be sited, and not yet: the tab says so, as the landmarks' panel did. @see AI_PROJECTS
  const unlocked = useGateUnlocks();
  const staff = useGeneratorStore((s) => s.generators.map((g) => `${g.id}:${g.amount}`).join(","));
  // (Asked of the map again as it changes, and as it loads: siting it changes nothing else here.)
  const dcSited = useWorldStore((s) => sitedDataCentre(s.grid, s.revision));
  const dcReady = (() => {
    const r = projectReading();
    if (!r || r.built.has("datacentre")) return false;
    const owned = Object.fromEntries(staff.split(",").filter(Boolean).map((p) => { const [id, n] = p.split(":"); return [id, Number(n)]; }));
    return projectDef("datacentre")!.ready(owned, unlocked) && !dcSited;
  })();

  const tabs: TabItem<SidebarTab>[] = [
    { id: "employees", label: "Employees" },
    // OPENED BY THE HQ. @see grantFeatures
    ...(managersOpen ? [{ id: "innovation" as SidebarTab, label: "Innovation" }] : []),
    // WITH THE HQ on a first run; from the start once any Equity has ever been earned. @see useValuationVisible
    ...(valuationVisible ? [{ id: "valuation" as SidebarTab, label: "Valuation" }] : []),
    ...(acquisitionVisible ? [{ id: "acquisition" as SidebarTab, label: "Acquisition" }] : []),
    ...(vapeVisible ? [{ id: "achievements" as SidebarTab, label: "Vape shop" }] : []),
    ...(aiVisible ? [{ id: "ai" as SidebarTab, label: "AI", ...(dcReady ? { badge: "!" } : {}) }] : []),
  ];
  // A tab no longer shown — the AI's, after a sale — falls back to the first, and says so. (Not while it drives: the tab you left is there when you take over.)
  const tab = tabs.some((t) => t.id === sidebarTab) ? sidebarTab : tabs[0].id;
  useEffect(() => { if (!driving && tab !== sidebarTab) setSidebarTab(tab); }, [driving, tab, sidebarTab, setSidebarTab]);

  const body: Record<SidebarTab, ReactNode> = {
    employees: (
      <div className="flex flex-col gap-6 p-2">
        <Manual><PurchaseModeToggle /></Manual>
        <Generators />
        <MoralePanel className="mx-2" />
        <Upgrades />
        {/* LEADERS, once the Talent Agency stands. @see LeadersPanel */}
        {leadersOpen && <LeadersPanel className="mx-2" />}
      </div>
    ),
    innovation: (
      <div className="flex w-full flex-col items-center gap-4 p-2 pt-4">
        <InnovationSummary compact={true} className="my-1" />
        <InnovationManagers />
      </div>
    ),
    valuation: <ValuationTab />,
    acquisition: <AcquisitionTab />,
    achievements: <AchievementsTab />,
    ai: <AiTab />,
  };

  // UNDER AI MODE, no tabs: the sidebar is its, one view of what it is doing. @see AiAtWork
  if (driving) {
    return (
      <div data-sidebar className={twMerge("relative flex h-full select-none flex-col overflow-hidden bg-surface-1 text-fg", className)}>
        <OverseerBackdrop />
        <div className="relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]"><AiAtWork /></div>
      </div>
    );
  }

  return (
    <div data-sidebar className={twMerge("relative flex h-full select-none flex-col overflow-hidden bg-surface-1 text-fg", className)}>
      <OverseerBackdrop />
      <Tabs label="The company" hint="tab" tabs={tabs} value={tab} onChange={setSidebarTab} fill className="relative min-h-12 shrink-0 bg-surface-1 px-1" />
      {/* (The bar's room kept whether it is there or not: nothing in it moves as a list grows past the window.) */}
      <div role="tabpanel" className="relative min-h-0 flex-1 overflow-y-auto [scrollbar-gutter:stable]">{body[tab]}</div>
    </div>
  );
};
