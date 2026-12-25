import { expect, test } from "bun:test";

import { projectDef } from "../../game/projects";
import { useFounderStore } from "../../state/founder.store";
import { nextUp, nextWaiting } from "./landmarks-order";

const of = (...ids: string[]) => ids.map((id) => projectDef(id)!);

test("what opens a new kind of hire is shown before a landmark a few hires nearer", () => {
  expect(nextWaiting(of("studio", "conference", "hackerspace"), { intern: 40 }, new Set())?.id).toBe("studio");
});

test("with none of those waiting, the nearest to opening", () => {
  expect(nextWaiting(of("conference", "hackerspace"), { intern: 250, vibe_coder: 100, "10x_dev": 5 }, new Set())).not.toBeNull();
  expect(nextWaiting([], {}, new Set())).toBeNull();
});

test("a founder of vibe coders alone is offered the HQ and the Agency, not the Garage and the Campus under them", () => {
  const ids = () => nextUp(new Set(), () => true).map((p) => p.id);
  expect(ids()).toContain("garage");
  expect(ids()).not.toContain("hq");
  useFounderStore.getState().chooseFounder("agentic_delusionist");
  try {
    expect(ids()).toEqual(expect.arrayContaining(["hq", "agency"]));
    for (const id of ["garage", "studio", "campus"]) expect(ids()).not.toContain(id);
    expect(nextUp(new Set(["garage", "hq"]), () => true).map((p) => p.id)).toContain("boardroom");
  } finally { useFounderStore.getState().reset(); }
});
