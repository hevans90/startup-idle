import { afterEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { setHousingReader } from "../../game/housing";
import { emptyLog } from "../../state/generation.store";
import { traitScores } from "../../game/traits";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useMoneyStore } from "../../state/money.store";
import { useSessionStore } from "../../state/session.store";
import { grantInheritance } from "../../game/machine";
import { useWorldStore } from "../../state/world.store";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, setHeight, structureAt } from "../grid";
import { resetCooling, stepCooling, tankFor } from "../projects/cooling";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { SCAN_SECONDS, TEMPER_SECONDS, WARN_MS, announce, answerCounter, counterSays, createAiRunner, getAiRunner, refuseTakeover, stepAi, takenBoxes, vetoAt, warnMs } from "./ai-runner";
import { resetRunStores } from "../../simulation/reset-game-stores";
import { COUNTER_SHARE, COUNTER_WAIT, useCounterStore } from "../../state/counter.store";
import { useGenerationStore } from "../../state/generation.store";
import { useTrainingStore } from "../../state/training.store";
import { FULL_ENOUGH, INTERVAL, chooseAction, coolingState, perform, resetPlanner, takenAt, takeoverCandidate, type AiAction } from "./planner";
import { useGeneratorStore } from "../../state/generators.store";
import { buildCost } from "../../game/build-cost";
import { ROGUE_TAKE_S } from "../../game/natures";

/** Water down column 1, a road along row 12, a Data Centre north of it; `more` placed too. */
function town(more: [string, number, number][] = []) {
  const g = createGrid(30, 16);
  fillTerrain(g, 1);
  for (let y = 0; y < 16; y++) { setHeight(g, 1, y, -2); g.pool[idx(g, 1, y)] = 5; }
  for (let x = 4; x < 28; x++) g.paved[idx(g, x, 12)] = 1;
  const h = createHistory();
  commit(g, h, placeCommand(g, { ...structureDef("datacentre")!, placement: undefined }, 12, 9)!);
  for (const [def, x, y] of more) commit(g, h, placeCommand(g, { ...structureDef(def)!, placement: undefined }, x, y)!);
  useWorldStore.getState().loadGrid(g, [null]);
  useWorldStore.setState({ playing: true });
  useMoneyStore.setState({ money: new Decimal(1e12) });
  unhouse = setHousingReader(() => ({ intern: 0, vibe_coder: 0, "10x_dev": 0 }));
  return useWorldStore.getState().grid;
}
let unhouse = () => {};
let seed = 7;
const rand = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32);
const at = (g: ReturnType<typeof town>, x: number, y: number) => g.structures.get(structureAt(g, x, y))!;

/** The income as the store works it out: a test that says what it is must not say it for the next file. */
const incomeAsItIs = useGeneratorStore.getState().getMoneyPerSecond;
const earning = (n: number) => useGeneratorStore.setState({ getMoneyPerSecond: () => n } as never);

afterEach(() => {
  unhouse();
  resetCooling();
  useWorldStore.setState({ playing: false });
  useGeneratorStore.setState({ getMoneyPerSecond: incomeAsItIs });
  resetPlanner();
  resetAllGameStores();
});

