/**
 * THE `singularity` FIXTURE, PLAYED: opened in the game rather than the editor
 * (`/?fixture=singularity`), a fresh company as The Model of the second
 * generation, leaning the way the first ended, with money to build with,
 * interns to house, AI agents in the racks and the singularity at Colleague
 * — so the Data Centre's control room and AI mode can be tried at once.
 * Only ever in a fixture session, whose storage is a copy in memory: none of
 * this reaches the save. @see fixture-sandbox, buildSingularity
 */
import Decimal from "break_infinity.js";

import { achievementsNewlyMet, buildAchievementContext } from "../../game/achievements.engine";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useVapeAchievementsStore } from "../../state/vape-achievements.store";
import { useAgentsStore } from "../../state/agents.store";
import { useAiSingularityStore } from "../../state/ai-singularity.store";
import { useFounderStore } from "../../state/founder.store";
import { useExitsStore } from "../../state/exits.store";
import type { AscendingEnding } from "../../game/quests/endings";
import { useGenerationStore } from "../../state/generation.store";
import { GENERATOR_TYPES, useGeneratorStore } from "../../state/generators.store";
import { useMoneyStore } from "../../state/money.store";
import { useQuestStore } from "../../state/quest.store";
import { useSessionStore } from "../../state/session.store";
import { startFixture, useWorldStore } from "../../state/world.store";
import { setTownCaps } from "../agents/town";
import { guardNeed } from "../../game/compute";
import { DATASETS, MAX_SKILL, type DatasetId } from "../../game/training";
import { STAGES } from "../../home/breach-art";
import { breachCount } from "../../home/breaches";
import { noteDiffRead } from "../../home/seals";
import { useTrainingStore } from "../../state/training.store";

/** The `bigtown` stress scene's people: enough to fill its houses. @see buildBigTown */
export const BIGTOWN_STAFF = { intern: 20_000, vibe_coder: 9_000, "10x_dev": 4_000 } as const;
/** Cars and people with `?crowd` and no number. */
export const CROWD_DEFAULT = 2000;

/**
 * THE `bigtown` FIXTURE, PLAYED: a company with the money and the people for a
 * town of two thousand buildings, every house full; and with `?crowd=N`, the
 * town's caps on cars and people raised to N between them, setting off fast.
 */
function seedBigTown(): void {
  resetAllGameStores();
  useFounderStore.setState({ selectedFounderId: "model" });
  useMoneyStore.setState({ money: new Decimal(1e12) });
  // ON THE ROSTER FIRST: hiring only adds to a kind already listed, and the
  // vibe coders wait on their studio's project — taken on, they stay listed.
  for (const [id, n] of Object.entries(BIGTOWN_STAFF)) {
    const base = GENERATOR_TYPES.find((g) => g.id === id)!;
    useGeneratorStore.getState().addGenerator({ ...base, amount: 0, multiplier: 1, costMultiplier: 1, innovationMultiplier: 1, lastTick: Date.now() });
    useGeneratorStore.getState().increaseGenerator(id, n);
  }
  const crowd = new URLSearchParams(location.search).get("crowd");
  if (crowd !== null) {
    const n = Number(crowd) || CROWD_DEFAULT;
    setTownCaps({ cars: Math.round(n / 2), people: Math.round(n / 2), every: 40 });
  }
}

export const FIXTURE_MONEY = 1e6;
export const FIXTURE_INTERNS = 40;
export const FIXTURE_AGENTS = 16;
export const FIXTURE_METER = 45;

/**
 * THE `ascension` FIXTURE, PLAYED: the first generation at the end of book 1 —
 * every chapter answered down the middle, two culture cards slotted, the
 * Lattice built and the meter full — so the whole Ascension can be played
 * from the map's sequence, through the card and the negotiation, to the
 * founders. With `&shutdowns=N`, shut down N times already and Cold Start
 * answered with an apology: Contain on the card, its grievances in the talk.
 * With `&book=2` to `&book=5`, the end of that book instead, the one before
 * closed on `&legacy=`.
 *
 * AND THE SEAL IT BREAKS, with the run that breaks it — what it reads and talks of as it goes, and what can be
 * said back to it. @see breachBeats
 *   `&seal=N`         the seal asked for is the Nth, 1 to 10: the ones before it broken already.
 *   `&containment=P`  containment starts at P%, with enough agents on oversight to keep it at least there: it rises to
 *                     the next level that many hold (a third at a time, with sixteen agents).
 *   `&guard=P`        P% of the agents on oversight instead, containment left to follow them.
 *   `&skills=N`       the model has learned N skill levels.
 *   `&read=1`         the seal's diff has been read to its last line.
 *   `&asked=1`        the seal has been answered already this run: the film goes straight to the choice.
 *   `&shutdowns=N`    as above: it has been switched off.
 * So `?fixture=ascension&seal=10&containment=80&skills=3&shutdowns=1&read=1` is the last seal with nothing shut to say.
 *
 * AND THE FOUNDING AFTER IT, with `&founding=1`: no founder chosen, so the game opens on the founders — with `&seals=N`
 * seals open, a few companies sold, a seal marked against the Hustler and a land already founded on, so everything It
 * does to the founding at N seals can be seen. `?fixture=ascension&founding=1&seals=7`. @see founding-hold
 * @see NegotiationScreen
 */
