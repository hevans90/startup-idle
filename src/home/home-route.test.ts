import { beforeEach, describe, expect, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useFounderStore } from "../state/founder.store";
import { useGenerationStore } from "../state/generation.store";
import { usePrestigeStore } from "../state/prestige.store";
import { clearAllStorageExceptVersion, CURRENT_VERSION, useVersionStore } from "../state/version.store";
import { oldSave, opensOnHome, savedGame } from "./home-route";

describe("home: when it is shown", () => {
  test("a fresh open lands on home", () => {
    expect(opensOnHome("", false)).toBe(true);
    expect(opensOnHome("?fps", false)).toBe(true);
  });

  test("a reload of a tab already through it goes back to the game", () => {
    expect(opensOnHome("", true)).toBe(false);
  });

  test("the editor, a fixture and the kits are their own routes; ?play goes straight in", () => {
    for (const q of ["?world=1", "?fixture=river&nosave", "?uikit", "?questkit", "?play"]) expect(opensOnHome(q, false)).toBe(false);
  });
});

describe("home: the game there is to continue", () => {
  beforeEach(() => {
    resetAllGameStores();
    useVersionStore.setState({ version: CURRENT_VERSION });
  });

  test("nothing played: none", () => {
    expect(savedGame()).toBeNull();
  });

  test("a company founded: its founder, by name", () => {
    useFounderStore.getState().chooseFounder("neet");
    const save = savedGame();
    expect(save?.founder).toBe("NEET");
    expect(save?.generation).toBe(1);
  });

  test("between companies, one sold: a game, with no founder", () => {
    usePrestigeStore.setState({ exits: 2 });
    expect(savedGame()).toMatchObject({ founder: null, exits: 2 });
  });

  test("a later generation with nothing yet sold in it is still a game", () => {
    useGenerationStore.setState({ generation: 2 });
    expect(savedGame()?.generation).toBe(2);
  });

  test("a save from another version is none: the game wipes it as it opens", () => {
    useFounderStore.getState().chooseFounder("neet");
    useVersionStore.setState({ version: "0.0.1" });
    expect(savedGame()).toBeNull();
    // And home says which it is of, before the wipe and after it, through a new game too; and again nothing, with none.
    expect(oldSave()).toBe("0.0.1");
    clearAllStorageExceptVersion();
    resetAllGameStores();
    useVersionStore.setState({ version: CURRENT_VERSION });
    expect(oldSave()).toBe("0.0.1");
    localStorage.clear();
    expect(oldSave()).toBeNull();
  });

  test("a new game leaves nothing to continue", () => {
    useFounderStore.getState().chooseFounder("neet");
    usePrestigeStore.setState({ exits: 3 });
    resetAllGameStores();
    expect(savedGame()).toBeNull();
  });
});
