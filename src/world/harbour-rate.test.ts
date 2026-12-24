/** WHAT THE PORTS EARN A SECOND, kept for the time away, is of the time their boats moved: standing still is not a minute without a call. */
import { afterEach, expect, test } from "bun:test";

import { resetAllGameStores } from "../simulation/reset-game-stores";
import { useSessionStore } from "../state/session.store";
import { getExports } from "../state/world.store";
import { recordCall } from "./boats/exports";
import { createGrid, fillTerrain } from "./grid";
import { stepHarbour } from "./step-world";
import type { WaterField } from "./water/field";

afterEach(resetAllGameStores);

test("a pause or a hidden tab leaves the rate as it was; a minute of play with no call takes it to nought", () => {
  const g = createGrid(24, 24);
  fillTerrain(g, 1);
  const field = { columns: { w: 24, h: 24, depth: new Float32Array(576), bed: new Float32Array(576) } } as unknown as WaterField;
  const run = (seconds: number, dt = 1) => { for (let k = 0; k < seconds; k++) stepHarbour(g, field, dt, true); };
  const rate = () => useSessionStore.getState().portIncomePerSecond;
  run(1);
  recordCall(getExports(), 1, 6000, 50_000);
  run(62);
  expect(rate()).toBe(100);
  // Frames with nothing moving in them, however many.
  run(5000, 0);
  expect(rate()).toBe(100);
  run(60);
  expect(rate()).toBe(0);
});
