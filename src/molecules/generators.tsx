import { useFounderStore } from "../state/founder.store";
import { IconBulb, IconCode, IconHeadphones, IconSchool, IconUser } from "@tabler/icons-react";
import { hasLots, liveCapacity, roomFor } from "../game/housing";
import { KIND_COLOUR } from "../game/kind-colours";
import { PROJECTS } from "../game/projects";
import { useTicking } from "../hooks/use-ticking";
import { GENERATOR_TYPES, useGeneratorStore, type GeneratorId, type OwnedGenerator } from "../state/generators.store";
import { twMerge } from "tailwind-merge";
import { FOCUS, Locked, Panel, PopCard, PopGroup, PopRow, POPOVER_BARE } from "../ui/console";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { priceRise, times } from "../game/wording";
import { getGeneratorCost, hireFactors, hireRise } from "../utils/generator-utils";
import { formatCurrency } from "../utils/money-utils";
import { formatRate } from "../utils/rate-utils";
import { TenXDevText } from "../utils/ten-x-utils";
import { RainbowText } from "../utils/vibe-utils";
import { GeneratorBuyButton } from "./generator-buy-button";
import { Manual } from "../ui/manual";
import { showProject } from "../world/play/map-focus";
import { siteOf } from "../world/projects/works";
import { useWorldStore } from "../state/world.store";


/** WHO THEY ARE, AT A GLANCE: their kind's icon on their map colour. @see KIND_COLOUR */
const KIND_ICON: Record<string, typeof IconSchool> = { intern: IconSchool, vibe_coder: IconHeadphones, "10x_dev": IconCode };
function KindMark({ id }: { id: string }) {
  const Icon = KIND_ICON[id] ?? IconUser;
  const c = KIND_COLOUR[id as GeneratorId];
  const hex = c === undefined ? "var(--ui-fg-muted)" : `#${c.toString(16).padStart(6, "0")}`;
  return (
    <span aria-hidden className="mr-1 flex h-6 w-6 shrink-0 items-center justify-center border"
      style={{ borderColor: hex, color: hex, background: `color-mix(in oklab, ${hex} 14%, transparent)` }}>
      <Icon size="0.875rem" stroke={1.8} />
    </span>
  );
}

/** A factor too near one to change a figure as it is written. */
const nothing = (mult: number) => Math.abs(mult - 1) < 0.005;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

/** Every part of what one of a kind makes, to its total: its own, then the company's. A part that does nothing is left out. */
function Parts({ id, of }: { id: GeneratorId; of: "money" | "innovation" }) {
  const s = useGeneratorStore.getState();
  const b = of === "money" ? s.getMoneyBreakdown(id) : s.getInnovationBreakdown(id);
  const parts = [...(b.perGenerator[0]?.factors ?? []), ...b.globals].filter((p) => !nothing(p.mult));
  return <>{parts.map((p) => <PopRow key={p.label} label={capital(p.label)} value={times(p.mult)} valueClass={p.mult > 1 ? "text-good" : "text-bad"} />)}</>;
}

/** WHAT ONE OF A KIND MAKES, and what the next costs, each from its first figure to its last. @see getMoneyBreakdown, hireRise */
function Earnings({ gen }: { gen: OwnedGenerator }) {
  const s = useGeneratorStore.getState();
  const each = s.getGeneratorInnovationPerSecond(gen.id, 1), all = s.getGeneratorInnovationPerSecond(gen.id, gen.amount);
  const company = s.getInnovationPerSecond();
  const { upgrades, others } = hireFactors(gen);
  return (<>
    <PopGroup label="Money, each">
      <PopRow label="Base" value={`${formatCurrency(gen.baseProduction)}/s`} />
      <Parts id={gen.id} of="money" />
      <PopRow strong label="Total" value={`${formatCurrency(s.getGeneratorMoneyPerSecond(gen.id, 1))}/s`} />
    </PopGroup>
    <PopGroup label="Innovation, each">
      <PopRow label="Base" value={formatRate(gen.innovationProduction).formatted} />
      <Parts id={gen.id} of="innovation" />
      <PopRow strong label="Total" value={formatRate(each).formatted} />
      {gen.amount > 0 && company > 0 && <PopRow label="Of the company's" value={`${share(all / company)}`} valueClass="text-innovation" />}
    </PopGroup>
    <PopGroup label="Hires">
      <PopRow label="First price" value={formatCurrency(gen.cost)} />
      <PopRow label="Price rise a hire" value={priceRise(hireRise(gen.id).now)} />
      {!nothing(upgrades) && <PopRow label="Upgrades" value={times(upgrades)} valueClass={upgrades < 1 ? "text-good" : "text-bad"} />}
      {!nothing(others) && <PopRow label="Other bonuses" value={times(others)} valueClass={others < 1 ? "text-good" : "text-bad"} />}
      <PopRow strong label="Next hire" value={formatCurrency(getGeneratorCost(gen.id))} />
    </PopGroup>
  </>);
}

/** A share, whole, but never "0%" for some of it: "<1%". */
const share = (f: number) => (f < 0.01 ? "<1%" : `${Math.round(f * 100)}%`);

/**
 * THE NEXT KIND NOT YET ON THE BOOKS, and the project that brings it. The
 * first hire has its own line; a founder of one kind waits on no other.
 */
