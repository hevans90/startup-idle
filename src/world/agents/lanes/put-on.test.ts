/** NOBODY PUT DOWN ON TOP OF ANYBODY: a vehicle set off where another stands waits out of sight till there is room. @see town putOn */
import { expect, test } from "bun:test";

import { createNetwork } from "../../roads/network";
import { createTown, sendOnJob, setTownCaps, stepTown, townCaps } from "../town";
import { crossroads, overlap } from "./traffic.test-kit";

test("two sent from one door at once: the second held till the first has gone on, and never on top of it", () => {
  const was = { ...townCaps };
  setTownCaps({ cars: 0, people: 0, every: 1 });
  try {
    const g = crossroads(1, 1), net = createNetwork(g), t = createTown();
    stepTown(t, g, net, 0, 1 / 20);
    // (Door to door, well in from the rim: the buses come on at the gateways.)
    const doors = t.places.filter((p) => p.kind === "door"), from = doors[0], to = doors.find((p) => p.net === from.net && Math.hypot(p.x - from.x, p.y - from.y) > 8)!;
    const a = sendOnJob(t, g, "truck", from, to, { site: 1, role: "truck" })!;
    const b = sendOnJob(t, g, "truck", from, to, { site: 1, role: "truck" })!;
    expect(a.held).toBeFalsy();
    expect(b.held).toBe(true);
    let released = -1;
    for (let k = 0; k < 20 * 30 && t.movers.includes(a); k++) {
      stepTown(t, g, net, 0, 1 / 20);
      if (!b.held && released < 0) released = k;
      if (!b.held) expect(overlap(a, b)).toBe(false);
    }
    expect(released).toBeGreaterThan(0);
  } finally { setTownCaps(was); }
});
