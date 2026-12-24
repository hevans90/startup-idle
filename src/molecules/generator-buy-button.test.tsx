/**
 * THE HIRE BUTTON AT THE BEDS' LIMIT: with every bed taken it is disabled and
 * says so in place of a price, and a press on it hires nobody and costs
 * nothing. @see useGeneratorPurchase, roomFor
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { NO_HOUSING, setHousingReader } from "../game/housing";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useGeneratorStore } from "../state/generators.store";
import { useMoneyStore } from "../state/money.store";
import { installDom } from "../test/dom";
import { GeneratorBuyButton } from "./generator-buy-button";
import { Generators } from "./generators";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let stop: () => void = () => {};
let host: HTMLElement, root: Root;
beforeEach(async () => {
  resetAllGameStores();
  useMoneyStore.getState().increaseMoney(2500);
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  stop();
});

const interns = () => useGeneratorStore.getState().generators.find((g) => g.id === "intern")?.amount ?? 0;
const button = () => host.querySelector("button")!;
const press = () => act(async () => { button().click(); });
async function show() {
  await act(async () => { root = createRoot(host); root.render(<GeneratorBuyButton id="intern" />); });
}

describe("the hire button", () => {
  test("with two beds, the third hire is refused by a disabled button that says why", async () => {
    stop = setHousingReader(() => ({ ...NO_HOUSING, intern: 2 }));
    await show();
    expect(interns()).toBe(0);
    expect(button().disabled).toBe(false);
    expect(button().textContent).toContain("$");
    await press();
    await press();
    expect(interns()).toBe(2);
    expect(button().disabled).toBe(true);
    expect(button().textContent).toBe("No beds");
    const money = useMoneyStore.getState().money.toNumber();
    await press();
    expect(interns()).toBe(2);
    expect(useMoneyStore.getState().money.toNumber()).toBe(money);
  });

  test("the row, tapped, says how many beds are taken and what makes more", async () => {
    stop = setHousingReader(() => ({ ...NO_HOUSING, intern: 2 }));
    await act(async () => { root = createRoot(host); root.render(<Generators />); });
    const row = host.querySelector<HTMLElement>("[data-hint=hire-intern]")!;
    await press();
    await press();
    expect(button().textContent).toBe("No beds");
    // (Through the button, which a pointer passes: to the row.)
    expect(button().className).toContain("pointer-events-none");
    await act(async () => { row.click(); });
    expect(document.body.textContent).toContain("Taken2/2");
    expect(document.body.textContent).toContain("Build a Lot");
  });

  test("a bed built, it takes a price again", async () => {
    let beds = 2;
    stop = setHousingReader(() => ({ ...NO_HOUSING, intern: beds }));
    useGeneratorStore.getState().increaseGenerator("intern", 2);
    await show();
    expect(button().textContent).toBe("No beds");
    beds = 4;
    // (Money moves every tick in the game, and the button is drawn again with it.)
    await act(async () => { useMoneyStore.getState().increaseMoney(1); });
    expect(button().disabled).toBe(false);
    expect(button().textContent).toContain("$");
  });
});
