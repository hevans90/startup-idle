import { describe, expect, test } from "bun:test";

import { EVENT_DEFS } from "./defs";
import { EVENT_HEADCOUNT, FIRST_GAP, GAP, LATE_FOLLOW_UP, createDirector, dueFollowUp, eventStarted, pickEvent, queueFollowUp, tickDirector } from "./director";
import type { TownView } from "./events";

const town = (over: Partial<TownView> = {}): TownView => ({
  now: 0, income: 100, owned: {}, river: null, flooded: 0, overheated: 0, smoking: null, levee: null, evacuated: [], port: null,
  convoy: { calls: 0, earned: 0 }, routes: 0, door: null, studio: null, sale: null,
  diligence: { mood: 0, spills: 0, watered: null, mop: () => {} },
  drinkers: null, offices: null, site: null, junction: null, joint: null, manhole: null, district: null, hq: null, poach: null, viral: null, unhappy: null, datacentre: null, ...over,
});
const defs = Object.values(EVENT_DEFS);

describe("the director", () => {
  test("waits for a hundred people, then the first comes a few minutes after", () => {
    const d = createDirector();
    tickDirector(d, 1e6, EVENT_HEADCOUNT - 1);
    expect(d.gap).toBeNull();
    expect(pickEvent(d, town({ port: { x: 1, y: 1 } }), defs, false, 0)).toBeNull();
    tickDirector(d, 1, EVENT_HEADCOUNT);
    expect(d.gap).toBe(FIRST_GAP);
    tickDirector(d, FIRST_GAP, EVENT_HEADCOUNT);
    expect(pickEvent(d, town({ port: { x: 1, y: 1 } }), defs, false, 0)?.kind).toBe("convoy");
  });

  test("picks only those that can come, and none while one is under way", () => {
    const d = createDirector({ gap: 0, last: null });
    expect(pickEvent(d, town(), defs, false, 0.5)).toBeNull();
    expect(pickEvent(d, town({ river: { x: 0, y: 0 } }), defs, false, 0.99)?.kind).toBe("river-flood");
    expect(pickEvent(d, town({ river: { x: 0, y: 0 } }), defs, true, 0.5)).toBeNull();
  });

  test("the last one is less likely to come straight back", () => {
    const d = createDirector({ gap: 0, last: "convoy" });
    const v = town({ port: { x: 1, y: 1 }, river: { x: 0, y: 0 } });
    // Flood 1, convoy ¼: four in five rolls are the flood.
    expect(pickEvent(d, v, defs, false, 0.79)?.kind).toBe("river-flood");
    expect(pickEvent(d, v, defs, false, 0.81)?.kind).toBe("convoy");
  });

  test("one started puts the next off 15–25 minutes, and the clock is kept", () => {
    const d = createDirector({ gap: 0, last: null });
    eventStarted(d, "hackathon", 0);
    expect(d).toEqual({ gap: GAP[0], last: "hackathon", next: null });
    eventStarted(d, "hackathon", 1);
    expect(d.gap).toBe(GAP[1]);
    expect(createDirector(JSON.parse(JSON.stringify(d)))).toEqual(d);
    // An old save's pacing: started over.
    expect(createDirector({ convoy: 12 } as never)).toEqual({ gap: null, last: null, next: null });
  });

  test("a follow-up comes when it is due, ahead of the gap, once it can — and is kept with the company", () => {
    const d = createDirector({ gap: 600, last: null });
    queueFollowUp(d, "inspector", 1000, 300_000);
    const office = { x: 1, y: 1, id: 2, dirty: true, close: () => {} };
    expect(dueFollowUp(d, town({ now: 2000, offices: office }), defs, false)).toBeNull();
    expect(dueFollowUp(d, town({ now: 301_000 }), defs, false)).toBeNull();
    expect(dueFollowUp(d, town({ now: 301_000, offices: office }), defs, true)).toBeNull();
    expect(dueFollowUp(d, town({ now: 301_000, offices: office }), defs, false)?.kind).toBe("inspector");
    expect(createDirector(JSON.parse(JSON.stringify(d))).next).toEqual({ kind: "inspector", at: 301_000 });
  });

  test("one follow-up queued does not put out another: each comes in its turn, the soonest first, and both are kept", () => {
    const d = createDirector({ gap: 600, last: null });
    const office = { x: 1, y: 1, id: 2, dirty: true, close: () => {} }, port = { x: 4, y: 4 };
    // A sponsor's tall ship to come back in fifteen minutes; then an inspector's return in five, queued after it.
    queueFollowUp(d, "tall-ship", 0, 900_000);
    queueFollowUp(d, "inspector", 1000, 300_000);
    expect(d.next).toEqual({ kind: "inspector", at: 301_000 });
    expect(d.more).toEqual([{ kind: "tall-ship", at: 900_000 }]);
    expect(createDirector(JSON.parse(JSON.stringify(d)))).toEqual(d);
    // The same kind queued again takes its own place, not a second one.
    queueFollowUp(d, "inspector", 2000, 300_000);
    expect([d.next, ...(d.more ?? [])]).toEqual([{ kind: "inspector", at: 302_000 }, { kind: "tall-ship", at: 900_000 }]);
    // The inspector comes and is started (the scene clears `next`): the tall ship is the one waiting.
    expect(dueFollowUp(d, town({ now: 302_000, offices: office }), defs, false)?.kind).toBe("inspector");
    d.next = null;
    expect(dueFollowUp(d, town({ now: 303_000, offices: office }), defs, false)).toBeNull();
    expect(d.next).toEqual({ kind: "tall-ship", at: 900_000 });
    expect(d.more).toBeUndefined();
    // One due that cannot come does not hold up one behind it that can.
    const e = createDirector({ gap: 600, last: null });
    queueFollowUp(e, "inspector", 0, 1000);
    queueFollowUp(e, "convoy", 0, 2000);
    expect(dueFollowUp(e, town({ now: 5000, port }), defs, false)?.kind).toBe("convoy");
    expect(e.next).toEqual({ kind: "convoy", at: 2000 });
    expect(e.more).toEqual([{ kind: "inspector", at: 1000 }]);
  });

  test("one that fell due with the page shut comes a little after the load, not at it; one still to come keeps its time", () => {
    const now = 1_000_000;
    const d = createDirector({ gap: 600, last: null, next: { kind: "inspector", at: 5000 }, more: [{ kind: "convoy", at: 9000 }, { kind: "tall-ship", at: now + 700_000 }] }, now);
    expect(d.next).toEqual({ kind: "inspector", at: now + LATE_FOLLOW_UP });
    expect(d.more).toEqual([{ kind: "convoy", at: now + LATE_FOLLOW_UP }, { kind: "tall-ship", at: now + 700_000 }]);
    expect(createDirector(null, now)).toEqual({ gap: null, last: null, next: null });
  });

  test("the Hustler's luck weighs the opportunities, not the trouble", () => {
    const d = createDirector({ gap: 0, last: null });
    const v = town({ port: { x: 1, y: 1 }, river: { x: 0, y: 0 } });
    // Flood 1, convoy 1: half the rolls are the flood; lucky, the convoy 2: only a third.
    expect(pickEvent(d, v, defs, false, 0.4, 1)?.kind).toBe("river-flood");
    expect(pickEvent(d, v, defs, false, 0.4, 2)?.kind).toBe("convoy");
  });
});
