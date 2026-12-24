import { ClassNameValue, twMerge } from "tailwind-merge";
import { useGeneratorStore } from "../state/generators.store";
import { useMoneyStore } from "../state/money.store";
import { ResourceCounter } from "../ui/ResourceCounter";
import { formatCurrency } from "../utils/money-utils";
import { CompanyTimer } from "./company-timer";
import { FounderBadge } from "./founder-badge";
import { ToolbarInnovationCounter } from "./innovation-counter";
import { MoneySummary } from "./money-summary";
import { MusicPlayer } from "./music-player";
import { SettingsPopover } from "./settings-popover";
import { WikiButton } from "../ui/wiki/wiki-button";
import { ToolbarValuationCounter } from "./valuation-counter";
import { AiSingularityReadout } from "./ai-singularity-readout";
import { OverseerBackdrop } from "../ui/console";
import { useValuationVisible } from "../hooks/use-valuation-visible";

/** A counter's cell: as wide as it likes, and closer in when the bar is very short. (Its rate goes beneath it before that. @see ResourceCounter) */
const COUNTER = "shrink-0 @max-4xl:min-w-[7rem] @max-4xl:px-2";

/** The money, its own: it moves every second, and the whole strip was drawn again for it. */
const ToolbarMoneyCounter = () => {
  const money = useMoneyStore((state) => state.money);
  const mps = useGeneratorStore((state) => state.getMoneyPerSecond());
  return (
    <ResourceCounter
      label="Money"
      value={formatCurrency(money, { steady: true })}
      rate={`${formatCurrency(mps, { steady: true })}/s`}
      role="money"
      popover={<MoneySummary />}
      className={COUNTER}
    />
  );
};

export const Toolbar = ({ className }: { className?: ClassNameValue }) => {
  // VALUATION, whenever its tab is shown. @see useValuationVisible
  const valuationUnlocked = useValuationVisible();

  // THE HUD: one strip, its parts between
  // hairlines — settings and the company on the left, the resources in the
  // middle, the AI on the right — and a hairline under it all. SIZED TO
  // ITSELF, not the window: it is two thirds of one beside the sidebar, so it
  // asks its own width what fits. The company's clock gives way first, then
  // the AI's full meter to its short one, then the rates go under their
  // values, and last the founder's name — never spilling over the sidebar.
  // THE COUNTERS NEVER give way: the row wraps in its one line's height, so
  // what doesn't fit beside them — the AI's readout, last, with a tab of its
  // own — drops out of sight rather than standing on them; before that it
  // gives way to its compact form.
  return (
    <div className={twMerge("@container relative h-12 w-full min-w-0 border-b border-line-quiet bg-surface-1 text-fg", className)}>
      <OverseerBackdrop />
      <div className="relative flex h-full min-w-0 flex-wrap content-start items-stretch overflow-hidden">
        <SettingsPopover className="h-full w-12 shrink-0 border-0 border-r border-line-quiet" />
        <WikiButton className="h-full w-12 shrink-0 border-r border-line-quiet" />
        <MusicPlayer className="h-full w-12 shrink-0 border-r border-line-quiet" />
        <FounderBadge className="shrink-0 border-r border-line-quiet px-3" />
        <CompanyTimer className="hidden shrink-0 justify-center border-r border-line-quiet px-3 @7xl:flex" />

        <div className="mx-auto flex h-12 shrink-0 items-stretch divide-x divide-line-quiet border-x border-line-quiet">
          <ToolbarMoneyCounter />
          <ToolbarInnovationCounter className={COUNTER} />
          {valuationUnlocked && (
            <ToolbarValuationCounter className={COUNTER} />
          )}
        </div>

        <AiSingularityReadout className="hidden w-48 shrink-0 border-l border-line-quiet px-3 @6xl:flex" />
        {/* NARROWER, the AI gives way to its percentage and arrow rather than going: the full one wants room beside three counters. */}
        <AiSingularityReadout compact className="flex border-l border-line-quiet px-2 @6xl:hidden" />
      </div>
    </div>
  );
};
