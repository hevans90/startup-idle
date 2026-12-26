/**
 * MORALE, on the Employees tab, there and the same all game: a row a kind —
 * a bar, the score, what it does to their money — and what it is made of in
 * the row's popover: Home, Work, Leaders, Events, Founder. In its header, the
 * map's Morale view, on or off, as in the dock. @see game/morale-parts, BuildBar
 */
import { IconMoodSmile } from "@tabler/icons-react";
import { twMerge } from "tailwind-merge";

import { leadersNow } from "../game/leader-economy";
import { workMorale } from "../game/culture";
import { MORALE_PARTS, moralePartsNow, moraleTarget, type MoralePart } from "../game/morale-parts";
import {
  dev10xSatisfactionExponentDelta,
  internSatisfactionIpsMultiplier,
  SATISFACTION_MAX,
  satisfactionRevenueMultiplier,
  vibeSlopMultiplier,
} from "../game/satisfaction";
import { useTicking } from "../hooks/use-ticking";
import { useGeneratorStore, type GeneratorId } from "../state/generators.store";
import { useInnovationStore } from "../state/innovation.store";
import { usePrestigeStore } from "../state/prestige.store";
import { useTeamLeadersEmployeesStore } from "../state/team-leaders.store";
import { useWorldStore } from "../state/world.store";
import { moraleLeans } from "../game/morale";
import { questMorale } from "../game/quests/effects";
import { sponsorMorale, sponsorNow } from "../game/sponsors";
import { Button, Empty, Panel, PopGroup, PopRow } from "../ui/console";
import { InfoPop } from "../ui/InfoPop";
import { formatDuration } from "../utils/time-utils";
import { TenXDevText } from "../utils/ten-x-utils";
import { RainbowText } from "../utils/vibe-utils";
import { times } from "../game/wording";

const KINDS: readonly GeneratorId[] = ["intern", "vibe_coder", "10x_dev"];

const PART_NAME: Record<MoralePart, string> = { home: "Home", work: "Work", leaders: "Leaders", events: "Events", founder: "Founder" };
function Kind({ id }: { id: GeneratorId }) {
  if (id === "vibe_coder") return <RainbowText text="Vibe coders" inline />;
  if (id === "10x_dev") return <TenXDevText text="10x devs" />;
  return <>Interns</>;
}

const signed = (v: number) => { const n = Math.round(v); return `${n > 0 ? "+" : n < 0 ? "−" : "±"}${Math.abs(n)}`; };

/** A bar from −40 to +40, filled from the middle. */
function MoraleBar({ score }: { score: number }) {
  const half = (Math.min(SATISFACTION_MAX, Math.abs(score)) / SATISFACTION_MAX) * 50;
  return (
    <div aria-hidden className="relative h-1.5 w-full bg-surface-3">
      <div className="absolute inset-y-0 left-1/2 z-[1] w-px bg-line-strong" />
      {score !== 0 && (
        <div className={twMerge("absolute inset-y-0", score > 0 ? "bg-good" : "bg-bad")}
          style={score > 0 ? { left: "50%", width: `${half}%` } : { left: `${50 - half}%`, width: `${half}%` }} />
      )}
    </div>
  );
}

/** WHAT EACH EVENT DID, and for how much longer: one figure was the sum of a hackathon, a flood and the sponsor's rule. @see moraleLeans */
function eventRows(id: GeneratorId): { why: string; lean: number; until: number | null }[] {
  const story = questMorale(), house = sponsorMorale(id);
  return [
    ...moraleLeans(id),
    ...(story ? [{ why: "The story so far", lean: story, until: null }] : []),
    ...(house ? [{ why: sponsorNow()?.name ?? "Your sponsor", lean: house, until: null }] : []),
  ];
}

/** Each kind's morale, its effective score, and its parts, now. */
function useMorale() {
  useTicking(1000);
  // (Read at the tick above, not listened for: they move every second, and that was the panel drawn twice a second.)
  const scores = useGeneratorStore.getState().satisfactionScores;
  const deck = useGeneratorStore((s) => s.employeeManagement.deck);
  const generators = useGeneratorStore((s) => s.generators);
  const effective = useGeneratorStore((s) => s.getEffectiveSatisfaction);
  const leadersOpen = useInnovationStore((s) => s.unlocks.leaders?.unlocked ?? false);
  const leaders = useTeamLeadersEmployeesStore((s) => s.employees);
  const amounts = Object.fromEntries(generators.map((g) => [g.id, g.amount])) as Record<GeneratorId, number>;
  const led = leadersOpen ? leadersNow(amounts, (id) => satisfactionRevenueMultiplier(effective(id)), leaders) : undefined;
  const parts = moralePartsNow(workMorale(deck), led);
  const hired = (id: GeneratorId) => (amounts[id] ?? 0) > 0;
  return { scores, parts, effective, hired };
}

