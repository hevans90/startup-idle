/**
 * WHAT IS SAID BEFORE A CLICK IS WHAT THE CLICK DOES: the next hire's price an upgrade or a culture card shows is
 * the price charged once it is had, and the income an innovation spend shows is the boost left once it is spent.
 * @see hiresAfterUpgrade, hireAfterCard, boostAfter
 */
import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import type { CardId } from "../game/culture";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { GENERATOR_TYPES, useGeneratorStore } from "../state/generators.store";
import { boostAfter, getManagerCost, incomeAfter, useInnovationStore } from "../state/innovation.store";
import { UPGRADES, applyUpgradeEffect } from "../state/upgrades.store";
import { getGeneratorCost, getRehireCost, hireAfterCard, hiresAfterUpgrade, priceMove } from "./generator-utils";

const staff = (amount: number, costExponent?: number) => useGeneratorStore.setState({
  generators: GENERATOR_TYPES.map((g) => ({
    ...g, amount, multiplier: 1, costMultiplier: 1, innovationMultiplier: 1, lastTick: Date.now(), costExponent: costExponent ?? g.costExponent,
  })),
});
const upgrade = (id: string) => UPGRADES.find((u) => u.id === id)!;

beforeEach(() => resetAllGameStores());
afterEach(() => resetAllGameStores());

describe("the next hire's price, before the buying", () => {
  test("Unions at 150 interns: from hundreds to a hundred million and more", () => {
    // (As a company comes to it: the upgrades before have the exponent at 1.04 and the price at a tenth.)
    staff(150, 1.04);
    useGeneratorStore.setState((s) => ({ generators: s.generators.map((g) => ({ ...g, costMultiplier: 0.1 })) }));
    const [hire] = hiresAfterUpgrade(upgrade("intern_upgrade_4"));
    expect(hire.id).toBe("intern");
    expect(hire.after.div(hire.now).toNumber()).toBeGreaterThan(5e5);
    expect(priceMove(hire)).toMatch(/^\$[\d,.]+ → \$\d\.\d\de\+8$/);
  });

  test("every upgrade says the price it leaves, floor and all, and one that moves none says nothing", () => {
    for (const u of UPGRADES) {
      staff(60);
      const said = hiresAfterUpgrade(u);
      const before = new Map(GENERATOR_TYPES.map((g) => [g.id, getGeneratorCost(g.id)]));
      applyUpgradeEffect(u);
      for (const g of GENERATOR_TYPES) {
        const is = getGeneratorCost(g.id), row = said.find((h) => h.id === g.id);
        expect(is.div(row ? row.after : before.get(g.id)!).toNumber()).toBeCloseTo(1, 5);
      }
    }
  });

  test("a culture card says it too, till it is in force", () => {
    staff(100);
    const { deck } = useGeneratorStore.getState().employeeManagement;
    for (const id of ["pipeline", "hiretofire", "freeze", "therapy"] as CardId[]) {
      const put = (slotted: CardId[]) => useGeneratorStore.setState((s) => ({ employeeManagement: { ...s.employeeManagement, deck: { ...deck, slotted, ranks: { [id]: 1 } } } }));
      put([]);
      const said = hireAfterCard(id, 1)!;
      put([id]);
      expect(getGeneratorCost(said.id).div(said.after).toNumber()).toBeCloseTo(1, 5);
      expect(said.after.gt(said.now)).toBe(id === "pipeline" || id === "therapy");
      expect(hireAfterCard(id, 1)).toBeNull();
    }
    expect(hireAfterCard("crunch" as CardId, 1)).toBeNull();
  });
});

describe("what those poached would cost to hire again", () => {
  test("is the price there is once they are gone, a small part of the next hire's", () => {
    staff(10);
    const next = getGeneratorCost("10x_dev", 1), again = getRehireCost("10x_dev", 2);
    // (The ninth and the tenth: a hundredth and a tenth of the eleventh.)
    expect(again.div(next).toNumber()).toBeCloseTo(0.11, 5);
    useGeneratorStore.getState().loseGenerator("10x_dev", 2);
    expect(getGeneratorCost("10x_dev", 2).div(again).toNumber()).toBeCloseTo(1, 5);
  });
});

describe("income after a spend of innovation", () => {
  test("five managers from fourteen innovation: two fifths of income, as it then is, and back again", () => {
    const inn = useInnovationStore.getState();
    inn.increaseInnovation(14);
    inn.setAssignment(5);
    const was = inn.getMultiplier().toNumber(), { totalCost } = getManagerCost("agile");
    const said = boostAfter(totalCost.neg());
    expect(incomeAfter(totalCost)).toBe("−42%");
    inn.assignManager("agile");
    expect(inn.getMultiplier().toNumber() / was).toBeCloseTo(said, 9);
    expect(boostAfter(totalCost)).toBeCloseTo(1 / said, 9);
  });

  test("nothing is said of what cannot be paid, nor of what is too little to notice", () => {
    useInnovationStore.getState().increaseInnovation(1e9);
    expect(incomeAfter(2e9)).toBeNull();
    expect(incomeAfter(1)).toBeNull();
  });
});
