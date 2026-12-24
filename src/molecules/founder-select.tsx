import { lazy, Suspense, useEffect, useState } from "react";
import { FOUNDERS, IT_FOUNDER, founderOf, unlockProgress } from "../game/founders.catalog";
import { founderNote, itOnRoster } from "../game/founding-hold";
import { noteLand, sealsBy, sealUnder } from "../home/seals";
import { useSeals } from "./founding-its";
import { useCalendarStore } from "../state/calendar.store";
import { exitsMade, useExitsStore } from "../state/exits.store";
import { useFounderStore } from "../state/founder.store";
import { usePrestigeStore } from "../state/prestige.store";
import { Dialog } from "../ui/console";
import { FounderHero, FounderProfile, FounderTile } from "./founder-card";
import { HudButton, HudFigure } from "./founding-shell";
import { EquityFigure } from "./permanent-bonuses";
import { FoundingShell } from "./founding-shell";
import { TermSheetSelect } from "./term-sheet-select";
import { sponsorOf, stakeOffered } from "../game/sponsors";
import { forgetRerolls } from "../game/term-sheets";
import { useMoneyStore } from "../state/money.store";
import { formatCurrency } from "../utils/money-utils";
import { fusedInto } from "../game/fusion";
import { useGenerationStore } from "../state/generation.store";
import { ModelShop } from "./model-shop";
import { AscensionRecap } from "./ascension-recap";
import { Credits } from "./credits";
import { Lineage } from "./lineage";
import { SaleRecap } from "./sale-recap";
import { SkillTreeOverlay } from "./skill-tree/skill-tree-overlay";
import { useSessionStore } from "../state/session.store";
import { gpuForPixi } from "../world/render/use-gpu";
import { loadCompanyMap } from "../world/play/company-map-loader";

/**
 * STEP TWO of founding: choosing the land the company is founded on. In its
 * own chunk, with the map generator it runs. @see MapSetup
 */
const loadMapSetup = () => import("../world/play/map-setup");
const MapSetup = lazy(loadMapSetup);

/**
 * THE MAP, MADE READY WHILE FOUNDING: its chunk fetched and the GPU device
 * opened while the player picks, so the map draws as soon as the term sheet is
 * signed rather than starting to load then. @see loadCompanyMap, usePixiGpu
 */
const READY_AFTER_MS = 500;
function useMapMadeReady(): void {
  useEffect(() => {
    // (The next step's code, at once: fetched only when a founder was picked, it was found gone after a deploy.)
    loadMapSetup().catch(() => {});
    const id = window.setTimeout(() => {
      loadCompanyMap().catch(() => {});
      void gpuForPixi();
    }, READY_AFTER_MS);
    return () => window.clearTimeout(id);
  }, []);
}

// ─── main component ───────────────────────────────────────────────────────────

