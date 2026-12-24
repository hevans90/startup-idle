import { IconBuildingCommunity } from "@tabler/icons-react";
import { useMemo } from "react";
import { PROJECTS } from "../game/projects";
import { nextPerSet } from "../game/upgrade-sets";
import { change, costExponent, helps, times } from "../game/wording";
import { GENERATOR_TYPES, useGeneratorStore } from "../state/generators.store";
import { useMoneyStore } from "../state/money.store";
import {
  GeneratorEffect,
  Upgrade,
  UPGRADES,
  useUpgradeStore,
} from "../state/upgrades.store";
import { KIND, kindName } from "../world/play/gates";
import { twMerge } from "tailwind-merge";
import { Empty, FOCUS, Label, Panel, PopCard, PopGroup, PopRow, POPOVER_BARE, Tile } from "../ui/console";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { hiresAfterUpgrade, priceMove, type NextHire } from "../utils/generator-utils";
import { formatCurrency } from "../utils/money-utils";
import { TenXDevText } from "../utils/ten-x-utils";
import { RainbowText } from "../utils/vibe-utils";
import { useAiDriving } from "../hooks/use-ai-driving";

function GenLabel({
  id,
  text,
  inline = false,
  static: isStatic = false,
}: {
  id: string;
  text: string;
  inline?: boolean;
  static?: boolean;
}) {
  if (id.includes("vibe_coder")) return <RainbowText text={text} inline={inline} />;
  if (id.includes("10x_dev")) return <TenXDevText text={text} static={isStatic} />;
  return <>{text}</>;
}

/** The projects on the map an upgrade opens the way to. @see ProjectDef.gate */
const opensOf = (upg: Upgrade) => PROJECTS.filter((p) => p.gate.upgrade === upg.id).map((p) => p.name);

/** A small building in the button's corner: this upgrade opens a project on the map. (Its button wants `relative`.) */
const OpensMark = ({ upg }: { upg: Upgrade }) => {
  const names = opensOf(upg);
  if (!names.length) return null;
  return (
    <IconBuildingCommunity
      size={14}
      aria-label={`Opens ${names.join(", ")}`}
      className="pointer-events-none absolute right-1 bottom-1 text-warn"
    />
  );
};

/** What it opens, by name beside the building: in the popover, and on a phone's card. */
const OpensLine = ({ upg }: { upg: Upgrade }) => {
  const names = opensOf(upg);
  if (!names.length) return null;
  return (
    <div className="flex items-center gap-1.5 text-warn">
      <IconBuildingCommunity size={13} className="shrink-0" />
      <span>Opens <b>{names.join(", ")}</b> on the map</span>
    </div>
  );
};

/** What it does to the price of the next hire of each kind, till it is bought. @see hiresAfterUpgrade */
function useNextHires(upg: Upgrade): NextHire[] {
  useGeneratorStore((s) => s.generators);
  const bought = useUpgradeStore((s) => s.unlockedUpgradeIds.includes(upg.id));
  return bought ? [] : hiresAfterUpgrade(upg);
}

/** The price moved, a row a kind: "Next intern $179 → $1.72e+8". */
const NextHires = ({ upg }: { upg: Upgrade }) => {
  const hires = useNextHires(upg);
  if (!hires.length) return null;
  return (
    <PopGroup label="Hire price">
      {hires.map((h) => <PopRow key={h.id} label={`Next ${KIND[h.id][0]}`} value={priceMove(h)} valueClass={h.after.gt(h.now) ? "text-bad" : "text-good"} />)}
    </PopGroup>
  );
};

/** And on the card itself where the price goes up, for a phone, which has no hover before the buying. */
const RiseLine = ({ upg }: { upg: Upgrade }) => {
  const rises = useNextHires(upg).filter((h) => h.after.gt(h.now));
  return <>{rises.map((h) => <span key={h.id} className="text-[10px] tabular-nums text-bad">Next {KIND[h.id][0]} {formatCurrency(h.after)}</span>)}</>;
};

