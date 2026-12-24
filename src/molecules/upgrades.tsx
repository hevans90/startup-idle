import { IconBuildingCommunity } from "@tabler/icons-react";
import { useMemo, useState } from "react";
import { PROJECTS } from "../game/projects";
import { awaitedPerSet, nextPerSet } from "../game/upgrade-sets";
import { change, costExponent, helps, priceRise } from "../game/wording";
import { GENERATOR_TYPES, useGeneratorStore, type GeneratorId } from "../state/generators.store";
import { useMoneyStore } from "../state/money.store";
import {
  GeneratorEffect,
  Upgrade,
  UPGRADES,
  useUpgradeStore,
} from "../state/upgrades.store";
import { KIND } from "../world/play/gates";
import { twMerge } from "tailwind-merge";
import { Button, Empty, FOCUS, Label, Panel, PopCard, PopGroup, PopRow, POPOVER_BARE, Tile } from "../ui/console";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { hireRise, hiresAfterUpgrade, priceMove, type NextHire } from "../utils/generator-utils";
import { formatCurrency } from "../utils/money-utils";
import { formatDuration } from "../utils/time-utils";
import { TenXDevText } from "../utils/ten-x-utils";
import { RainbowText } from "../utils/vibe-utils";
import { useAiDriving } from "../hooks/use-ai-driving";
import { useTicking } from "../hooks/use-ticking";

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
      size="0.875rem"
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
      <IconBuildingCommunity size="0.8125rem" className="shrink-0" />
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
  return <>{rises.map((h) => <span key={h.id} className="text-[0.625rem] tabular-nums text-bad">Next {KIND[h.id][0]} {formatCurrency(h.after)}</span>)}</>;
};

/** An upgrade's effect lines, first in every popover that shows it. */
export const UpgradeSummary = ({ upg }: { upg: Upgrade }) => {
  // Each change in the game's words, stat first, coloured by whether it helps. @see game/wording
  const bought = useUpgradeStore((s) => s.unlockedUpgradeIds.includes(upg.id));
  const renderEffect = (effect: GeneratorEffect, id: GeneratorId) => {
    switch (effect.type) {
      case "multiplier":
        return <>Money <span className="text-good">{change("money", effect.value)}</span></>;
      case "costMultiplier":
        return <>Hires <span className={helps("hires", effect.value) ? "text-good" : "text-bad"}>{change("hires", effect.value)}</span></>;
      case "costExponent": {
        const tone = effect.delta < 0 ? "text-good" : "text-bad";
        // (Bought, its points; before, what each hire costs over the last, as it is and as it would be.)
        if (bought) return <span className={tone}>{costExponent(effect.delta)}</span>;
        const { now, after } = hireRise(id, effect.delta);
        return <>Price rise a hire <span className={tone}>{priceRise(now)} → {priceRise(after)}</span></>;
      }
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
              {effectBlock.changes.map((effect, index) => <span key={index}>{renderEffect(effect, effectBlock.genId)}</span>)}
            </span>
          </div>
        );
      })}
    </PopGroup>
    <NextHires upg={upg} />
  </>);
};

/** The longest wait given a figure: a year. */
const LONGEST_WAIT = 365 * 86400;

/** HOW FAR OFF IT IS: how long at the income there is now. @see formatDuration */
const Wait = ({ cost }: { cost: number }) => {
  useTicking(1000);
  const each = useGeneratorStore.getState().getMoneyPerSecond();
  const wait = each > 0 ? (cost - useMoneyStore.getState().money.toNumber()) / each : 0;
  if (wait <= 0) return null;
  return (
    <span className="text-[0.625rem] tabular-nums text-fg-faint" title="Until you can afford it, at the income you have now">
      in {wait > LONGEST_WAIT ? "over a year" : formatDuration(Math.ceil(wait) * 1000)}
    </span>
  );
};

/**
 * AN UPGRADE ON OFFER. What it does is in its card, on a hover or the keyboard's focus — one that cannot be paid for
 * yet too, so it is not `disabled`, which takes neither. ON A TOUCH, which has no hover, a tap opens the card and the
 * buying is in it: the money is not spent on something unread.
 */
