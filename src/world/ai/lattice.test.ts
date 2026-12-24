import { afterEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { setHousingReader } from "../../game/housing";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { LATTICE_AT, setLatticeReader, useAiSingularityStore } from "../../state/ai-singularity.store";
import { useAgentsStore } from "../../state/agents.store";
import { useGenerationStore } from "../../state/generation.store";
import { useGeneratorStore } from "../../state/generators.store";
import { useMoneyStore } from "../../state/money.store";
import { useSessionStore } from "../../state/session.store";
import { useTrainingStore } from "../../state/training.store";
import { useWorldStore } from "../../state/world.store";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx } from "../grid";
import { resetCooling, stepCooling, tankFor } from "../projects/cooling";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { STALL_SAYS, createAiRunner, latticeStall, stepAi } from "./ai-runner";
import { LATTICE_AGENTS, LATTICE_SECONDS, latticeDone, latticeOf, latticeWaits, stepLattice } from "./lattice";
import { chooseAction, perform } from "./planner";

/** A road along row 12, a Data Centre north of it, loaded into the game. */
function town() {
  const g = createGrid(40, 30);
  fillTerrain(g, 1);
  for (let x = 2; x < 38; x++) g.paved[idx(g, x, 12)] = 1;
  commit(g, createHistory(), placeCommand(g, { ...structureDef("datacentre")!, placement: undefined }, 18, 9)!);
  useWorldStore.getState().loadGrid(g, [null]);
  useWorldStore.setState({ playing: true });
  useMoneyStore.setState({ money: new Decimal(1e12) });
  unhouse = setHousingReader(() => ({ intern: 0, vibe_coder: 0, "10x_dev": 0 }));
  return useWorldStore.getState().grid;
}
let unhouse = () => {}, unread = () => {};
const rand = () => 0.5;

afterEach(() => {
  unhouse();
  unread();
  resetCooling();
  useWorldStore.setState({ playing: false });
  resetAllGameStores();
});

describe("the Lattice's hold on the meter", () => {
  test("stops it at 95% till the Lattice is done — the agents and training alike — and never pulls it back", () => {
    let done = false;
    unread = setLatticeReader(() => done);
    useAgentsStore.setState({ agents: 40, running: 40 } as never);
    useAiSingularityStore.setState({ value: 94 });
    for (let k = 0; k < 600; k++) useAiSingularityStore.getState().tick(1);
    expect(useAiSingularityStore.getState().value).toBe(LATTICE_AT);
    useTrainingStore.getState().start("itself");
    useTrainingStore.getState().work(1e5);
    expect(useAiSingularityStore.getState().value).toBe(LATTICE_AT);
    useAiSingularityStore.setState({ value: 97 });
    useAiSingularityStore.getState().tick(1);
    expect(useAiSingularityStore.getState().value).toBe(97);
    done = true;
    for (let k = 0; k < 6000 && useAiSingularityStore.getState().value < 100; k++) useAiSingularityStore.getState().tick(1);
    expect(useAiSingularityStore.getState().value).toBe(100);
  });
});

