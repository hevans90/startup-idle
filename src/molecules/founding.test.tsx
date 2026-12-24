/**
 * FOUNDING: a sale is told of over it, once; a founder still locked says how far they are; the sponsors' tiles
 * carry the figures that tell one deal from another. @see SaleRecap, FounderTile, TermSheetSelect
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import Decimal from "break_infinity.js";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { founderOf, unlockProgress } from "../game/founders.catalog";
import { sponsorOf } from "../game/sponsors";
import { termSheet, termSheetsFor } from "../game/term-sheets";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { usePrestigeStore } from "../state/prestige.store";
import { installDom } from "../test/dom";
import { formatCurrency } from "../utils/money-utils";
import { FounderTile } from "./founder-card";
import { SaleRecap } from "./sale-recap";
import { TermSheetSelect } from "./term-sheet-select";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let host: HTMLElement, root: Root;
beforeEach(() => {
  resetAllGameStores();
  useGlobalSettingsStore.setState({ motion: "calm" });
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useGlobalSettingsStore.setState({ motion: "full" });
});
const show = (ui: ReactNode) => act(async () => { root = createRoot(host); root.render(ui); });
const button = (words: RegExp) => [...document.body.querySelectorAll("button")].find((b) => words.test(b.textContent ?? ""));

describe("founding", () => {
  const sale = { founder: "neet", valuation: 4000, equity: 30, opened: ["bootstrapper"] };

  test("a sale is told of: who it opened, and the Equity to spend, if it buys something", async () => {
    usePrestigeStore.setState({ equity: new Decimal(30) });
    let spent = 0;
    await show(<SaleRecap sale={sale} exits={1} onSpend={() => { spent++; }} onDone={() => {}} />);
    expect(document.body.textContent).toContain("Founder unlocked");
    expect(document.body.textContent).toContain(founderOf("bootstrapper")!.name);
    await act(async () => button(/^Spend 30 Equity$/)!.click());
    expect(spent).toBe(1);
  });

  test("with nothing it can buy, there is no button to spend it", async () => {
    usePrestigeStore.setState({ equity: new Decimal(0) });
    await show(<SaleRecap sale={sale} exits={1} onSpend={() => {}} onDone={() => {}} />);
    expect(button(/Spend/)).toBeUndefined();
    expect(button(/Choose a founder/)).toBeDefined();
  });

  test("a founder still locked can be looked at, and says how far they are", async () => {
    const f = founderOf("visionary")!;
    expect(unlockProgress(f.unlockCondition, 2, 1840)).toEqual(["Exits 2/3", "Best exit 1,840/5,000 valuation"]);
    let looked = 0;
    await show(<FounderTile founder={f} index={0} exits={0} progress={unlockProgress(f.unlockCondition, 2, 1840)} unlocked={false} selected={false} onSelect={() => { looked++; }} />);
    expect(host.textContent).toContain("Best exit 1,840/5,000 valuation");
    await act(async () => host.querySelector("button")!.click());
    expect(looked).toBe(1);
  });

  test("each sponsor's tile has its cheque, its stake and its goal; no reroll before there has ever been an Exit", async () => {
    await show(<TermSheetSelect seed={7} founder="NEET" onBack={() => {}} onSign={() => {}} />);
    const tiles = [...host.querySelectorAll("[role=radiogroup][aria-label=Sponsors] [role=radio]")];
    const offered = termSheetsFor(7, usePrestigeStore.getState().modifiers.termSheets, 0);
    expect(tiles.length).toBe(offered.length);
    offered.forEach((t, i) => {
      const s = sponsorOf(t.id)!;
      expect(tiles[i].textContent).toContain(`Cheque${formatCurrency(s.cash)}`);
      expect(tiles[i].textContent).toContain(`Stake${Math.round(s.stake * 100)}%`);
      expect(tiles[i].textContent).toContain(termSheet(t.id)!.goal);
    });
    expect(button(/Other sponsors/)).toBeUndefined();
  });
});
