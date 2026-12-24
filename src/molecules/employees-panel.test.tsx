/**
 * THE EMPLOYEES TAB SAYS WHAT IT DOES: a kind's row and card show the innovation it makes beside the money, the parts
 * a card lists come to the total it gives, and an upgrade says what it does and how far off it is before it is bought —
 * on a touch by a tap, which spends nothing. @see Generators, Upgrades
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import Decimal from "break_infinity.js";
import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";

import { NO_HOUSING, setHousingReader } from "../game/housing";
import { awaitedPerSet } from "../game/upgrade-sets";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useFounderStore } from "../state/founder.store";
import { GENERATOR_TYPES, useGeneratorStore } from "../state/generators.store";
import { useInnovationStore } from "../state/innovation.store";
import { useMoneyStore } from "../state/money.store";
import { useSessionStore } from "../state/session.store";
import { UPGRADES, useUpgradeStore } from "../state/upgrades.store";
import { installDom } from "../test/dom";
import { getGeneratorCost, hireFactors, hireRise } from "../utils/generator-utils";
import { Generators } from "./generators";
import { Upgrades } from "./upgrades";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let stop: () => void = () => {};
let host: HTMLElement, root: Root | null = null;
beforeEach(() => {
  resetAllGameStores();
  stop = setHousingReader(() => ({ ...NO_HOUSING, intern: 999, vibe_coder: 999, "10x_dev": 999 }));
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
  stop();
  resetAllGameStores();
});

const show = (el: ReactElement) => act(async () => { root = createRoot(host); root.render(el); });
const staff = (amounts: Record<string, number>) => useGeneratorStore.setState({
  generators: GENERATOR_TYPES.filter((g) => g.id in amounts).map((g) => ({ ...g, amount: amounts[g.id], multiplier: 3, costMultiplier: 0.5, innovationMultiplier: 1, lastTick: Date.now() })),
});

describe("what a kind makes", () => {
  test("its parts, each times the last, come to its total, in money and in innovation", () => {
    staff({ intern: 40, vibe_coder: 12, "10x_dev": 2 });
    useFounderStore.getState().chooseFounder("neet");
    useInnovationStore.setState({ innovation: new Decimal(50) });
    useSessionStore.setState({ termSheet: "agentic" });
    const s = useGeneratorStore.getState();
    for (const g of s.generators) {
      for (const [b, base] of [[s.getMoneyBreakdown(g.id), g.baseProduction], [s.getInnovationBreakdown(g.id), g.innovationProduction]] as const) {
        const all = [...b.perGenerator[0].factors, ...b.globals].reduce((n, f) => n * f.mult, base);
        expect(b.perGenerator.map((p) => p.id)).toEqual([g.id]);
        expect(all / b.perGenerator[0].perUnit).toBeCloseTo(1, 6);
      }
    }
  });

  test("the next hire's price is its first, its rise a hire each time over, its upgrades and the rest", () => {
    staff({ intern: 40, vibe_coder: 12, "10x_dev": 2 });
    useFounderStore.getState().chooseFounder("bootstrapper");
    for (const g of useGeneratorStore.getState().generators) {
      const { upgrades, others } = hireFactors(g);
      expect(g.cost * hireRise(g.id).now ** g.amount * upgrades * others / getGeneratorCost(g.id).toNumber()).toBeCloseTo(1, 6);
      // (The founder's cut is in the rise that is shown, not left beside it.)
      if (g.id === "intern") expect(hireRise(g.id).now).toBeLessThan(g.costExponent);
    }
  });

  test("the row says the innovation, and a tap on it opens a card that says whose it is", async () => {
    staff({ intern: 10, vibe_coder: 5, "10x_dev": 1 });
    await show(<Generators />);
    const row = host.querySelector<HTMLElement>("[data-hint=hire-10x_dev]")!;
    expect(row.textContent).toMatch(/[\d.]+\/(min|hr)/);
    await act(async () => { row.click(); });
    expect(document.body.textContent).toContain("Innovation, each");
    expect(document.body.textContent).toMatch(/Of the company's\d+%/);
    expect(document.body.textContent).toContain("Price rise a hire×10");
    expect(document.body.textContent).not.toMatch(/exponent/i);
  });

  test("the next kind has a row before it can be hired, saying what brings it", async () => {
    staff({ intern: 10 });
    await show(<Generators />);
    expect(host.textContent).toContain("Vibe coders come with the Vibe Coder Studio.");
  });
});

describe("an upgrade, before it is bought", () => {
  const first = UPGRADES.find((u) => u.id === "intern_upgrade_1")!;
  const tile = () => host.querySelector<HTMLButtonElement>(`[data-hint=upgrade-${first.id}]`)!;
  const bought = () => useUpgradeStore.getState().unlockedUpgradeIds;
  const press = async (pointerType: string) => {
    await act(async () => { tile().dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType })); });
    await act(async () => { tile().dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })); });
  };
  beforeEach(() => {
    staff({ intern: 60 });
    useUpgradeStore.setState({ availableUpgrades: [first], unlockedUpgradeIds: [], unlockedUpgrades: [] });
  });

  test("says how long till it can be paid for, and can still be read", async () => {
    useMoneyStore.setState({ money: new Decimal(0) });
    await show(<Upgrades />);
    expect(tile().textContent).toMatch(/in \d+[smhd]/);
    expect(tile().disabled).toBe(false);
    expect(tile().getAttribute("aria-disabled")).toBe("true");
    await press("mouse");
    expect(bought()).toEqual([]);
  });

  test("a mouse's press buys it", async () => {
    useMoneyStore.setState({ money: new Decimal(first.cost * 2) });
    await show(<Upgrades />);
    await press("mouse");
    expect(bought()).toEqual([first.id]);
  });

  test("a finger's opens its card, and buys nothing till Buy is pressed there", async () => {
    useMoneyStore.setState({ money: new Decimal(first.cost * 2) });
    await show(<Upgrades />);
    await press("touch");
    expect(bought()).toEqual([]);
    expect(document.body.textContent).toContain("Effects");
    const buy = [...document.querySelectorAll("button")].find((b) => b.textContent?.startsWith("Buy"))!;
    await act(async () => { buy.click(); });
    expect(bought()).toEqual([first.id]);
  });

  test("what is next in each set with nothing on offer is its nearest by headcount", () => {
    const next = awaitedPerSet(UPGRADES, [first], new Set(), { intern: 60, vibe_coder: 1 });
    expect(next.some((n) => n.set === "intern")).toBe(false);
    const vibe = next.find((n) => n.set === "vibe_coder")!;
    const least = Math.min(...UPGRADES.filter((u) => u.id.startsWith("vibe_coder")).flatMap((u) => u.unlockConditions.filter((c) => c.requiredId === "vibe_coder").map((c) => c.requiredAmount)));
    expect(vibe.waits.find((w) => w.who === "vibe_coder")).toEqual({ who: "vibe_coder", have: 1, need: least });
    // A kind not on the books is not asked for.
    expect(next.some((n) => n.waits.some((w) => w.who === "10x_dev"))).toBe(false);
  });
});

test("×1 or Max is kept over a reload", () => {
  const { partialize, merge } = useGeneratorStore.persist.getOptions();
  useGeneratorStore.getState().setPurchaseMode("max");
  const saved = JSON.parse(JSON.stringify(partialize!(useGeneratorStore.getState())));
  useGeneratorStore.getState().setPurchaseMode("single");
  expect(merge!(saved, useGeneratorStore.getState()).purchaseMode).toBe("max");
  expect(merge!({ ...saved, purchaseMode: "ten" }, useGeneratorStore.getState()).purchaseMode).toBe("single");
});