const UpgradeTile = ({ upg, can, driving }: { upg: Upgrade; can: boolean; driving: boolean }) => {
  const [touch, setTouch] = useState(false);
  const buys = can && !driving;
  const buy = () => { if (buys) useUpgradeStore.getState().unlockUpgrade(upg.id); };
  const opens = opensOf(upg).length > 0;
  return (
    <Popover openOnHover={true} openOnClick={touch} placement="bottom">
      <PopoverTrigger asChild>
        <Tile lit={buys} aria-disabled={!buys} data-hint={`upgrade-${upg.id}`}
          onPointerDown={(e) => setTouch(e.pointerType !== "mouse")}
          // (A key's click has no count: it buys, touch or not.)
          onClick={(e) => { if (!touch || e.detail === 0) buy(); }}
          className="flex w-full flex-col items-start gap-0.5 p-2 text-xs">
          <GenLabel id={upg.id} text={upg.name} />
          <span className={twMerge("tabular-nums", can ? "text-money" : "text-fg-faint")}>{formatCurrency(upg.cost)}</span>
          {!can && <Wait cost={upg.cost} />}
          <RiseLine upg={upg} />
          <OpensMark upg={upg} />
        </Tile>
      </PopoverTrigger>
      <PopoverContent className={POPOVER_BARE}>
        <PopCard title={<GenLabel id={upg.id} text={upg.name} />} value={formatCurrency(upg.cost)} tone={can ? "money" : "console"} className="w-80"
          foot={opens || (touch && !driving) ? (
            <div className="flex flex-col gap-2">
              <OpensLine upg={upg} />
              {touch && !driving && <Button variant="primary" className="w-full" disabled={!can} onClick={buy}>Buy · {formatCurrency(upg.cost)}</Button>}
            </div>
          ) : undefined}>
          <UpgradeSummary upg={upg} />
          <p className="text-fg-muted">{upg.description}</p>
        </PopCard>
      </PopoverContent>
    </Popover>
  );
};

/** WHAT COMES NEXT in each set with nothing on offer, by headcount: "Next at: vibe coders 14/20". @see awaitedPerSet */
const NextAt = () => {
  const generators = useGeneratorStore((s) => s.generators);
  const available = useUpgradeStore((s) => s.availableUpgrades), bought = useUpgradeStore((s) => s.unlockedUpgradeIds);
  const next = awaitedPerSet(UPGRADES, available, new Set(bought), Object.fromEntries(generators.map((g) => [g.id, g.amount])));
  if (!next.length) return null;
  return (
    <div data-next-upgrades className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5 text-[0.6875rem] tabular-nums text-fg-faint">
      <span>Next at</span>
      {next.map(({ set, waits }) => <span key={set}>{waits.map((w) => `${KIND[w.who][1]} ${w.have}/${w.need}`).join(" + ")}</span>)}
    </div>
  );
};

export const Upgrades = () => {
  const { availableUpgrades, unlockedUpgrades } = useUpgradeStore();

  // Reveal only the next upgrade per set (the rest of the tier stays hidden).
  const visibleUpgrades = useMemo(
    () => nextPerSet(availableUpgrades),
    [availableUpgrades],
  );

  // (Which of them the money covers, not the money: that moves every second, and the whole list was drawn again for it.)
  const covered = useMoneyStore((s) => visibleUpgrades.map((u) => (s.money.gte(u.cost) ? "1" : "0")).join(""));
  // UNDER AI MODE each is a readout: the pilot buys them. @see useAiDriving
  const driving = useAiDriving();
  const all = unlockedUpgrades.length >= UPGRADES.length;

  return (
    // A GRID OF CORNERS CARDS, what can be afforded lit; what is bought, below, by its initials.
    <Panel title="Upgrades" className="mx-2" hint="upgrades" controls={<Label>{unlockedUpgrades.length} bought</Label>}>
      {visibleUpgrades.length > 0 ? (
        <div className="grid grid-cols-2 gap-2">
          {visibleUpgrades.map((upg, k) => <UpgradeTile key={upg.id} upg={upg} can={covered[k] === "1"} driving={driving} />)}
        </div>
      ) : <Empty>{all ? "Every upgrade is bought." : "Nothing more to buy yet."}</Empty>}
      {!all && <NextAt />}
      {unlockedUpgrades.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-line-quiet pt-2 text-center">
          {unlockedUpgrades.map((upg) => (
            <Popover key={upg.id} openOnHover={true} openOnClick placement="bottom">
              <PopoverTrigger asChild>
                <div tabIndex={0} className={twMerge("cursor-help border border-line-quiet bg-surface-2 px-1.5 py-0.5 text-[0.6875rem]", FOCUS)}>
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