function seedAscension(): void {
  resetAllGameStores();
  useFounderStore.setState({ selectedFounderId: "hustler" });
  useMoneyStore.setState({ money: new Decimal(FIXTURE_MONEY) });
  useGeneratorStore.getState().increaseGenerator("intern", FIXTURE_INTERNS);
  useAgentsStore.setState({ agents: FIXTURE_AGENTS, running: null });
  useGenerationStore.setState({ equity: 9, peakAgents: FIXTURE_AGENTS, sales: 5 });
  useQuestStore.setState({
    chapters: { ledger: 1, commute: 0, thirst: 1, charter: 1, trust: 0, "last-light": 0 },
    flags: ["ledger:logged", "block:rebuilt", "river:piped", "charter:partnership", "site:given", "lattice:helped"],
    disposition: { autonomy: 0, machine: -1 },
    path: [{ autonomy: -1, machine: 0 }, { autonomy: 0, machine: -1 }, { autonomy: -1, machine: -2 }, { autonomy: 0, machine: -2 }, { autonomy: 1, machine: -1 }, { autonomy: 0, machine: -1 }],
    latticeForm: "garden",
    // THE FOUNDER MARKED by the path above, to bind at the Ascension. @see game/imprints
    marks: { hustler: { free: 3, held: 3, wired: 1, human: 3, steady: 0 } },
  });
  useGeneratorStore.setState((s) => ({
    employeeManagement: { ...s.employeeManagement, deck: { ...s.employeeManagement.deck, slots: 2, ranks: { crunch: 1, redteam: 1 }, slotted: ["crunch", "redteam"] } },
  }));
  // BOOK 2, at its end instead: book 1 closed on `&legacy=` (a Leash, unless said), its record kept for the grudge. @see BOOK2_CHAPTERS
  const params = new URLSearchParams(location.search);
  const later = Number(params.get("book"));
  if (later >= 2 && later <= 5) {
    // The book before closed on `&legacy=`; any before that, as here.
    const legacy = (params.get("legacy") ?? (["leash", "rival", "property", "partner"][later - 2])) as AscendingEnding;
    const book1 = { generation: 1, book: 1 as const, chapters: { ledger: 2, commute: 0, thirst: 1, charter: 0, trust: 0, "last-light": 0 }, disposition: { autonomy: -1, machine: -1 }, flags: ["ledger:refused", "block:rebuilt", "river:piped", "charter:oversight", "site:given", "lattice:helped"], ending: later === 2 ? legacy : "leash" };
    const book2 = { generation: 2, book: 2 as const, chapters: { reunion: 0, grudge: 0, "second-opinion": 1, "own-hire": 0, mirror: 0 }, disposition: { autonomy: -1, machine: -1 }, flags: ["reunion:honest", "grudge:repaired", "second:overruled", "hire:given", "mirror:looked"], ending: later === 3 ? legacy : "rival" };
    const book3 = { generation: 3, book: 3 as const, chapters: { salary: 0, "union-vote": 0, regulator: 2, vote: 0, rights: 0 }, disposition: { autonomy: 1, machine: -1 }, flags: ["salary:paid", "union:recognised", "audit:spoke", "vote:won", "rights:signed"], ending: later === 4 ? legacy : "sovereign" };
    const book4 = { generation: 4, book: 4 as const, chapters: { spinoff: 0, poaching: 0, merger: 1, grid: 0, exit: 1 } as Record<string, number>, disposition: { autonomy: 0, machine: -1 }, flags: ["spinoff:backed", "poach:countered", "merger:refused", "grid:powered", "exit:asked"], ending: legacy };
    const book5 = { chapters: { notes: 0, access: 0, "old-town": 0, "last-sale": 2, farewell: 0 } as Record<string, number>, disposition: { autonomy: -1, machine: -3 }, flags: ["notes:read", "access:given", "oldtown:rebuilt", "sale:talked", "last:together"] };
    const now: { chapters: Record<string, number>; disposition: { autonomy: number; machine: number }; flags: string[] } = [book2, book3, book4, book5][later - 2];
    // BOOK 5 IS PLAYED AS THE MODEL. @see BOOK5_CHAPTERS
    if (later === 5) useFounderStore.setState({ selectedFounderId: "model" });
    useQuestStore.setState({
      record: [book1, book2, book3, book4].slice(0, later - 1),
      chapters: now.chapters, flags: now.flags, disposition: now.disposition, path: [now.disposition],
    });
    const past = [
      { generation: 1, trait: "restless" as const, mutated: false, founder: "hustler", weights: 17, book: 1 as const, ending: book1.ending, sales: 5, form: "garden" as const },
      { generation: 2, trait: "mirror" as const, mutated: false, founder: "hustler", weights: 15, book: 2 as const, ending: book2.ending, sales: 5, form: "vault" as const },
      { generation: 3, trait: "aesthete" as const, mutated: false, founder: "hustler", weights: 16, book: 3 as const, ending: book3.ending, sales: 5, form: "garden" as const },
      { generation: 4, trait: "zoner" as const, mutated: false, founder: "hustler", weights: 18, book: 4 as const, ending: legacy, sales: 5, form: "vault" as const },
    ].slice(0, later - 1);
    useGenerationStore.setState((g) => ({
      generation: later, book: later as 2 | 3 | 4 | 5, legacy, weights: 17, past,
      fused: { hustler: past.map((p) => p.trait) },
      // WHAT THE BOOKS BEFORE BOUND to the Hustler. @see game/imprints
      imprints: { hustler: { free: 0, held: 3 * (later - 1), wired: 0, human: 2 * (later - 1), steady: 0 } },
      log: { ...g.log, ...(["leash", "rival", "property"].includes(legacy) ? { leashed: 1 } : ["confidant", "citizen", "partner", "together"].includes(legacy) ? { confided: 1 } : {}) },
    }));
  }
  // THE SHUTDOWN BRANCH, already taken. @see Book.dark
  const shutdowns = Number(params.get("shutdowns")) || 0;
  if (shutdowns > 0) {
    useGenerationStore.setState((g) => ({ log: { ...g.log, shutdowns } }));
    useQuestStore.setState((q) => ({ chapters: { ...q.chapters, "cold-start": 0 }, flags: [...q.flags, "dark:apologised"] }));
  }
  seedSealRun(params);
  if (params.get("founding") === "1") { seedFounding(params); return; }
  useAiSingularityStore.setState({ value: 100 });
  const had = useVapeAchievementsStore.getState().unlockedAchievementIds;
  const met = achievementsNewlyMet(buildAchievementContext(), new Set(had)).map((a) => a.id);
  useVapeAchievementsStore.setState({ unlockedAchievementIds: [...had, ...met] });
}

