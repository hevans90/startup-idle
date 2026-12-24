/**
 * MORALE STAYS PUT: one panel, on the Employees tab before the HQ and after it, and on no other; its switch is the
 * map's own Morale view, on and off. @see MoralePanel, Sidebar
 */
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { GENERATOR_TYPES, useGeneratorStore } from "../state/generators.store";
import { useGlobalSettingsStore, type SidebarTab } from "../state/global-settings.store";
import { useInnovationStore } from "../state/innovation.store";
import { useWorldStore } from "../state/world.store";
import { installDom } from "../test/dom";
import { Sidebar } from "./sidebar";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let host: HTMLElement, root: Root | null = null;
beforeEach(() => {
  resetAllGameStores();
  useGeneratorStore.setState({ generators: GENERATOR_TYPES.slice(0, 1).map((g) => ({ ...g, amount: 5, multiplier: 1, costMultiplier: 1, innovationMultiplier: 1, lastTick: Date.now() })) });
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(async () => {
  await act(async () => root?.unmount());
  root = null;
  host.remove();
  useWorldStore.getState().setMoodOverlay(false);
  useGlobalSettingsStore.getState().setSidebarTab("employees");
  resetAllGameStores();
});

const openHq = () => useInnovationStore.setState((s) => ({ unlocks: { ...s.unlocks, managers: { ...s.unlocks.managers, unlocked: true } } }));
const on = (tab: SidebarTab) => act(async () => useGlobalSettingsStore.getState().setSidebarTab(tab));
const panels = () => host.querySelectorAll('[data-hint="morale"]').length;

describe("morale", () => {
  test("is on the Employees tab before the HQ and after it, and never on Innovation", async () => {
    await on("employees");
    await act(async () => { root = createRoot(host); root.render(<Sidebar className="" />); });
    expect(panels()).toBe(1);
    await act(async () => openHq());
    expect(panels()).toBe(1);
    await on("innovation");
    expect(useGlobalSettingsStore.getState().sidebarTab).toBe("innovation");
    expect(panels()).toBe(0);
  });

  test("its switch turns the map's Morale view on, and off again", async () => {
    await on("employees");
    await act(async () => { root = createRoot(host); root.render(<Sidebar className="" />); });
    const view = () => [...host.querySelectorAll<HTMLButtonElement>('[data-hint="morale"] button')].find((b) => /Morale view/.test(b.textContent ?? ""))!;
    await act(async () => view().click());
    expect(useWorldStore.getState().moodOverlay).toBe(true);
    expect(view().getAttribute("aria-pressed")).toBe("true");
    await act(async () => view().click());
    expect(useWorldStore.getState().moodOverlay).toBe(false);
  });
});