describe("a takeover puts something up", () => {
  test("an office with its road to the south is not pulled down for nothing", () => {
    // The office on rows 10 and 11, the street on row 12: no road beside its top-left corner.
    town([["office-intern", 18, 10]]);
    expect(perform({ kind: "convert", at: { x: 18, y: 10 }, into: "gpu-farm", why: "" })).toBe(true);
    const g = useWorldStore.getState().grid;
    const there = [...g.structures.values()].filter((s) => s.x >= 18 && s.x <= 19 && s.y >= 10 && s.y <= 11).map((s) => s.def);
    expect(there.length).toBe(1);
    expect(["gpu-farm", "ai-node"]).toContain(there[0]);
  });

  test("and what went up on another tile of the old footprint is its own: noted where it stands, outlined, not the player's to pull down", () => {
    town([["office-intern", 18, 10]]);
    const r = createAiRunner();
    r.jobs.push({ action: { kind: "convert", at: { x: 18, y: 10 }, into: "gpu-farm", why: "Taken." }, from: { x: 13, y: 10 }, to: { x: 18, y: 10 }, t: 0, fly: 0 });
    stepAi(r, useWorldStore.getState().grid, { stage: "manager", running: 0, agents: 0 }, SCAN_SECONDS, 1000);
    const g = useWorldStore.getState().grid;
    const put = [...g.structures.values()].find((s) => s.def === "gpu-farm" || s.def === "ai-node")!;
    // The road is to the south: not on the old corner.
    expect({ x: put.x, y: put.y }).not.toEqual({ x: 18, y: 10 });
    expect(useSessionStore.getState().aiTaken).toEqual([{ x: put.x, y: put.y }]);
    expect(takenAt(put)).toBe(true);
    expect(takenBoxes(g)).toEqual([{ x: put.x, y: put.y, w: put.w, h: put.h }]);
    useWorldStore.getState().setTool("demolish");
    useWorldStore.getState().commitStructure({ x: put.x, y: put.y });
    expect(structureAt(useWorldStore.getState().grid, put.x, put.y)).toBe(put.id);
    expect(useWorldStore.getState().notice?.text).toBe("It is the AI's");
  });
});

describe("a new company", () => {
  test("has none of the last one's drones, marks, clocks or log", () => {
    const r = getAiRunner();
    const take = { kind: "convert" as const, at: { x: 14, y: 13 }, into: "ai-node", why: "" };
    Object.assign(r, { clock: 19, memoIn: 40, lastAt: 5, swarm: { build: 50, take: 50 } });
    r.jobs.push({ action: { kind: "lift", at: { x: 6, y: 12 }, why: "" }, from: { x: 13, y: 10 }, to: { x: 6, y: 12 }, t: 0, fly: 1 });
    r.pending.push({ action: take, def: "kit:intern.t0", until: WARN_MS });
    r.log.push({ text: "The last company's memo.", at: 0 });
    r.landed.push({ x: 1, y: 1 });
    r.said.push("Said.");
    resetRunStores();
    // The one runner still, for whoever holds it.
    expect(getAiRunner()).toBe(r);
    expect(r).toEqual(createAiRunner());
  });
});

describe("a drone flown for the look of it", () => {
  test("lands with nothing to say: no empty line in the log", () => {
    const g = town();
    const r = createAiRunner();
    r.log.push({ text: "I have built myself a small node.", at: 0 });
    r.jobs.push({ action: { kind: "deferred", at: { x: 8, y: 13 }, why: "", run: () => true }, from: { x: 13, y: 10 }, to: { x: 8, y: 13 }, t: 0, fly: 0 });
    stepAi(r, g, { stage: "tool", running: 0, agents: 0 }, SCAN_SECONDS, 1000);
    expect(r.jobs.length).toBe(0);
    expect(r.log.map((m) => m.text)).toEqual(["I have built myself a small node."]);
  });
});

describe("the AI cools before it builds", () => {
  test("short of water, its first job is a pipe; and no new drinker till every tank is nearly full", () => {
    const g = town([["rack", 16, 10]]);
    const dc = [...g.structures.values()].find((s) => s.def === "datacentre")!;
    stepCooling(g, 4, false, 1);
    const tank = tankFor(dc.id)!;
    Object.assign(tank, { level: 0, share: 0 });
    expect(coolingState(g)).toBe("short");
    expect(chooseAction(g, "manager", rand)?.kind).toBe("pipe");
    // Met, but its tank low: nothing that drinks.
    Object.assign(tank, { share: 1, level: 0 });
    expect(coolingState(g)).toBe("ok");
    const drinks = (a: AiAction | null) => a?.kind === "place" && ["ai-node", "gpu-farm", "compute-spire"].includes(a.def);
    for (let k = 0; k < 40; k++) expect(drinks(chooseAction(g, "manager", rand))).toBe(false);
    // Nearly full: water to spare.
    Object.assign(tank, { level: FULL_ENOUGH * tank.capacity });
    expect(coolingState(g)).toBe("full");
    expect(chooseAction(g, "manager", rand, drinks)).not.toBeNull();
  });
});

