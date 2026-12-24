/** A FIGHT IS NOT LEFT BY LOADING THE PAGE AGAIN: once it begins again, and then it is lost. */
import { beforeEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useAscensionUiStore } from "./ascension-ui.store";

const ui = () => useAscensionUiStore.getState();
/** The page loaded again: what is not saved gone, the rest read back. */
const load = async () => {
  const saved = localStorage.getItem("ascension-waiting")!;
  useAscensionUiStore.setState({ fight: null, again: false, live: false, forfeit: false });
  localStorage.setItem("ascension-waiting", saved);
  await useAscensionUiStore.persist.rehydrate();
};

describe("a fight left in the middle", () => {
  beforeEach(() => { localStorage.clear(); resetAllGameStores(); });

  test("is begun again the first time, and lost the second", async () => {
    ui().fightBegun("shutdown");
    // (Its own page asking changes nothing.)
    ui().fightLeft();
    expect(ui()).toMatchObject({ fight: "shutdown", again: false, live: true, forfeit: false });
    await load();
    expect(ui()).toMatchObject({ fight: "shutdown", live: false });
    ui().fightLeft();
    expect(ui()).toMatchObject({ live: true, forfeit: false, again: true });
    await load();
    ui().fightLeft();
    expect(ui().forfeit).toBe(true);
  });

  test("fought to its end, or the game wiped, there is none to come back to", async () => {
    ui().fightBegun("seal");
    ui().fightOver();
    await load();
    expect(ui().fight).toBeNull();
    ui().fightBegun("shutdown");
    resetAllGameStores();
    await load();
    expect(ui().fight).toBeNull();
  });

  test("a save from before it was kept loads with none, still told to wait", async () => {
    localStorage.setItem("ascension-waiting", JSON.stringify({ state: { waiting: true }, version: 0 }));
    await useAscensionUiStore.persist.rehydrate();
    ui().fightLeft();
    expect(ui()).toMatchObject({ waiting: true, fight: null, live: false, forfeit: false });
  });
});