function NextKind() {
  const generators = useGeneratorStore((s) => s.generators);
  const only = useFounderStore((s) => s.onlyGenerator);
  if (!generators.length || only) return null;
  const next = GENERATOR_TYPES.find((g) => !generators.some((o) => o.id === g.id));
  const project = next && PROJECTS.find((p) => p.unlocks === next.id);
  if (!next || !project) return null;
  return <Locked className="mx-2 mt-1" needs={`${capital(next.name)}s come with the ${project.name}.`} onShow={() => showProject(next.id)} />;
}

/** How far up the founder's garage is, whole percent; null until its site is chosen. */
function garageBuilt(): number | null {
  const p = PROJECTS.find((x) => x.unlocks === "intern");
  const b = p && siteOf(useWorldStore.getState().grid, p)?.build;
  return b ? Math.floor(Math.min(1, b.done / b.need) * 100) : null;
}

export const Generators = () => {
  // (What each earns moves with morale: looked at again each second, on this panel's own part of it.)
  useTicking(1000);
  const generators = useGeneratorStore((s) => s.generators);
  // Full multiplier chain (globals + founder passives), so the displayed output
  // matches actual earnings.
  const genMps = useGeneratorStore((s) => s.getGeneratorMoneyPerSecond);
  const genIps = useGeneratorStore((s) => s.getGeneratorInnovationPerSecond);
  const garage = generators.length === 0 ? garageBuilt() : null;

  return (
    <Panel title="Employees" className="mx-2" hint="employees">
    <div className="-mx-2 flex flex-col">
      {/* NOBODY TO HIRE YET: the first hire waits on the founder's garage,
          built on the map. @see game/projects */}
      {generators.length === 0 && (
        <Locked className="mx-2" needs={garage === null ? "Interns need your Founder's Garage" : `Founder's Garage: ${garage}% built`} onShow={() => showProject("intern")} />
      )}
      {generators.map((gen) => (
        // (On a tap too: a phone has no hover, and every bed taken, it says what the disabled button cannot.)
        <Popover key={gen.id} openOnHover={true} openOnClick placement="left">
          <PopoverTrigger asChild>
            <div
              key={gen.id}
              data-hint={`hire-${gen.id}`}
              tabIndex={0}
              className={twMerge("flex flex-wrap responsive-text-sm items-center gap-1 px-2 py-1 hover:cursor-help hover:bg-surface-2", FOCUS)}
            >
              <KindMark id={gen.id} />
              {/* WHAT THEY ALL EARN under their name, not a column of its own:
                  at three-digit exponents the row had no room for both.
                  (Nor, in a narrow sidebar, for the button: it goes on a line of its own.) */}
              <span className="flex min-w-0 grow basis-24 flex-col">
                {gen.id === "vibe_coder" ? (
                  <RainbowText className="truncate" text={gen.name} />
                ) : gen.id === "10x_dev" ? (
                  <TenXDevText text={gen.name} className="truncate" />
                ) : (
                  <span className="truncate">{gen.name}</span>
                )}
                {/* (One line of it: with no room for both, the innovation drops out of sight whole, not cut short.) */}
                <span className="flex h-4 flex-wrap gap-x-2 overflow-hidden text-xs tabular-nums text-fg-muted">
                  <span title="What they all earn">{formatCurrency(genMps(gen.id, gen.amount))}/s</span>
                  {gen.amount > 0 && (
                    <span className="flex items-center gap-0.5 text-innovation" title="The innovation they all make">
                      <IconBulb size="0.75rem" aria-label="Innovation" />{formatRate(genIps(gen.id, gen.amount)).formatted}
                    </span>
                  )}
                </span>
              </span>

              <span className="shrink-0 text-right tabular-nums">{gen.amount}</span>
              <Manual>
                {/* (A press that hires is not one on the row. With no beds it is the row's: the button says no more than that.) */}
                <span className="ml-auto shrink-0" onClick={(e) => { if (roomFor(gen.id, gen.amount) >= 1) e.stopPropagation(); }}>
                  <GeneratorBuyButton
                    id={gen.id}
                    className="ml-1 w-auto min-w-28 whitespace-nowrap px-2 responsive-text-xs"
                  />
                </span>
              </Manual>
            </div>
          </PopoverTrigger>

          <PopoverContent className={POPOVER_BARE}>
            <PopCard title={gen.name} value={`${formatCurrency(genMps(gen.id, gen.amount))}/s`} tone="money" className="w-72"
              foot={<>Each earns {formatCurrency(genMps(gen.id, 1))}/s.</>}>
              {/* WHY NOBODY CAN BE HIRED, and what cures it. @see GeneratorBuyButton */}
              {roomFor(gen.id, gen.amount) < 1 && (
                <PopGroup label="Beds">
                  <PopRow label="Taken" value={`${gen.amount}/${liveCapacity()[gen.id]}`} valueClass="text-warn" />
                  <PopRow label="For more" value={hasLots(gen.id) ? `Build a Lot for ${gen.name.toLowerCase()}s` : "Build the Campus"} />
                </PopGroup>
              )}
              <Earnings gen={gen} />
            </PopCard>
          </PopoverContent>
        </Popover>
      ))}
      <NextKind />
    </div>
    </Panel>
  );
};
