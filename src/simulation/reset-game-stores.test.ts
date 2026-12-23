import { describe, expect, test } from "bun:test";

import { useSessionStore } from "../state/session.store";
import { resetAllGameStores, resetRunStores } from "./reset-game-stores";

describe("a full wipe and the AI's standing orders", () => {
  test("the allowance, the focus and \"events off\" are the new game's own; a sale keeps them", () => {
    useSessionStore.setState({ aiShare: 0.75, aiFocus: "hands-off", mapEventsOff: true });
    resetRunStores();
    expect(useSessionStore.getState()).toMatchObject({ aiShare: 0.75, aiFocus: "hands-off", mapEventsOff: true });
    resetAllGameStores();
    expect(useSessionStore.getState()).toMatchObject({ aiShare: 0.2, aiFocus: "grow", mapEventsOff: false });
  });
});