/** What a kind's morale does now, besides their money. */
function sideEffect(id: GeneratorId, score: number): { label: string; value: string } {
  if (id === "intern") return { label: "Innovation", value: times(internSatisfactionIpsMultiplier(score)) };
  if (id === "vibe_coder") return { label: "Slop made", value: times(vibeSlopMultiplier(score)) };
  const points = Number((dev10xSatisfactionExponentDelta(score) * 100).toFixed(1));
  return { label: "Price rise a hire", value: `${points > 0 ? "+" : points < 0 ? "−" : "±"}${Math.abs(points)} ${Math.abs(points) === 1 ? "point" : "points"}` };
}

const tone = (v: number) => (v > 0.5 ? "text-good" : v < -0.5 ? "text-bad" : undefined);

/** The keystones that change what morale does. */
function KeystoneNote() {
  const neutralized = usePrestigeStore((s) => s.modifiers.satisfactionNeutralized);
  const positive = usePrestigeStore((s) => s.modifiers.satisfactionPositiveMult);
  if (neutralized) return <p className="text-[0.6875rem] text-bad">Crunch Mode: morale has no effect.</p>;
  if (positive !== 1) return <p className="text-[0.6875rem] text-bad">Enshittify: good morale counts for {Math.round(positive * 100)}%.</p>;
  return null;
}

/** THE MAP'S MORALE VIEW, on or off: the dock's own switch, by the same name and face. On a phone the map comes up for it. */
function ViewSwitch() {
  const on = useWorldStore((s) => s.moodOverlay);
  const press = () => {
    useWorldStore.getState().setMoodOverlay(!on);
    if (!on) window.dispatchEvent(new CustomEvent("startup:show-map"));
  };
  return (
    <Button size="sm" data-hint="morale-view" variant={on ? "primary" : "secondary"} aria-pressed={on} title="Tint every house on the map by its morale" onClick={press}>
      <IconMoodSmile aria-hidden size="0.875rem" stroke={1.7} />Morale view
    </Button>
  );
}

/** THE PANEL: a row a kind hired, each a popover of what its morale does and is made of. */
export function MoralePanel({ className }: { className?: string }) {
  const { scores, parts, effective, hired } = useMorale();
  const kinds = KINDS.filter(hired);
  return (
    <Panel title="Morale" hint="morale" className={className} controls={kinds.length > 0 && <ViewSwitch />}>
      <KeystoneNote />
      {kinds.map((id) => {
        const score = scores[id], eff = effective(id), p = parts[id], target = moraleTarget(p), side = sideEffect(id, eff);
        const money = times(satisfactionRevenueMultiplier(eff)), moves = Math.round(target) - Math.round(score);
        return (
          <InfoPop key={id} title={<Kind id={id} />} placement="left"
            className="grid grid-cols-[6rem_1fr_3rem_3rem] items-center gap-2 py-0.5 text-xs hover:bg-surface-2"
            trigger={<>
              <span className="truncate"><Kind id={id} /></span>
              <MoraleBar score={score} />
              <span className="whitespace-nowrap text-right tabular-nums">
                {moves !== 0 && <span aria-hidden className={twMerge("mr-1 text-[0.5rem]", moves > 0 ? "text-good" : "text-bad")}>{moves > 0 ? "▲" : "▼"}</span>}
                <b>{signed(score)}</b>
              </span>
              <span className="text-right tabular-nums text-fg-muted">{money}</span>
            </>}>
            <PopGroup label="Does">
              <PopRow label="Money" value={money} />
              <PopRow label={side.label} value={side.value} />
            </PopGroup>
            <PopGroup label="Made of">
              {MORALE_PARTS.filter((k) => k === "home" || Math.round(p[k]) !== 0).flatMap((k) => [
                <PopRow key={k} label={PART_NAME[k]} value={signed(p[k])} valueClass={tone(p[k])} />,
                ...(k === "events" ? eventRows(id).map((r, i) => (
                  <PopRow key={`${k}${i}`} indent label={<>{r.why}{r.until !== null && <span className="text-fg-faint"> · {formatDuration(r.until - Date.now())}</span>}</>}
                    value={signed(r.lean)} valueClass={tone(r.lean)} />
                )) : []),
              ])}
              <PopRow strong label="Heading for" value={signed(target)} />
            </PopGroup>
          </InfoPop>
        );
      })}
      {!kinds.length && <Empty opens="Hire an intern.">No one to be happy or unhappy yet.</Empty>}
    </Panel>
  );
}
