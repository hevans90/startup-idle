import { afterEach, beforeEach, describe, expect, test } from "bun:test";

import { LOG_MOST, NOTICE_MS, REPORT_MS, notice, report, useCommsStore } from "../../state/comms.store";
import { useWorldStore } from "../../state/world.store";
import { answerLine, type GameEvent } from "../../world/events/events";
import { startCommsBridge } from "./bridge";
import { DOCK_MOST, dockItems, eventAsks } from "./comms-dock";

// (Before each too: another file may have left its own reports up.)
beforeEach(() => useCommsStore.getState().reset());
afterEach(() => useCommsStore.getState().reset());
const c = () => useCommsStore.getState();

describe("comms", () => {
  test("a report is up for a while and kept in the log; a notice is up for a moment and not logged", () => {
    c().push({ kind: "report", text: "The garage has opened." }, 1000);
    c().push({ kind: "notice", text: "Not enough money" }, 1000);
    expect(c().live.map((e) => e.kind)).toEqual(["report", "notice"]);
    expect(c().log.map((e) => e.kind)).toEqual(["report"]);
    c().expire(1000 + NOTICE_MS);
    expect(c().live.map((e) => e.kind)).toEqual(["report"]);
    c().expire(1000 + REPORT_MS);
    expect(c().live).toEqual([]);
    expect(c().log).toHaveLength(1);
  });

  test("a sticky report stays till dismissed; alerts and transmissions are logged, not put up", () => {
    const id = report("", { from: "ai", title: "While you were out, the AI", lines: ["I built a node."], sticky: true });
    c().expire(Date.now() + 10 * REPORT_MS);
    expect(c().live).toHaveLength(1);
    c().dismiss(id);
    expect(c().live).toHaveLength(0);
    c().note({ kind: "alert", title: "Flood", text: "The river is rising." });
    c().note({ kind: "transmission", from: "ai", title: "Chapter 1", text: "I noticed your payroll…" });
    expect(c().live).toHaveLength(0);
    expect(c().log.map((e) => e.kind)).toEqual(["report", "alert", "transmission"]);
    notice("Can't build here");
    expect(c().log).toHaveLength(3);
  });

  test("an event is logged as it comes and as it ends: what it came to, what was chosen and by whom, and what it cost", () => {
    const stop = startCommsBridge();
    try {
      const e = {
        id: 9001, kind: "burst-main", phase: "warning", title: "A main is straining", text: "It is about to give.", where: { x: 0, y: 0 }, strikesAt: 1,
        choices: [{ id: "contractor", label: "Pay a contractor", price: 90 }, { id: "pour", label: "Let it pour" }],
      } as GameEvent;
      const set = (over: Partial<GameEvent>) => useWorldStore.getState().setEvents([{ ...e, ...over }]);
      set({});
      set({ phase: "active", chosen: "contractor", by: "default" });
      const over = { phase: "over", title: "Burst main", chosen: "contractor", by: "default", outcome: "The main is mended.", paid: 90 } as const;
      set(over);
      set({ ...over });
      expect(c().log.map((x) => [x.title, x.text, x.lines])).toEqual([
        ["A main is straining", "It is about to give.", undefined],
        ["Burst main", "The main is mended.", ["Unanswered, default taken: pay a contractor", "$90 paid"]],
      ]);
      expect(answerLine({ ...e, chosen: "pour", by: "you" })).toBe("You chose: let it pour");
      expect(answerLine({ ...e, chosen: "pour", by: "ai" })).toBe("The AI chose: let it pour");
      expect(answerLine(e)).toBeNull();
    } finally {
      stop();
      useWorldStore.setState({ events: [] });
    }
  });

  test("the log keeps the session's last few hundred", () => {
    for (let k = 0; k < LOG_MOST + 20; k++) c().note({ kind: "alert", text: `#${k}` });
    expect(c().log).toHaveLength(LOG_MOST);
    expect(c().log[0].text).toBe("#20");
  });

  test("the dock: what needs you most first, three at most, the rest counted", () => {
    expect(dockItems({ objective: true, offer: true, events: [{ id: 7, phase: "warning", asks: true }], reports: [1, 2] }))
      .toEqual({ shown: ["event:7", "quest:offer", "quest:tracker"], hidden: 2 });
    expect(dockItems({ objective: false, offer: false, events: [], reports: [3] })).toEqual({ shown: ["report:3"], hidden: 0 });
    expect(DOCK_MOST).toBe(3);
  });

  test("a phone's one card: what waits for an answer before the objective, and never folded; what is over after it", () => {
    const has = { objective: true, offer: false, events: [] as { id: number; phase: "warning" | "active" | "over"; asks: boolean }[], reports: [1] };
    expect(dockItems(has, 1)).toEqual({ shown: ["quest:tracker"], hidden: 1 });
    expect(dockItems({ ...has, events: [{ id: 7, phase: "warning", asks: true }] }, 1)).toEqual({ shown: ["event:7"], hidden: 2 });
    // Two events and the AI's request at once: each can be answered.
    expect(dockItems({ ...has, offer: true, events: [{ id: 8, phase: "warning", asks: true }, { id: 7, phase: "warning", asks: true }] }, 1))
      .toEqual({ shown: ["event:8", "event:7", "quest:offer"], hidden: 2 });
    // Answered, and under way: still before the objective, but behind what the AI asks. Over: after it.
    expect(dockItems({ ...has, events: [{ id: 7, phase: "active", asks: false }] }, 1).shown).toEqual(["event:7"]);
    expect(dockItems({ ...has, offer: true, events: [{ id: 7, phase: "active", asks: false }] }, 1).shown).toEqual(["quest:offer"]);
    expect(dockItems({ ...has, events: [{ id: 7, phase: "over", asks: false }] }, 1).shown).toEqual(["quest:tracker"]);
    expect(eventAsks({ phase: "warning" })).toBe(true);
    expect(eventAsks({ phase: "warning", chosen: "pump" })).toBe(false);
    expect(eventAsks({ phase: "over" })).toBe(false);
  });
});
