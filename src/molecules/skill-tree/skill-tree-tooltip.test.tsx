/**
 * CHOOSING IS NOT BUYING: a node pressed on the tree holds its card open and
 * spends nothing; its button does, with the price on it. And on the bonuses'
 * header, a way to shut them. @see SkillTreeTooltip, SkillTreeBonuses
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import Decimal from "break_infinity.js";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { nodeCost, resolvePrestigeModifiers } from "../../game/skill-tree";
import { usePrestigeStore } from "../../state/prestige.store";
import { useSkillTreeUiStore } from "../../state/skill-tree-ui.store";
import { installDom } from "../../test/dom";
import { SkillTreeBonuses } from "./skill-tree-bonuses";
import { SkillTreeTooltip } from "./skill-tree-tooltip";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let host: HTMLElement, root: Root;
const own = (equity: number, allocated: string[] = [], respecPoints = 0) =>
  usePrestigeStore.setState({ equity: new Decimal(equity), allocated, respecPoints, exits: 0, modifiers: resolvePrestigeModifiers(allocated) });
beforeEach(() => {
  own(0);
  useSkillTreeUiStore.setState({ hovered: null, selected: null, respecMode: false });
  host = document.createElement("div");
  document.body.appendChild(host);
  root = createRoot(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  own(0);
  useSkillTreeUiStore.setState({ hovered: null, selected: null, respecMode: false });
});

/** As the canvas publishes it: under the pointer, or chosen by a press. */
const at = (id: string, chosen: boolean) => useSkillTreeUiStore.setState({ hovered: { id, x: 300, y: 300, r: 10 }, selected: chosen ? id : null });
const show = () => act(async () => { root.render(<SkillTreeTooltip />); });
const button = (re: RegExp) => [...host.querySelectorAll("button")].find((b) => re.test(b.textContent ?? ""));

describe("a node on the tree", () => {
  test("under the pointer, its card has no button; chosen, it has one with the route's price, and only that spends", async () => {
    own(1000);
    at("lean_h0", false);
    await show();
    expect(host.textContent).toContain("Reach: 3 nodes");
    expect(button(/Buy/)).toBeUndefined();

    await act(async () => at("lean_h0", true));
    expect(usePrestigeStore.getState().allocated).toEqual([]);
    const cost = nodeCost(0) + nodeCost(1) + nodeCost(2);
    const buy = button(/Buy/)!;
    expect(buy.textContent).toBe(`Buy 3 nodes · ${cost} Equity`);

    await act(async () => buy.click());
    expect(usePrestigeStore.getState().allocated).toEqual(["core", "link_10_1", "lean_h0"]);
    expect(usePrestigeStore.getState().equity.toNumber()).toBe(1000 - cost);
    // Bought: nothing left on the card to press.
    expect(button(/Buy/)).toBeUndefined();
  });

  test("a route the Equity does not cover says how much of it is bought; none of it, the button is off", async () => {
    own(nodeCost(0) + nodeCost(1));
    at("lean_h0", true);
    await show();
    expect(button(/Buy/)!.textContent).toBe(`Buy the first 2 · ${nodeCost(0) + nodeCost(1)} Equity`);
    await act(async () => own(0));
    expect(button(/Not enough Equity/)!.disabled).toBe(true);
  });

  test("respeccing, a node is chosen first and refunded by its button", async () => {
    own(0, ["core", "link_10_1", "lean_h0"], 5);
    useSkillTreeUiStore.getState().setRespecMode(true);
    at("link_10_1", true);
    await show();
    expect(usePrestigeStore.getState().allocated).toHaveLength(3);
    const refund = button(/Refund/)!;
    expect(refund.textContent).toBe("Refund 2 nodes · 2 respecs");
    await act(async () => refund.click());
    expect(usePrestigeStore.getState().allocated).toEqual(["core"]);
    expect(usePrestigeStore.getState().respecPoints).toBe(3);
  });
});

test("the bonuses are shut and opened again by their header", async () => {
  await act(async () => root.render(<SkillTreeBonuses />));
  const header = button(/Allocated bonuses/)!;
  expect(header.getAttribute("aria-expanded")).toBe("true");
  await act(async () => header.click());
  expect(host.textContent).not.toContain("No nodes yet.");
  await act(async () => button(/Allocated bonuses/)!.click());
  expect(host.textContent).toContain("No nodes yet.");
});