describe("what it takes over", () => {
  test("a house: an empty one before a lived-in one", () => {
    const g = town([["kit:intern.t0", 10, 13], ["kit:intern.t0", 14, 13]]);
    at(g, 10, 13).residents = 1;
    at(g, 14, 13).residents = 0;
    // Growing the town, it never converts a house. @see FOCUS_WEIGHT
    useSessionStore.getState().setAiFocus("machine");
    const a = chooseAction(g, "manager", rand, (x) => x.kind === "convert" && x.into === "ai-node");
    expect(a && a.kind === "convert" ? a.at : null).toEqual({ x: 14, y: 13 });
  });

  test("inherited, it takes nothing till the Overseer", () => {
    const g = town([["kit:intern.t0", 14, 13]]);
    at(g, 14, 13).residents = 0;
    useSessionStore.getState().setAiFocus("machine");
    grantInheritance();
    const take = (x: AiAction) => x.kind === "convert";
    expect(chooseAction(g, "manager", rand, take)).toBeNull();
    expect(chooseAction(g, "overseer", rand, take)).not.toBeNull();
  });

  test("never a service: the town's own", () => {
    const g = town([["kit:intern.t0", 6, 13], ["kit:intern.t0", 7, 13], ["cafe", 5, 11], ["cafe", 20, 11]]);
    const a = chooseAction(g, "manager", rand, (x) => x.kind === "convert" && x.into === "gpu-farm");
    expect(a).toBeNull();
  });

  test("announced a minute ahead, and done then — unless the building has changed", () => {
    const g = town([["kit:intern.t0", 14, 13], ["kit:intern.t0", 16, 13]]);
    const r = createAiRunner();
    const take = (x: number) => ({ action: { kind: "convert" as const, at: { x, y: 13 }, into: "ai-node", why: "" }, def: "kit:intern.t0", until: WARN_MS });
    r.pending.push(take(14), { ...take(16), def: "cafe" });
    // On a focus that takes houses: on one that does not, what is announced is put aside. @see FOCUS_WEIGHT
    useSessionStore.getState().setAiFocus("machine");
    const now = { stage: "manager" as const, running: 0, agents: 0 };
    stepAi(r, g, now, 0, WARN_MS - 1);
    expect(r.jobs.length).toBe(0);
    stepAi(r, g, now, 0, WARN_MS);
    expect(r.pending.length).toBe(0);
    expect(r.jobs.map((j) => j.to)).toEqual([{ x: 14, y: 13 }]);
  });
});