describe("the Lattice", () => {
  test("is the AI's first job at the hold, by the Data Centre — not before it, nor told hands off", () => {
    const g = town();
    useAiSingularityStore.setState({ value: 90 });
    expect([...Array(20)].some(() => { const a = chooseAction(g, "overseer", rand); return a?.kind === "place" && a.def === "lattice"; })).toBe(false);
    useAiSingularityStore.setState({ value: LATTICE_AT });
    useSessionStore.getState().setAiFocus("hands-off");
    expect(chooseAction(g, "overseer", rand)).toBeNull();
    useSessionStore.getState().setAiFocus("grow");
    const a = chooseAction(g, "overseer", rand)!;
    expect(a.kind === "place" && a.def).toBe("lattice");
    expect(perform(a)).toBe(true);
    expect(latticeOf(useWorldStore.getState().grid)).not.toBeNull();
    // Only one.
    const again = chooseAction(useWorldStore.getState().grid, "overseer", rand);
    expect(again?.kind === "place" && again.def === "lattice").toBe(false);
  });

  test("is begun once where it goes up as a building site", () => {
    town();
    useWorldStore.setState({ roadWorks: true });
    useAiSingularityStore.setState({ value: LATTICE_AT });
    useSessionStore.getState().setAiFocus("grow");
    try {
      const a = chooseAction(useWorldStore.getState().grid, "overseer", rand)!;
      expect(a.kind === "place" && a.def).toBe("lattice");
      expect(perform(a)).toBe(true);
      const sites = () => [...useWorldStore.getState().grid.structures.values()].filter((s) => s.def === "lattice").length;
      expect(sites()).toBe(1);
      for (let k = 0; k < 4; k++) {
        const again = chooseAction(useWorldStore.getState().grid, "overseer", rand);
        expect(again?.kind === "place" && again.def === "lattice").toBe(false);
      }
      expect(sites()).toBe(1);
    } finally { useWorldStore.setState({ roadWorks: false }); }
  });

  test("is begun under the Engine, which builds nothing else, before the hold or after it stands", () => {
    const g = town();
    useGeneratorStore.setState({ getMoneyPerSecond: () => 1e9 } as never);
    useSessionStore.setState({ aiWallet: 1e12 });
    useGenerationStore.setState({ nature: { id: "engine", level: 1 } });
    const r = createAiRunner(), did: string[] = [];
    let now = 0;
    const work = (seconds: number) => {
      for (let t = 0; t < seconds; t++) for (const a of stepAi(r, useWorldStore.getState().grid, { stage: "overseer", running: 4, agents: 4 }, 1, (now += 1000), rand)) did.push(a.kind === "place" ? a.def : a.kind);
    };
    useAiSingularityStore.setState({ value: 90 });
    work(200);
    expect(did).toEqual([]);
    useAiSingularityStore.setState({ value: LATTICE_AT });
    work(200);
    expect(did).toEqual(["lattice"]);
    expect(latticeOf(useWorldStore.getState().grid)).not.toBeNull();
    expect(g).toBeDefined();
  });

  test("says why it is not built, a cause at a time, as its row has it", () => {
    const g = town();
    useAiSingularityStore.setState({ value: LATTICE_AT });
    useGeneratorStore.setState({ getMoneyPerSecond: () => 1e9 } as never);
    useSessionStore.setState({ aiWallet: 1e12 });
    const r = createAiRunner(), ai = { stage: "overseer" as const, running: 4, agents: 4 };
    const says = (now = ai) => { const s = latticeStall(r, useWorldStore.getState().grid, now); return s && STALL_SAYS[s]; };
    expect(says()).toBe("Not built · its next job");
    useSessionStore.getState().setAiFocus("hands-off");
    expect(says()).toBe("Not built · focus: Hands off");
    useSessionStore.getState().setAiFocus("grow");
    expect(says({ ...ai, running: 0 })).toBe("Not built · no agents powered up");
    // No allowance does not stop it: it costs nothing.
    useSessionStore.setState({ aiShare: 0, aiWallet: 0 });
    expect(says()).toBe("Not built · its next job");
    // Nowhere for it: water on all that is open.
    const pool = g.pool.slice();
    g.pool.fill(1);
    expect(says()).toBe("Not built · no room by the Data Centre");
    g.pool.set(pool);
    // Its drone out, and then its site; and nothing to say of one that stands.
    for (let t = 0; t < 30 && !r.jobs.length; t++) stepAi(r, g, ai, 1, t * 1000, rand);
    expect(says()).toBe("Not built · drone on its way");
    commit(g, createHistory(), placeCommand(g, { ...structureDef("lattice")!, placement: undefined }, 24, 14)!);
    expect(says()).toBeNull();
  });

  test("charges only with the Data Centre and itself cooled and enough agents running", () => {
    const g = town();
    commit(g, createHistory(), placeCommand(g, { ...structureDef("lattice")!, placement: undefined }, 24, 14)!);
    const lat = latticeOf(g)!, dc = [...g.structures.values()].find((s) => s.def === "datacentre")!;
    stepCooling(g, 0, false, 1);
    // Dry: no charge.
    Object.assign(tankFor(lat.id)!, { share: 0 });
    Object.assign(tankFor(dc.id)!, { share: 1 });
    expect(stepLattice(g, LATTICE_AGENTS, 10)).toBe(false);
    expect(useSessionStore.getState().aiLattice).toBe(0);
    expect(latticeWaits(g, LATTICE_AGENTS)).toBe("water piped to it");
    Object.assign(tankFor(lat.id)!, { share: 1 });
    expect(latticeWaits(g, LATTICE_AGENTS - 1)).toBe(`${LATTICE_AGENTS} agents running`);
    expect(latticeWaits(g, LATTICE_AGENTS)).toBeNull();
    // Too few agents.
    stepLattice(g, LATTICE_AGENTS - 1, 10);
    expect(useSessionStore.getState().aiLattice).toBe(0);
    let finished = false;
    for (let t = 0; t < LATTICE_SECONDS + 1 && !finished; t++) finished = stepLattice(g, LATTICE_AGENTS, 1);
    expect(finished).toBe(true);
    expect(latticeDone()).toBe(true);
    expect(latticeWaits(g, 0)).toBeNull();
  });
});
