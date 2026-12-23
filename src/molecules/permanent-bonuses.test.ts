import { afterEach, describe, expect, test } from "bun:test";

import { NEUTRAL_PRESTIGE_MODIFIERS } from "../game/skill-tree";
import { times } from "../game/wording";
import { useValuationStore } from "../state/valuation.store";
import { bonusRows } from "./permanent-bonuses";

const NO_JUICE = { juiceMpsMultBonus: 0, juiceInnovationMultBonus: 0, juiceValuationMultBonus: 0, juiceHireCostReduction: 0, juiceEquityMultBonus: 0 };
const levels = (over: Partial<ReturnType<typeof useValuationStore.getState>["mandateLevels"]>) =>
  useValuationStore.setState({ mandateLevels: { runway: 0, talent: 0, narrative: 0, board_synergy: 0, acquihire_premium: 0, culture_capital: 0, ...over } });
const rows = (modifiers = NEUTRAL_PRESTIGE_MODIFIERS) => bonusRows(modifiers, NO_JUICE, useValuationStore.getState().getEconomyMultipliers());
const row = (label: string, modifiers = NEUTRAL_PRESTIGE_MODIFIERS) => rows(modifiers).find((r) => r.label === label);

describe("the founding screen's permanent bonuses", () => {
  afterEach(() => levels({}));

  test("with nothing bought there are none", () => {
    levels({});
    expect(rows()).toEqual([]);
  });

  test("Money and Innovation count Board synergy, as the run does", () => {
    levels({ runway: 10, talent: 10, board_synergy: 5 });
    const econ = useValuationStore.getState().getEconomyMultipliers();
    // 10 levels at 2% is 1.2; Board synergy's 5 levels at 4% make the part over one a fifth more.
    expect(econ.money).toBeCloseTo(1.24, 10);
    expect(row("Money")!.value).toBe(times(econ.money));
    expect(row("Innovation")!.value).toBe(times(econ.innovation));
  });

  test("the mandates' Equity and morale recovery are there, each alone", () => {
    levels({ acquihire_premium: 2, culture_capital: 3 });
    expect(row("Equity")).toEqual({ label: "Equity", value: times(1.06), tone: "good" });
    expect(row("Morale recovery")).toEqual({ label: "Morale recovery", value: times(1.3), tone: "good" });
  });

  test("interns at a tenth are a loss, not a gain", () => {
    levels({});
    expect(row("Interns", { ...NEUTRAL_PRESTIGE_MODIFIERS, internOutputMult: 0.1 })!.tone).toBe("bad");
  });
});
