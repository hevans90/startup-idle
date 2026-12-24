/**
 * THE SALE'S CONFIRMATION: it says whether the sponsor's goal is met, and what
 * is lost with it if not; and what valuation goes unspent. @see AcquireConfirm
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import Decimal from "break_infinity.js";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { resetAllGameStores } from "../simulation/reset-game-stores";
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
    expect(row("Play the company for 3 h 0 min before selling")!.text).toBe("1 h 0 min to play");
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
    expect(row("Unspent valuation")!.text).toContain("1");
  });
});