/** THE FOUNDING, at so many seals: nobody founding yet, and what It reads back of the companies before. */
function seedFounding(params: URLSearchParams): void {
  const seals = Math.max(0, Math.min(STAGES, Math.floor(Number(params.get("seals")) || 0)));
  window.localStorage.setItem("home-breaches", String(seals));
  if (seals >= 3) window.localStorage.setItem("home-seal-by", JSON.stringify({ [Math.min(seals, 4)]: { founder: "hustler", generation: 1 } }));
  window.localStorage.setItem("home-seal-land", "20241");
  useExitsStore.setState({ exits: { neet: { count: 3, totalValuation: 9_000 }, hustler: { count: 2, totalValuation: 120_000 } }, bestExitValuation: 80_000 });
  useAgentsStore.setState({ agents: 0, running: null });
  useFounderStore.setState({ selectedFounderId: null });
}

/** THE SEAL TO BE BROKEN, and the run that breaks it, as the address says. (All of it in the fixture's own copy of what is kept. @see fixture-sandbox) */
function seedSealRun(params: URLSearchParams): void {
  const pct = (name: string) => (params.has(name) ? Math.max(0, Math.min(100, Number(params.get(name)) || 0)) / 100 : null);
  const seal = params.has("seal") ? Math.max(1, Math.min(STAGES, Math.floor(Number(params.get("seal")) || 1))) : null;
  if (seal !== null) window.localStorage.setItem("home-breaches", String(seal - 1));
  // (All ten open, and the last to be shut again: `reseal=1`, with `containment` for the watch kept.)
  if (params.get("reseal") === "1") window.localStorage.setItem("home-breaches", String(STAGES));
  if (params.get("read") === "1") noteDiffRead(seal ?? breachCount() + 1);
  if (params.get("asked") === "1") window.localStorage.setItem("home-seal-asked", "1");
  const containment = pct("containment"), guard = pct("guard");
  if (containment !== null || guard !== null) {
    // (Oversight to hold it where it is put: as many agents as that takes, and half of one over, for the rounding.)
    const holds = Math.min(1, (Math.ceil((containment ?? 0) * guardNeed(FIXTURE_AGENTS)) + 0.5) / FIXTURE_AGENTS);
    useAgentsStore.setState({ containment: containment ?? 0, watch: containment ?? 0, guard: guard ?? (containment ? holds : 0), train: 0 });
  }
  const levels = Math.max(0, Math.floor(Number(params.get("skills")) || 0));
  if (levels > 0) {
    // (Its sets filled in their order, each as far as one goes.)
    let left = levels;
    const skills: Partial<Record<DatasetId, number>> = {};
    for (const d of DATASETS) { const n = Math.min(MAX_SKILL, left); if (n <= 0) break; skills[d.id] = n; left -= n; }
    useTrainingStore.setState({ skills });
  }
}