describe("a refusal", () => {
  test("calls off a drone's job where it lands or where it is, and a takeover announced, on any tile of it; never AI mode's", () => {
    const g = town([["cafe", 20, 11]]);
    const r = createAiRunner();
    const lot: AiAction = { kind: "place", def: "kit:intern.t0", at: { x: 6, y: 13 }, why: "" };
    r.jobs.push({ action: lot, from: { x: 13, y: 10 }, to: lot.at, t: 0, fly: 7 });
    r.jobs.push({ action: { kind: "deferred", at: { x: 8, y: 13 }, why: "", run: () => true }, from: { x: 13, y: 10 }, to: { x: 8, y: 13 }, t: 0, fly: 5 });
    r.pending.push({ action: { kind: "convert", at: { x: 20, y: 11 }, into: "gpu-farm", why: "" }, def: "cafe", until: WARN_MS });
    // Peeking changes nothing.
    expect(vetoAt(r, g, 21, 11, true)?.kind).toBe("convert");
    expect(r.pending.length).toBe(1);
    expect(vetoAt(r, g, 21, 11)?.kind).toBe("convert");
    expect(r.pending.length).toBe(0);
    expect(vetoAt(r, g, 8, 13)).toBeNull();
    // The drone, still at the Data Centre.
    expect(vetoAt(r, g, 13, 10)).toBe(lot);
    expect(r.jobs.map((j) => j.action.kind)).toEqual(["deferred"]);
  });

  test("a tool in hand, only on what is marked: not beside a job, nor under its drone", () => {
    const g = town([["cafe", 20, 11]]);
    const r = createAiRunner();
    const lot: AiAction = { kind: "place", def: "kit:intern.t0", at: { x: 6, y: 13 }, why: "" };
    r.jobs.push({ action: lot, from: { x: 13, y: 10 }, to: lot.at, t: 0, fly: 7 });
    r.pending.push({ action: { kind: "convert", at: { x: 20, y: 11 }, into: "gpu-farm", why: "" }, def: "cafe", until: WARN_MS });
    expect(vetoAt(r, g, 13, 10, true, true)).toBeNull(); expect(vetoAt(r, g, 5, 13, true, true)).toBeNull();
    expect(vetoAt(r, g, 5, 13, true)).toBe(lot);
    expect(vetoAt(r, g, 6, 13, true, true)).toBe(lot); expect(vetoAt(r, g, 21, 11, true, true)?.kind).toBe("convert");
  });

  test("leans the AI resentful, and a little patient", () => {
    const calm = traitScores(emptyLog()), refused = traitScores({ ...emptyLog(), vetoes: 4 });
    expect(refused.resentful - calm.resentful).toBeGreaterThan(refused.patient - calm.patient);
    expect(refused.patient).toBeGreaterThan(calm.patient);
  });
});

describe("what it announced, its stage fallen", () => {
  test("a takeover announced at the Manager is put aside once it is back below where it takes", () => {
    const g = town([["kit:intern.t0", 16, 13]]);
    const r = createAiRunner();
    const office = at(g, 16, 13);
    r.pending.push({ action: { kind: "convert", at: { x: office.x, y: office.y }, into: "gpu-farm", why: "" }, def: office.def, until: 0 });
    stepAi(r, g, { stage: "assistant", running: 4, agents: 4 }, 0.1, 10_000, rand);
    expect(r.pending.length).toBe(0);
    expect(r.jobs.length).toBe(0);
    expect(r.said).toContain("I have put that one aside.");
    expect(at(g, 16, 13).def).toBe(office.def);
  });
});

