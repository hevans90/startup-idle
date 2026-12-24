/**
 * THE SALE'S CONFIRMATION: it says whether the sponsor's goal is met, and what
 * is lost with it if not; and what valuation goes unspent. @see AcquireConfirm
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import Decimal from "break_infinity.js";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { SALE_KEEPS, SALE_RESETS } from "../game/sale-keeps";
import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { useSessionStore } from "../state/session.store";
import { useValuationStore } from "../state/valuation.store";
import { installDom } from "../test/dom";
import { AcquireConfirm } from "./acquisition-tab";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let host: HTMLElement, root: Root;
beforeEach(() => {
  resetAllGameStores();
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
});

/** The value beside a label, and its colour's class. */
const row = (label: string) => {
  const at = [...document.body.querySelectorAll("span")].find((s) => s.textContent === label);
  const value = at?.nextElementSibling;
  return value ? { text: value.textContent ?? "", tone: value.className } : null;
};
const show = () => act(async () => {
  root = createRoot(host);
  root.render(<AcquireConfirm offer={new Decimal(15)} onConfirm={() => {}} onCancel={() => {}} />);
});

describe("the sale's confirmation", () => {
  test("a goal not met: the kicker about to be lost, in the warning colour, and how far it has to go", async () => {
    useSessionStore.setState({ termSheet: "patient", incorporatedAt: Date.now() - 2 * 3600_000, pausedMs: 0 });
    await show();
    const r = row("Glacier Holdings")!;
    expect(r.text).toMatch(/^Goal not met · \+\d+% Equity lost$/);
    expect(r.tone).toContain("text-warn");
    expect(row("Play the company for 3 h before selling")!.text).toBe("1 h to play");
  });

  test("a goal met says what it adds", async () => {
    useSessionStore.setState({ termSheet: "patient", incorporatedAt: Date.now() - 4 * 3600_000, pausedMs: 0 });
    await show();
    const r = row("Glacier Holdings")!;
    expect(r.text).toMatch(/^Goal met · \+\d+% Equity$/);
    expect(r.tone).toContain("text-good");
  });

  test("with no sponsor, no row; unspent valuation is there all the same", async () => {
    useValuationStore.setState({ valuation: new Decimal(1234) });
    await show();
    expect(document.body.textContent).not.toContain("Goal");
    // (No map here, so the board has somewhere to meet: it can still be spent, and the row offers it.)
    expect(row("Unspent valuation")!.text).toMatch(/^1,234 · lost/);
    const spend = [...document.body.querySelectorAll("button")].find((b) => b.textContent === "Spend it")!;
    await act(async () => spend.click());
    expect(useGlobalSettingsStore.getState().sidebarTab).toBe("valuation");
  });

  test("what is kept and what is reset, named; what the reset clears is not among the kept", async () => {
    await show();
    const text = document.body.textContent!;
    for (const t of [...SALE_KEEPS, ...SALE_RESETS]) expect(text).toContain(t);
    expect(SALE_KEEPS.filter((t) => SALE_RESETS.includes(t))).toEqual([]);
  });
});