/** An upgrade's effect lines, first in every popover that shows it. */
export const UpgradeSummary = ({ upg }: { upg: Upgrade }) => {
  // Each change in the game's words, stat first, coloured by whether it helps. @see game/wording
  const renderEffect = (effect: GeneratorEffect) => {
    switch (effect.type) {
      case "multiplier":
        return <>Money <span className="text-good">{change("money", effect.value)}</span></>;
      case "costMultiplier":
        return <>Cost multiplier <span className={helps("hires", effect.value) ? "text-good" : "text-bad"}>{times(effect.value)}</span></>;
      case "costExponent":
        return (
          <span className={effect.delta < 0 ? "text-good" : "text-bad"}>{costExponent(effect.delta)}</span>
        );
      default:
        return null;
    }
  };

  // A row a kind it changes: who, then what — each change on its own line.
  return (<>
    <PopGroup label="Effects">
      {upg.effects.map((effectBlock, i) => {
        const genName = GENERATOR_TYPES.find((gen) => gen.id === effectBlock.genId)?.name || effectBlock.genId;
        return (
          <div key={i} className="flex items-baseline justify-between gap-4 py-1">
            <span className="font-bold text-fg"><GenLabel id={effectBlock.genId} text={genName} /></span>
            <span className="flex flex-col items-end tabular-nums text-fg-muted">
              {effectBlock.changes.map((effect, index) => <span key={index}>{renderEffect(effect)}</span>)}
            </span>
          </div>
        );
      })}
    </PopGroup>
    <NextHires upg={upg} />
  </>);
};

export const Upgrades = () => {
  const { availableUpgrades, unlockedUpgrades, unlockUpgrade } =
    useUpgradeStore();

  // Reveal only the next upgrade per set (the rest of the tier stays hidden).
  const visibleUpgrades = useMemo(
    () => nextPerSet(availableUpgrades),
    [availableUpgrades],
  );

  // (Which of them the money covers, not the money: that moves every second, and the whole list was drawn again for it.)
  const covered = useMoneyStore((s) => visibleUpgrades.map((u) => (s.money.gte(u.cost) ? "1" : "0")).join(""));
  // UNDER AI MODE each is a readout: the pilot buys them. @see useAiDriving
  const driving = useAiDriving();
  // WHAT OPENS NEXT, when there is nothing to buy: the cheapest still locked.
  const next = [...UPGRADES].sort((a, b) => a.cost - b.cost).find((u) => !unlockedUpgrades.some((b) => b.id === u.id) && !availableUpgrades.includes(u));

  return (
    // A GRID OF CORNERS CARDS, what can be afforded lit; what is bought, below, by its initials.
    <Panel title="Upgrades" className="mx-2" hint="upgrades" controls={<Label>{unlockedUpgrades.length} bought</Label>}>
      {visibleUpgrades.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {visibleUpgrades.map((upg, k) => {
            const can = covered[k] === "1";
            return (
              <Popover key={upg.id} openOnHover={true} placement="bottom">
                <PopoverTrigger asChild>
                  <Tile lit={can && !driving} disabled={!can || driving} onClick={() => unlockUpgrade(upg.id)} data-hint={`upgrade-${upg.id}`}
                    className="flex w-full flex-col items-start gap-0.5 p-2 text-xs">
                    <GenLabel id={upg.id} text={upg.name} />
                    <span className={twMerge("tabular-nums", can ? "text-money" : "text-fg-faint")}>{formatCurrency(upg.cost)}</span>
                    <RiseLine upg={upg} />
                    <OpensMark upg={upg} />
                  </Tile>
                </PopoverTrigger>
                <PopoverContent className={POPOVER_BARE}>
                  <PopCard title={<GenLabel id={upg.id} text={upg.name} />} value={formatCurrency(upg.cost)} tone={can ? "money" : "console"} className="w-80"
                    foot={opensOf(upg).length ? <OpensLine upg={upg} /> : undefined}>
                    <UpgradeSummary upg={upg} />
                    <p className="text-fg-muted">{upg.description}</p>
                  </PopCard>
                </PopoverContent>
              </Popover>
            );
          })}
        </div>
      ) : next ? <Empty opens={`The next comes at ${next.unlockConditions.map((c) => kindName(c.requiredId, c.requiredAmount)).join(" and ")}.`}>Nothing more to buy yet.</Empty>
        : <Empty>Every upgrade is bought.</Empty>}
      {unlockedUpgrades.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-line-quiet pt-2 text-center">
          {unlockedUpgrades.map((upg) => (
            <Popover key={upg.id} openOnHover={true} placement="bottom">
              <PopoverTrigger asChild>
                <div tabIndex={0} className={twMerge("cursor-help border border-line-quiet bg-surface-2 px-1.5 py-0.5 text-[11px]", FOCUS)}>
                  <GenLabel id={upg.id} text={upg?.abbreviation ?? "UPG"} static />
                </div>
              </PopoverTrigger>
              <PopoverContent className={POPOVER_BARE}>
                <PopCard title={<GenLabel id={upg.id} text={upg.name} static />} value="Bought" tone="good" className="w-80"
                  foot={<>Paid {formatCurrency(upg.cost)}.</>}>
                  <UpgradeSummary upg={upg} />
                  <p className="text-fg-muted">{upg.description}</p>
                </PopCard>
              </PopoverContent>
            </Popover>
          ))}
        </div>
      )}
    </Panel>
  );
};