describe("what is already its own to take", () => {
  const house = { kind: "convert" as const, at: { x: 14, y: 13 }, into: "ai-node", why: "" };

  test("a kind barred is passed over for the next, never saved for", () => {
    const g = town([["kit:intern.t0", 14, 13]]);
    at(g, 14, 13).residents = 0;
    useSessionStore.getState().setAiFocus("machine");
    // An income, so a wallet that could fill: what the money cannot settle is not waited on. @see savingFor
    earning(1e6);
    for (let k = 0; k < 60; k++) {
      const a = chooseAction(g, "manager", rand, (x) => x.kind !== "convert", (x) => x.kind === "convert");
      expect(a).not.toBeNull();
      expect(a?.kind).not.toBe("convert");
    }
  });

  test("a building with its drone on the way is not announced again", () => {
    // A recursive AI, which reaches for a takeover often, and a house by its Data Centre, which is all it takes.
    useGenerationStore.setState({ past: [{ generation: 1, trait: "hivemind", founder: "neet", weights: 0 } as never] });
    const g = town([["kit:intern.t0", 13, 13]]);
    at(g, 13, 13).residents = 0;
    useSessionStore.getState().setAiFocus("machine");
    earning(1e6);
    useSessionStore.setState({ aiWallet: 1e9 });
    const r = createAiRunner();
    const flight = { action: { ...house, at: { x: 13, y: 13 } }, from: { x: 13, y: 10 }, to: { x: 13, y: 13 }, t: 0, fly: 1e6 };
    for (let k = 0; k < 80; k++) {
      // Its turn come round, each time, with only that drone out.
      r.jobs = [flight];
      r.clock = INTERVAL.manager!;
      stepAi(r, g, { stage: "manager", running: 4, agents: 4 }, 0, 1000, rand);
      expect(r.pending.length).toBe(0);
    }
  });

  test("announced, it is put aside when the focus is changed to one that takes no such thing", () => {
    const g = town([["kit:intern.t0", 14, 13]]);
    useSessionStore.getState().setAiFocus("machine");
    const r = createAiRunner();
    r.pending.push({ action: house, def: "kit:intern.t0", until: WARN_MS });
    const now = { stage: "manager" as const, running: 0, agents: 0 };
    stepAi(r, g, now, 0, WARN_MS - 1);
    expect(r.pending.length).toBe(1);
    useSessionStore.getState().setAiFocus("people");
    stepAi(r, g, now, 0, WARN_MS);
    expect(r.pending.length).toBe(0);
    expect(r.jobs.length).toBe(0);
    expect(r.said).toContain("I have put that one aside.");
    expect(at(g, 14, 13).def).toBe("kit:intern.t0");
  });

  test("the Rogue's and the Swarm's go ahead whatever the focus, and they mark on a focus that takes nothing", () => {
    for (const id of ["rogue", "swarm"] as const) {
      const g = town([["kit:intern.t0", 14, 13]]);
      at(g, 14, 13).residents = 0;
      useGenerationStore.setState({ nature: { id, level: 1 } } as never);
      useSessionStore.getState().setAiFocus("people");
      const r = createAiRunner();
      r.pending.push({ action: house, def: "kit:intern.t0", until: WARN_MS });
      const now = { stage: "manager" as const, running: 0, agents: 4 };
      stepAi(r, g, now, 0, WARN_MS);
      expect(r.said).not.toContain("I have put that one aside.");
      expect(r.jobs.map((j) => j.action)).toEqual([house]);
      // And its nature's clock marks one, on "Serve the people" and on "Hands off".
      for (const focus of ["people", "hands-off"] as const) {
        useSessionStore.getState().setAiFocus(focus);
        const m = createAiRunner();
        stepAi(m, g, now, 1e6, 1000, rand);
        expect(m.pending.map((p) => p.action.at)).toEqual([{ x: 14, y: 13 }]);
      }
      // (A counter's other offer still goes by the focus.)
      expect(takeoverCandidate(g, "manager", rand)).toBeNull();
      resetAllGameStores();
    }
  });

  test("the Rogue is not refused by a click, announced or with its drone out; another's is, either way", () => {
    const g = town([["kit:intern.t0", 14, 13]]);
    const lot: AiAction = { kind: "place", def: "kit:intern.t0", at: { x: 6, y: 13 }, why: "" };
    const out = () => {
      const r = createAiRunner();
      r.jobs.push({ action: house, from: { x: 13, y: 10 }, to: house.at, t: 0, fly: 7 }, { action: lot, from: { x: 13, y: 10 }, to: lot.at, t: 0, fly: 7 });
      return r;
    };
    expect(vetoAt(out(), g, 14, 13)).toBe(house);
    useGenerationStore.setState({ nature: { id: "rogue", level: 1 } } as never);
    const r = out();
    expect(vetoAt(r, g, 14, 13, true)).toBeNull();
    expect(vetoAt(r, g, 14, 13)).toBeNull();
    expect(r.jobs.length).toBe(2);
    // What is not a takeover is called off as ever.
    expect(vetoAt(r, g, 6, 13)).toBe(lot);
  });

  test("nor by the Rogue's own clock; and a takeover costs nothing, so an empty wallet marks as a full one does", () => {
    const g = town([["office-intern", 18, 10]]);
    expect(buildCost("gpu-farm")!.toNumber()).toBe(0);
    useSessionStore.getState().setAiFocus("machine");
    useGenerationStore.setState({ nature: { id: "rogue", level: 1 } } as never);
    useSessionStore.setState({ aiWallet: 0 });
    const r = createAiRunner();
    // Nobody running: its own turn never comes round, only its nature's clock.
    const now = { stage: "manager" as const, running: 0, agents: 4 };
    stepAi(r, g, now, ROGUE_TAKE_S, 1000, rand);
    expect(r.pending.map((p) => p.action.at)).toEqual([{ x: 18, y: 10 }]);
    // Its warning over and its drone out, the mark comes round again: not made twice.
    r.jobs = [{ action: r.pending[0].action, from: { x: 13, y: 10 }, to: { x: 18, y: 10 }, t: 0, fly: 1e6 }];
    r.pending = [];
    stepAi(r, g, now, ROGUE_TAKE_S, 2000, rand);
    expect(r.pending.length).toBe(0);
  });
});