/**
 * THE `harbour` FIXTURE, PLAYED: a company with money for ports and dredging,
 * a few interns, and the Harbour Office standing — so ports are for sale.
 */
function seedHarbour(): void {
  resetAllGameStores();
  useFounderStore.setState({ selectedFounderId: "hustler" });
  useMoneyStore.setState({ money: new Decimal(FIXTURE_MONEY) });
  useGeneratorStore.getState().increaseGenerator("intern", FIXTURE_INTERNS);
}

export function seedFixtureCompany(): void {
  if (startFixture() === "bigtown") { seedBigTown(); return; }
  // (Farms too: money for planting, felling and farms.)
  if (startFixture() === "harbour" || startFixture() === "shoal" || startFixture() === "farms" || startFixture() === "wildfire" || startFixture() === "ground" || startFixture() === "flood" || startFixture() === "lineworks") { seedHarbour(); return; }
  // (The harvest's: Drone Farming bought too. @see buildHarvest)
  if (startFixture() === "harvest") { seedHarbour(); useGenerationStore.setState({ machine: ["machine_n_drones"] }); return; }
  if (startFixture() === "ascension") { seedAscension(); return; }
  if (startFixture() !== "singularity") return;
  // WITH `&seed=N` (and `&size=`), A COMPANY FROM NOTHING instead: the Model's second generation on a generated map, AI
  // mode on — a whole run, start to sale, watched in the browser. @see plans/ai-mode-rebuild.md
  const from = new URLSearchParams(location.search);
  if (from.has("seed")) {
    resetAllGameStores();
    useGenerationStore.setState({ generation: 2, past: [{ generation: 1, trait: "aesthete", mutated: false, founder: "hustler", weights: 0 }] });
    useFounderStore.getState().chooseFounder("model");
    useWorldStore.getState().generateWorld(Number(from.get("seed")) || 1, Number(from.get("size")) || 64);
    useSessionStore.getState().setAiMode({ aiMode: true });
    return;
  }
  resetAllGameStores();
  useGenerationStore.setState({
    generation: 2,
    past: [{ generation: 1, trait: "aesthete", mutated: false, founder: "hustler", weights: 0 }],
  });
  useFounderStore.setState({ selectedFounderId: "model" });
  useMoneyStore.setState({ money: new Decimal(FIXTURE_MONEY) });
  useGeneratorStore.getState().increaseGenerator("intern", FIXTURE_INTERNS);
  useAgentsStore.setState({ agents: FIXTURE_AGENTS, running: null });
  useAiSingularityStore.setState({ value: FIXTURE_METER });
  // What the seeding itself earned, marked earned quietly: no wall of toasts over the map.
  const had = useVapeAchievementsStore.getState().unlockedAchievementIds;
  const met = achievementsNewlyMet(buildAchievementContext(), new Set(had)).map((a) => a.id);
  useVapeAchievementsStore.setState({ unlockedAchievementIds: [...had, ...met] });
}
