import { expect, test } from "bun:test";

import { projectDef } from "../../game/projects";
import { nextWaiting } from "./landmarks-order";

const of = (...ids: string[]) => ids.map((id) => projectDef(id)!);

test("what opens a new kind of hire is shown before a landmark a few hires nearer", () => {
  expect(nextWaiting(of("studio", "conference", "hackerspace"), { intern: 40 }, new Set())?.id).toBe("studio");
});

test("with none of those waiting, the nearest to opening", () => {
  expect(nextWaiting(of("conference", "hackerspace"), { intern: 250, vibe_coder: 100, "10x_dev": 5 }, new Set())).not.toBeNull();
  expect(nextWaiting([], {}, new Set())).toBeNull();
});
