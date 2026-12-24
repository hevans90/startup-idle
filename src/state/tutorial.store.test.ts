/** A TUTORIAL UNDER WAY keeps the card it had got to, for a page loaded again. */
import { beforeEach, expect, test } from "bun:test";

import { useTutorialStore } from "./tutorial.store";

beforeEach(() => useTutorialStore.getState().reset());

test("the card it had got to is kept until it is finished, and not into the next company", () => {
  const s = useTutorialStore.getState();
  s.reached("hiring", "Money");
  s.reached("hiring", "Homes");
  s.reached("desks", "Desks");
  expect(useTutorialStore.getState().at).toEqual({ hiring: "Homes", desks: "Desks" });
  s.see(["hiring"]);
  expect(useTutorialStore.getState().at).toEqual({ desks: "Desks" });
  s.newCompany(false);
  expect(useTutorialStore.getState().at).toEqual({});
});