export const FounderSelect = () => {
  useMapMadeReady();
  const chooseFounder = useFounderStore((s) => s.chooseFounder);
  // BOOK 5 IS PLAYED AS THE MODEL: its only founder. @see BOOK5_CHAPTERS
  const asModel = useGenerationStore((s) => s.book) === 5;
  const [selected, setSelected] = useState<string | null>(asModel ? "model" : null);
  // THE CREDITS, once, after book 5's Ascension, before its recap. @see Credits
  const [credited, setCredited] = useState(false);
  // FOUNDING IS THREE STEPS: who, where, then on what terms. @see MapSetup, TermSheetSelect
  const [step, setStep] = useState<"founder" | "land" | "terms">("founder");
  // (A founding begun: no reroll paid for at an earlier one is carried into it. @see rerollsPaid)
  useEffect(() => forgetRerolls(), []);
  const [land, setLand] = useState<{ seed: number; params: Record<string, number> } | null>(null);
  const setMapChoice = useSessionStore((s) => s.setMapChoice);
  const setTermSheet = useSessionStore((s) => s.setTermSheet);
  const setTermStake = useSessionStore((s) => s.setTermStake);
  const announce = useGenerationStore((s) => s.announce);
  const generation = useGenerationStore((s) => s.generation);

  const equity = usePrestigeStore((s) => s.equity);
  const exits = usePrestigeStore((s) => s.exits);
  const founderExits = useExitsStore((s) => s.exits);
  // Founders open by companies sold, not by the Exits still held: spending one locks nobody out again.
  const sold = exitsMade(exits, founderExits);
  const bestExitValuation = useExitsStore((s) => s.bestExitValuation);
  const sale = useExitsStore((s) => s.sale);

  const [treeOpen, setTreeOpen] = useState(false);
  const [shopOpen, setShopOpen] = useState(false);
  const [lineageOpen, setLineageOpen] = useState(false);
  const past = useGenerationStore((s) => s.past.length);
  const weights = useGenerationStore((s) => s.weights);
  const showPrestige = exits > 0 || equity.gt(0);
  // (Enough for the tree's next node: a dot by its button.)
  const hasPoints = usePrestigeStore((s) => s.equity.gte(s.getNextCost()));
  // A founder fused with the AI is always playable; the Model, from the first Ascension. Run locally, everyone is.
  // IT, after them: on the roster from four seals, unreadable; chosen only with every seal open — run locally too. @see itOnRoster
  const broken = useSeals(), its = itOnRoster(broken), marks = sealsBy();
  const seven = FOUNDERS.filter((f) => !asModel || f.id === "model").map((f) => ({
    f, exits: founderExits[f.id]?.count ?? 0, progress: unlockProgress(f.unlockCondition, sold, bestExitValuation),
    unlocked: import.meta.env.DEV || !f.unlockCondition || f.unlockCondition.check(sold, bestExitValuation) || fusedInto(f.id).length > 0 || (f.id === "model" && generation > 1),
  }));
  const roster = (asModel || its === "hidden" ? seven : [...seven, { f: IT_FOUNDER, exits: founderExits.it?.count ?? 0, progress: [], unlocked: its === "open" }])
    .map((r) => {
      const seal = sealUnder(r.f.id, marks, broken);
      return { ...r, seal, note: founderNote({ id: r.f.id, seal }, broken) };
    });
  // (Someone is always shown: the first who can be chosen. One locked can be looked at, not founded with — but for It, which is not to be read.)
  const chosen = roster.find((r) => r.f.id === selected && (r.unlocked || r.f.id !== "it")) ?? roster.find((r) => r.unlocked) ?? null;
  const shown = chosen?.f.id ?? null, pick = chosen?.unlocked ? chosen.f.id : null;
  // WHAT IS HELD BETWEEN COMPANIES, in the HUD of all three steps.
  const held = <>
    {showPrestige && <EquityFigure />}
    {(generation > 1 || weights > 0) && <HudFigure label="Weights" value={formatCurrency(weights, { showDollarSign: false })} className="text-weights" />}
    {generation > 1 && <HudFigure label="Gen" value={generation} />}
  </>;

  if (step === "land" && pick) {
    return (
      <Suspense fallback={<div className="h-full w-full bg-surface-1" />}>
        <MapSetup
          founder={founderOf(pick)?.name ?? "you"} meta={held}
          onBack={() => setStep("founder")}
          onFound={(choice) => { setLand({ seed: choice.seed, params: { ...choice.params } }); setStep("terms"); }}
        />
      </Suspense>
    );
  }
  if (step === "terms" && pick && land) {
    return (
      <TermSheetSelect seed={land.seed} founder={founderOf(pick)?.name ?? "The founder"} meta={held} onBack={() => setStep("land")}
        onSign={(id) => {
          const sponsor = sponsorOf(id)!;
          // The land first, so the company's map is made from it when it mounts.
          setMapChoice(land);
          // (And kept, for It to name at the next founding. @see lastLand)
          noteLand(land.seed);
          setTermSheet(id);
          // Their stake as offered: a sweetener halves it. @see stakeOffered
          setTermStake(stakeOffered(sponsor));
          // A SWEETENER is spent on the deal it sweetened. @see SWEETENER
          useExitsStore.getState().setSweetener(false);
          // (And the last sale's recap, if it was never put away, is not for the next founding.)
          useExitsStore.getState().setSale(null);
          // Announced; a new company is under way.
          useGenerationStore.setState({ announce: null });
          chooseFounder(pick);
          // THE YEAR from its first day, however long the founding took. @see useCalendarStore.begin
          useCalendarStore.getState().newCompany();
          // THEIR CHEQUE, wired in at signing, on top of the founder's own cash. @see game/sponsors
          if (sponsor.cash > 0) useMoneyStore.getState().increaseMoney(sponsor.cash);
        }} />
    );
  }

  return (
    <FoundingShell
      step="founder"
      title="Choose a founder"
      next={{ label: pick || !chosen ? "Continue →" : `Locked: ${chosen.f.unlockCondition?.label}`, disabled: pick == null, onClick: () => pick && setStep("land") }}
      meta={held}
      foot={<>
        {showPrestige && (
          <HudButton onClick={() => setTreeOpen(true)}>
            Skill tree{hasPoints && <span aria-label="Equity to spend" className="inline-block size-1.5 rounded-full bg-warn" />}
          </HudButton>
        )}
        {(generation > 1 || weights > 0) && <HudButton tone="ai" onClick={() => setShopOpen(true)}>Machine</HudButton>}
        {past > 0 && <HudButton onClick={() => setLineageOpen(true)}>Lineage</HudButton>}
      </>}
    >
      {treeOpen && <SkillTreeOverlay onClose={() => setTreeOpen(false)} />}
      {shopOpen && (
        // THE MACHINE, between companies: Weights spent before the next run. @see ModelShop
        <Dialog title="The Machine" kicker="Weights" tone="ai" wide="xl" onClose={() => setShopOpen(false)}>
          <div className="max-h-[78vh] overflow-y-auto">
            <ModelShop />
          </div>
        </Dialog>
      )}

      {/* THE ASCENSION JUST MADE, recapped once; the lineage, any time. @see ascend */}
      {announce && announce.book === 5 && !credited && <Credits gone={announce} onDone={() => setCredited(true)} />}
      {announce && (announce.book !== 5 || credited) && <AscensionRecap gone={announce} onLineage={() => setLineageOpen(true)} onMachine={() => { useGenerationStore.setState({ announce: null }); setShopOpen(true); }} onDone={() => useGenerationStore.setState({ announce: null })} />}
      {/* THE SALE JUST MADE, once: what was banked, and where it is spent. @see SaleRecap */}
      {sale && !announce && !treeOpen && <SaleRecap sale={sale} exits={sold} onSpend={() => { useExitsStore.getState().setSale(null); setTreeOpen(true); }} onDone={() => useExitsStore.getState().setSale(null)} />}
      {lineageOpen && <Lineage onClose={() => setLineageOpen(false)} />}

      {/* THE ROSTER; the one chosen at the centre; their profile beside. */}
      <div className="my-auto grid w-full min-w-0 items-center gap-8 pb-[6vh] lg:grid-cols-[17rem_1fr_22rem] xl:grid-cols-[19rem_1fr_26rem]">
        <ul role="listbox" aria-label="Founders" className="flex flex-col gap-2 max-lg:-mx-4 max-lg:snap-x max-lg:flex-row max-lg:overflow-x-auto max-lg:px-4 max-lg:pb-2 max-lg:[&>li]:w-56 max-lg:[&>li]:shrink-0 max-lg:[&>li]:snap-start">
          {roster.map((r, i) => (
            <FounderTile key={r.f.id} founder={r.f} index={i} exits={r.exits} progress={r.progress} unlocked={r.unlocked} selected={r.f.id === shown} onSelect={() => setSelected(r.f.id)} broken={broken} note={r.note} seal={r.seal} />
          ))}
        </ul>
        {chosen && <FounderHero key={`h-${chosen.f.id}`} founder={chosen.f} exits={chosen.exits} broken={broken} />}
        {chosen && <FounderProfile key={`p-${chosen.f.id}`} founder={chosen.f} exits={chosen.exits} broken={broken} seal={chosen.seal} />}
      </div>
    </FoundingShell>
  );
};
