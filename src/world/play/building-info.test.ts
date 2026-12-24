import { describe, expect, test } from "bun:test";

import type { Structure } from "../grid";
import { infoFor, type InfoContext } from "./building-info";
import { AGENTS_A_RACK, agentsARack } from "../../game/agents";
import { ENGINE_RACK } from "../../game/natures";
import { useGenerationStore } from "../../state/generation.store";
import { LAB_SHARE } from "../projects/labs";
import { NEEDS } from "../agents/needs";

const ctx = (over: Partial<InfoContext> = {}): InfoContext => ({
  perHead: { intern: 2 }, arriving: new Map(), alongside: new Map(), queued: new Map(), stalled: new Set(), earning: new Map(), residents: new Map(), commutes: new Map(), coverage: new Map(), moods: new Map(),
  money: (n) => `$${n}`, ...over,
});
const at = (def: string, extra: Partial<Structure> = {}): Structure => ({ id: 7, def, x: 0, y: 0, w: 1, h: 1, ...extra });

describe("a building's label", () => {
  test("a house says who lives there, what they earn, and who is coming", () => {
    const moods = new Map([[7, { total: 4, parts: [{ why: "café", points: 4 }] }]]);
    const info = infoFor(at("kit:intern.t1", { residents: 3 }), ctx({ arriving: new Map([[7, 2]]), moods }))!;
    expect(info.title).toBe("Intern house II");
    // III at 10, and with no park its crowding counts against it: 4 − 6.
    expect(info.lines.map((l) => l.text)).toEqual(["3/5 interns living here", "Earns $6/s", "Grows with food or nightlife near", "Desirability +4 · content", "café +4", "2 on the way"]);
  });

  test("a house that lacks something says what the town is waiting for", () => {
    const said = (asked: InfoContext["asked"]) => infoFor(at("kit:intern.t1", { residents: 3 }), ctx({ asked, moods: new Map([[7, { total: 4, parts: [] }]]) }))!.lines.map((l) => l.text);
    expect(said(() => ({ want: new Map([["food", 4]]) }))).toContain("Town opens one at 6 wanting · 4 now");
    expect(said(() => ({ want: new Map([["food", 9]]) }))).toContain("Town opens one soon");
    expect(said(() => ({ want: new Map([["food", 9]]), full: "food" }))).toContain("No free lot near for food");
  });

  test("a damaged building says how long in hours and minutes, and how many the crew sees to first", () => {
    const said = infoFor(at("kit:intern.t1", { residents: 3 }), ctx({ repairedIn: () => 3600, queueAhead: () => 19, damagedAs: () => "Flood damaged" }))!.lines.map((l) => l.text);
    expect(said.find((l) => l.startsWith("Flood damaged · 19 before it · repaired in "))).toBeDefined();
    expect(said.some((l) => l.includes("3600"))).toBe(false);
  });

  test("an empty lot is a lot, and says how many beds are free", () => {
    const info = infoFor(at("kit:vibe_coder.t0", { residents: 0 }), ctx())!;
    expect(info.title).toBe("Vibe coder lot");
    expect(info.lines.map((l) => l.text)).toEqual(["0/2 vibe coders living here", "2 beds free"]);
  });

  test("one bed free is one bed", () => {
    const info = infoFor(at("kit:vibe_coder.t0", { residents: 1 }), ctx())!;
    expect(info.lines.map((l) => l.text)).toContain("1 bed free");
  });

  test("a rack says what a rack holds now, not what it held at first", () => {
    const was = useGenerationStore.getState().nature;
    try {
      useGenerationStore.setState({ nature: { id: "engine", level: 2 } });
      expect(agentsARack()).toBe(AGENTS_A_RACK + ENGINE_RACK[2]);
      expect(infoFor(at("rack"), ctx())!.lines[0].text).toBe(`Runs ${agentsARack()} AI agents`);
    } finally {
      useGenerationStore.setState({ nature: was });
    }
  });

  test("a lab doubled says which building it stands beside", () => {
    const pct = Math.round(2 * LAB_SHARE * 100);
    expect(infoFor(at("lab"), ctx({ labsNear: new Map([[7, "Data Centre"]]) }))!.lines[0].text).toBe(`Innovation +${pct}%, beside the Data Centre`);
    expect(infoFor(at("lab"), ctx({ labsNear: new Map() }))!.lines[0].text).toBe(`Innovation +${pct / 2}%`);
  });

  test("earnings are left out when nobody knows them", () => {
    const info = infoFor(at("kit:10x_dev.t0", { residents: 1 }), ctx())!;
    expect(info.lines.some((l) => l.text.startsWith("Earns"))).toBe(false);
  });

  test("a site says how far it has got, and when it is stalled", () => {
    const build = { done: 300, need: 600, delivered: 3, deliveries: 8, cost: 400, priority: 2 as const, updatedAt: 0 };
    const info = infoFor(at("studio", { w: 3, h: 2, build }), ctx({ stalled: new Set([7]) }))!;
    expect(info.lines.map((l) => l.text)).toEqual(["50% built", "Stalled"]);
  });

  test("a finished project says what it opened and where a click goes", () => {
    const info = infoFor(at("hq", { w: 3, h: 3 }), ctx())!;
    expect(info.lines.map((l) => l.text)).toEqual(["Click for Innovation"]);
  });

  test("a seaport counts its boats", () => {
    const info = infoFor(at("seaport-2", { w: 3, h: 2 }),
      ctx({ alongside: new Map([[7, 1]]), queued: new Map([[7, 2]]), earning: new Map([[7, 60]]) }))!;
    expect(info.lines.map((l) => l.text)).toEqual(["1/2 alongside · 2 waiting", "Earning $60/min"]);
  });
});

describe("mood on the labels", () => {
  test("a house says how happy it is, and what weighs on it most", () => {
    const moods = new Map([[7, { total: -12, parts: [{ why: "café", points: 4 }, { why: "long commute", points: -12 }, { why: "unmet needs", points: -4 }] }]]);
    const info = infoFor(at("kit:intern.t1", { residents: 3 }), ctx({ moods }))!;
    const said = info.lines.map((l) => l.text);
    expect(said).toContain("Desirability −12 · unhappy");
    expect(said).toContain("long commute −12 · café +4 · unmet needs −4");
  });

  test("a happy house still says what weighs on it, and one with a bed free that it grows when full", () => {
    const parts = [{ why: "café", points: 14 }, { why: "floods here", points: -8 }, { why: "park near", points: 20 }];
    const said = infoFor(at("kit:intern.t1", { residents: 3 }), ctx({
      moods: new Map([[7, { total: 26, parts }]]), coverage: new Map([[7, new Set(NEEDS.intern)]]),
    }))!.lines.map((l) => l.text);
    expect(said).toContain("park near +20 · café +14 · floods here −8");
    expect(said).toContain("Grows when full");
  });

});