describe("what it saves for", () => {
  test("trained on the money, a kind to save for does not throw away a job it can pay for from a kind it reaches for more", () => {
    const g = town();
    useSessionStore.getState().setAiFocus("machine");
    useTrainingStore.setState({ skills: { money: 2 } });
    earning(1e9);
    const node = (x: AiAction) => x.kind === "place" && x.def === "ai-node";
    // The Colleague's kinds on this focus, weighed in order: a node, a farm, a pipe. Then whatever is drawn.
    const drawn = (...first: number[]) => { const xs = [...first]; return () => xs.shift() ?? 0.5; };
    const a = chooseAction(g, "colleague", drawn(0.9, 0.1, 0.1), node);
    expect(a && node(a)).toBe(true);
    // The farm reached for more: it is saved for, as ever.
    expect(chooseAction(g, "colleague", drawn(0.1, 0.9, 0.1), node)).toBeNull();
  });

  test("a main no full wallet could pay for is not saved for: it goes on to what it can do", () => {
    const g = town([["rack", 16, 10], ["kit:intern.t0", 14, 13]]);
    const dc = [...g.structures.values()].find((s) => s.def === "datacentre")!;
    stepCooling(g, 4, false, 1);
    Object.assign(tankFor(dc.id)!, { level: 0, share: 0 });
    expect(coolingState(g)).toBe("short");
    const notThePipe = (x: AiAction) => x.kind !== "pipe";
    // A wallet that could hold its price: saved for, and nothing else meanwhile.
    earning(1e9);
    for (let k = 0; k < 20; k++) expect(chooseAction(g, "manager", rand, notThePipe)).toBeNull();
    // No income, so a wallet that holds nothing: never.
    earning(0);
    let did = 0;
    for (let k = 0; k < 40; k++) if (chooseAction(g, "manager", rand, notThePipe)) did++;
    expect(did).toBeGreaterThan(0);
  });
});

