/** THE SIDEBAR'S TAB, lent to a lesson and given back — unless the player has chosen one since. @see tabKeeper */
import { describe, expect, test } from "bun:test";

import { tabKeeper } from "./tab-keeper";

const sidebar = (tab: string) => {
  const at = { tab };
  return { at, keeper: tabKeeper(() => at.tab, (t) => { at.tab = t; }) };
};

describe("a tab lent to a lesson", () => {
  test("goes back to the one the player was on, over as many cards as it had", () => {
    const { at, keeper } = sidebar("culture");
    keeper.open("employees");
    keeper.open("ai");
    expect(at.tab).toBe("ai");
    keeper.giveBack();
    expect(at.tab).toBe("culture");
  });

  test("a tab the player pressed since is theirs, the same one a card opened included", () => {
    const { at, keeper } = sidebar("culture");
    keeper.open("employees");
    at.tab = "ai"; keeper.chose();
    keeper.giveBack();
    expect(at.tab).toBe("ai");
    keeper.open("employees");
    keeper.chose();
    keeper.giveBack();
    expect(at.tab).toBe("employees");
  });
});
