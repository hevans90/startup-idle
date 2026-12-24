/**
 * WHAT A LONG GAP AND A FULL TOWN MAY NOT DO: a manager's tiers each come at their own pace however long the clock
 * was stopped, and nothing is paid for a hire there is no bed for. Companies sold are counted apart from Exits held.
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";
import { setHousingReader } from "../game/housing";
import { creditOpenGap } from "../game/offline-progress";
import { termNow } from "../game/term-sheets";
import { useFounderStore } from "./founder.store";
import { playedMs, useSessionStore } from "./session.store";
import { exitsMade, useExitsStore } from "./exits.store";
import { GENERATOR_TYPES, useGeneratorStore, type GeneratorId } from "./generators.store";
import { MANGER_TICK_INTERVAL, PROGRESS_THRESHOLD, useInnovationStore } from "./innovation.store";
import { useMoneyStore } from "./money.store";
import { resetAllGameStores } from "../simulation/reset-game-stores";

describe("income over a tick that is not a whole number of seconds", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("the part of a second is paid: a second and a half pays half of three", () => {
    const paid = (ms: number) => {
      resetAllGameStores();
      useGeneratorStore.setState({ generators: useGeneratorStore.getState().generators.map((g) => (g.id === "intern" ? { ...g, amount: 10 } : g)) });
      useMoneyStore.setState({ money: new Decimal(0) });
      useGeneratorStore.setState({ globalLastTick: Date.now() - ms });
      useGeneratorStore.getState().tickGenerators();
      return useMoneyStore.getState().money.toNumber();
    };
    const three = paid(3000), oneAndAHalf = paid(1500);
    expect(three).toBeGreaterThan(0);
    expect(oneAndAHalf / three).toBeGreaterThan(0.48);
    expect(oneAndAHalf / three).toBeLessThan(0.52);
  });
});

describe("the machine asleep with the page open", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });
  const running = () => {
    useFounderStore.getState().chooseFounder("neet");
    useGeneratorStore.setState({ generators: useGeneratorStore.getState().generators.map((g) => (g.id === "intern" ? { ...g, amount: 50 } : g)) });
    useMoneyStore.setState({ money: new Decimal(0) });
  };

  test("a hidden tab's minute is not a sleep; hours are, told as time away, and paid once", () => {
    running();
    const now = Date.now();
    useGeneratorStore.setState({ globalLastTick: now - 60_000 });
    expect(creditOpenGap(now)).toBeNull();
    useGeneratorStore.setState({ globalLastTick: now - 2 * 3600_000 });
    const told = creditOpenGap(now)!;
    expect(told.elapsedMs).toBe(2 * 3600_000);
    expect(told.money.gt(0)).toBe(true);
    // The tick after it finds nothing left to pay.
    const paid = useMoneyStore.getState().money.toNumber();
    useGeneratorStore.getState().tickGenerators();
    expect(useMoneyStore.getState().money.toNumber() / paid).toBeLessThan(1.001);
    expect(creditOpenGap(now)).toBeNull();
  });
});

describe("time played", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("leaves out the pauses and the time away, and is the sponsor's clock", () => {
    const now = Date.now();
    useSessionStore.setState({ incorporatedAt: now - 10 * 3600_000, pausedMs: 7 * 3600_000 });
    expect(playedMs(now)).toBe(3 * 3600_000);
    expect(termNow().secondsIn).toBeCloseTo(3 * 3600, 0);
  });
});

describe("a manager over a long gap", () => {
  beforeEach(() => { localStorage.clear(); useInnovationStore.getState().reset?.(); });

  test("tiers come each at its own pace: a gap in one step is the same gap in many", () => {
    const key = Object.keys(useInnovationStore.getState().managers)[0] as keyof ReturnType<typeof useInnovationStore.getState>["managers"];
    const start = () => {
      const managers = { ...useInnovationStore.getState().managers };
      managers[key] = { ...managers[key], assignment: new Decimal(1), tier: new Decimal(0), progress: new Decimal(0) };
      useInnovationStore.setState({ managers });
    };
    const HOURS = 8, gap = HOURS * 3600 * 1000;

    start();
    useInnovationStore.setState({ globalLastTick: Date.now() - gap });
    useInnovationStore.getState().tickManagers();
    const atOnce = useInnovationStore.getState().managers[key].tier.toNumber();

    start();
    const steps = 2000;
    for (let i = 0; i < steps; i++) {
      useInnovationStore.setState({ globalLastTick: Date.now() - gap / steps });
      useInnovationStore.getState().tickManagers();
    }
    const stepped = useInnovationStore.getState().managers[key].tier.toNumber();

    expect(atOnce).toBeGreaterThan(0);
    expect(Math.abs(atOnce - stepped)).toBeLessThanOrEqual(1);
    // And far short of what the first tier's pace would have paid for all of it.
    const m = useInnovationStore.getState().managers[key];
    const naive = (gap / MANGER_TICK_INTERVAL) * m.growthRate.toNumber() / PROGRESS_THRESHOLD.toNumber();
    if (m.tierScalingExponent.gt(1)) expect(atOnce).toBeLessThan(naive);
  });
});

describe("auto-buy in a full town", () => {
  let restore = () => {};
  const rate = useGeneratorStore.getState().getAutoBuyRate;
  afterEach(() => { restore(); useGeneratorStore.setState({ getAutoBuyRate: rate }); useGeneratorStore.getState().reset(); useMoneyStore.setState({ money: new Decimal(0) }); });

  test("pays for nobody there is no bed for", () => {
    localStorage.clear();
    // (Whatever an earlier test left: a founder who hires no interns, a town, a pause.)
    resetAllGameStores();
    const beds = { intern: 2, vibe_coder: 0, "10x_dev": 0 } as Record<GeneratorId, number>;
    restore = setHousingReader(() => beds);
    useGeneratorStore.setState((s) => ({
      generators: [{ ...(s.generators.find((g) => g.id === "intern") ?? GENERATOR_TYPES[0]), amount: 2 }],
      getAutoBuyRate: (id: GeneratorId) => (id === "intern" ? 5 : 0),
      globalLastTick: Date.now() - 10_000,
    }));
    useMoneyStore.setState({ money: new Decimal(1e6) });

    useGeneratorStore.getState().tickGenerators();

    expect(useGeneratorStore.getState().generators.find((g) => g.id === "intern")!.amount).toBe(2);
    expect(useMoneyStore.getState().money.gte(1e6)).toBe(true);
  });
});

describe("auto-buy that cannot buy", () => {
  let restore = () => {};
  const rate = useGeneratorStore.getState().getAutoBuyRate;
  afterEach(() => { restore(); useGeneratorStore.setState({ getAutoBuyRate: rate }); useGeneratorStore.getState().reset(); useMoneyStore.setState({ money: new Decimal(0) }); });

  test("owes one hire at most: room found at last does not hire for the whole wait at once", () => {
    localStorage.clear();
    resetAllGameStores();
    const beds = { intern: 1, vibe_coder: 0, "10x_dev": 0 } as Record<GeneratorId, number>;
    restore = setHousingReader(() => beds);
    const interns = () => useGeneratorStore.getState().generators.find((g) => g.id === "intern")!.amount;
    useGeneratorStore.setState((s) => ({
      generators: [{ ...(s.generators.find((g) => g.id === "intern") ?? GENERATOR_TYPES[0]), amount: 1 }],
      getAutoBuyRate: (id: GeneratorId) => (id === "intern" ? 0.1 : 0),
    }));
    useMoneyStore.setState({ money: new Decimal(1e9) });
    // Ten minutes with nowhere to put anybody: sixty hires' worth of the rate.
    for (let i = 0; i < 60; i++) {
      useGeneratorStore.setState({ globalLastTick: Date.now() - 10_000 });
      useGeneratorStore.getState().tickGenerators();
    }
    expect(interns()).toBe(1);
    expect(useGeneratorStore.getState().employeeManagement.autoBuyAcc.intern ?? 0).toBeLessThanOrEqual(1);

    // Homes built: a second at one hire in ten seconds is one hire, not sixty.
    beds.intern = 10_000;
    useGeneratorStore.setState({ globalLastTick: Date.now() - 1000 });
    useGeneratorStore.getState().tickGenerators();
    expect(interns()).toBeLessThanOrEqual(2);
  });
});

describe("a manager's ticks, called as the game calls them", () => {
  const now = Date.now;
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });
  afterEach(() => { Date.now = now; });

  test("every sixteen milliseconds counts the same ticks as the time in one go: nothing of a tick is dropped", () => {
    const key = Object.keys(useInnovationStore.getState().managers)[0] as keyof ReturnType<typeof useInnovationStore.getState>["managers"];
    let t = 1_700_000_000_000;
    Date.now = () => t;
    const run = (step: number, total: number) => {
      const managers = { ...useInnovationStore.getState().managers };
      managers[key] = { ...managers[key], assignment: new Decimal(1), tier: new Decimal(0), progress: new Decimal(0) };
      useInnovationStore.setState({ managers, globalLastTick: t });
      for (let gone = 0; gone < total; gone += step) { t += step; useInnovationStore.getState().tickManagers(); }
      const m = useInnovationStore.getState().managers[key];
      return m.tier.toNumber() * PROGRESS_THRESHOLD.toNumber() + m.progress.toNumber();
    };
    const SECONDS = 16;
    const atOnce = run(SECONDS * 1000, SECONDS * 1000), live = run(16, SECONDS * 1000);
    expect(atOnce).toBeGreaterThan(0);
    expect(live).toBeCloseTo(atOnce, 6);
  });
});

describe("companies sold", () => {
  beforeEach(() => useExitsStore.getState().clearAll());

  test("are counted whatever has been spent of the Exits", () => {
    useExitsStore.getState().recordExit("neet", 1000);
    useExitsStore.getState().recordExit("hacker", 2000);
    useExitsStore.getState().recordExit("neet", 3000);
    expect(exitsMade(0)).toBe(3);
    // A save from before each sale was recorded keeps what it holds.
    expect(exitsMade(5)).toBe(5);
  });
});