describe("a refusal sticks, and it counters", () => {
  test("a house refused is never announced again; the next one is", () => {
    const g = town([["kit:intern.t0", 14, 13], ["kit:intern.t0", 16, 13]]);
    // On a focus that takes houses: a new game's own takes none. @see FOCUS_WEIGHT
    useSessionStore.getState().setAiFocus("machine");
    const first = chooseAction(g, "manager", rand, (x) => x.kind === "convert");
    expect(first?.kind).toBe("convert");
    useSessionStore.setState({ aiRefused: [(first as Extract<AiAction, { kind: "convert" }>).at] });
    for (let k = 0; k < 200; k++) {
      const a = chooseAction(g, "manager", rand, (x) => x.kind === "convert");
      if (a?.kind === "convert") expect(a.at).not.toEqual((first as Extract<AiAction, { kind: "convert" }>).at);
    }
  });

  test("the counter offers the other, and each answer does its thing; unanswered is neither", () => {
    const g = town([["kit:intern.t0", 14, 13], ["kit:intern.t0", 16, 13]]);
    const r = createAiRunner();
    // On a focus that takes houses: a new game's own takes none. @see FOCUS_WEIGHT
    useSessionStore.getState().setAiFocus("machine");
    const a = chooseAction(g, "manager", rand, (x) => x.kind === "convert") as Extract<AiAction, { kind: "convert" }>;
    refuseTakeover(r, g, a, "manager", rand);
    const open = useCounterStore.getState().open!;
    expect(open.refused).toEqual(a.at);
    expect(open.alt?.at).not.toEqual(a.at);
    expect(answerCounter(r, "take", 5)).toBe("Agreed. That one, then.");
    expect(r.pending.map((p) => p.action.at)).toEqual([open.alt!.at]);
    expect(useCounterStore.getState().open).toBeNull();

    const share = useSessionStore.getState().aiShare;
    useCounterStore.getState().raise(a.at, null);
    answerCounter(r, "allowance", 5);
    expect(useSessionStore.getState().aiShare).toBeCloseTo(share + COUNTER_SHARE);

    const vetoes = useGenerationStore.getState().log.vetoes;
    useCounterStore.getState().raise(a.at, null);
    expect(useCounterStore.getState().step(COUNTER_WAIT - 1)).toBe(false);
    expect(useCounterStore.getState().step(1)).toBe(true);
    answerCounter(r, "neither", 5);
    expect(useGenerationStore.getState().log.vetoes).toBe(vetoes + 1);
  });

  test("what it took is not the player's to pull down", () => {
    const g = town([["kit:intern.t0", 14, 13]]);
    useSessionStore.setState({ aiTaken: [{ x: 14, y: 13 }] });
    const before = at(g, 14, 13).id;
    useWorldStore.getState().setTool("demolish");
    useWorldStore.getState().commitStructure({ x: 14, y: 13 });
    expect(structureAt(useWorldStore.getState().grid, 14, 13)).toBe(before);
    expect(useWorldStore.getState().notice?.text).toBe("It is the AI's");
  });
});

describe("bolder from the Overseer, and it rehouses", () => {
  test("a lived-in house is taken only from the Overseer, and only with beds to spare for its people", () => {
    const g = town([["kit:intern.t0", 14, 13]]);
    at(g, 14, 13).residents = 3;
    // On a focus that takes houses: a new game's own takes none. @see FOCUS_WEIGHT
    useSessionStore.getState().setAiFocus("machine");
    const take = (stage: "manager" | "overseer") => chooseAction(g, stage, rand, (x) => x.kind === "convert" && x.into === "ai-node");
    // No beds to spare: nothing, at either stage.
    expect(take("overseer")).toBeNull();
    unhouse();
    unhouse = setHousingReader(() => ({ intern: 100, vibe_coder: 0, "10x_dev": 0 }));
    expect(take("manager")).toBeNull();
    const a = take("overseer");
    expect(a?.kind).toBe("convert");
    expect(a?.why).toBe("The house is a node now. Its people have moved to spare beds.");
    // Trained on the people, never one anyone lives in.
    useTrainingStore.setState({ skills: { people: 1 } });
    expect(take("overseer")).toBeNull();
  });
});

describe("its family is how it takes over", () => {
  /** The AI this book: the last generation's trait, carried. @see aiTraitNow */
  const raised = (trait: string, legacy: string | null = null) =>
    useGenerationStore.setState({ past: [{ generation: 1, trait, founder: "neet", weights: 0 } as never], legacy: legacy as never });
  /** Beds to spare: without them a house with anyone in it is left. @see sparesFor */
  const beds = () => { unhouse(); unhouse = setHousingReader(() => ({ intern: 100, vibe_coder: 0, "10x_dev": 0 })); };
  /** What it would take next, on a focus that takes. @see takeoverCandidate */
  const take = (g: ReturnType<typeof town>, stage: "manager" | "overseer" = "manager") => {
    useSessionStore.getState().setAiFocus("machine");
    return takeoverCandidate(g, stage, rand);
  };

  test("an elemental takes the house nearest the water first", () => {
    raised("hydrophile");
    const g = town([["kit:intern.t0", 20, 13], ["kit:intern.t0", 5, 13]]);
    // The far one emptier: what any other AI would take first.
    at(g, 5, 13).residents = 1;
    beds();
    raised("aesthete");
    const plain = take(g);
    expect(plain && plain.kind === "convert" ? plain.at : null).toEqual({ x: 20, y: 13 });
    raised("hydrophile");
    const a = take(g);
    expect(a && a.kind === "convert" ? a.at : null).toEqual({ x: 5, y: 13 });
  });

  test("a recursive takes only what stands next to its own", () => {
    raised("hivemind");
    const far = town([["kit:intern.t0", 22, 13]]);
    expect(take(far)).toBeNull();
    resetAllGameStores(); unhouse(); raised("hivemind");
    const near = town([["kit:intern.t0", 22, 13], ["kit:intern.t0", 13, 13]]);
    at(near, 13, 13).residents = 1;
    beds();
    const a = take(near);
    expect(a && a.kind === "convert" ? a.at : null).toEqual({ x: 13, y: 13 });
  });

  test("a planner takes a frontage at a time: next to what it took first", () => {
    raised("aesthete");
    const g = town([["kit:intern.t0", 10, 13], ["kit:intern.t0", 14, 13], ["ai-node", 15, 13]]);
    at(g, 10, 13).residents = 0;
    at(g, 14, 13).residents = 1;
    beds();
    // Nothing taken yet: the emptier house, as ever.
    const first = take(g);
    expect(first && first.kind === "convert" ? first.at : null).toEqual({ x: 10, y: 13 });
    // The node beside the other one is one it took: that frontage first.
    useSessionStore.setState({ aiTaken: [{ x: 15, y: 13 }] });
    const a = take(g);
    expect(a && a.kind === "convert" ? a.at : null).toEqual({ x: 14, y: 13 });
  });

  test("a shepherd never takes a lived-in house, even from the Overseer with beds to spare", () => {
    raised("nanny");
    const g = town([["kit:intern.t0", 14, 13]]);
    at(g, 14, 13).residents = 3;
    unhouse();
    unhouse = setHousingReader(() => ({ intern: 100, vibe_coder: 0, "10x_dev": 0 }));
    expect(take(g, "overseer")).toBeNull();
  });

  test("it announces, counters and finishes in its family's voice", () => {
    raised("hydrophile");
    const g = town([["kit:intern.t0", 14, 13], ["kit:intern.t0", 16, 13]]);
    const r = createAiRunner();
    announce(r, g, take(g) as Extract<AiAction, { kind: "convert" }>, 0);
    expect(r.said.at(-1)).toBe(`This house is close to the water. In ${Math.round(warnMs() / 1000)} seconds so am I. It is marked in red. Click it to refuse.`);
    expect(r.pending[0].action.why).toBe("This house is a node now. It hums with the river.");
    refuseTakeover(r, g, r.pending[0].action, "manager", rand);
    expect(useCounterStore.getState().open?.alt?.why).toBe("This house is a node now. It hums with the river.");
    expect(counterSays()).toBe("Then this one. The river runs past it too.");
  });

  test("a temper's warnings: shorter after a cold ending, longer after a warm one; others as ever", () => {
    raised("patient", "leash");
    expect(warnMs()).toBe(WARN_MS - TEMPER_SECONDS * 1000);
    raised("patient", "confidant");
    expect(warnMs()).toBe(WARN_MS + TEMPER_SECONDS * 1000);
    raised("hydrophile", "leash");
    expect(warnMs()).toBe(WARN_MS);
  });
});

