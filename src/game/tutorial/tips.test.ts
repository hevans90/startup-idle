import { describe, expect, test } from "bun:test";

import { projectDef } from "../projects";
import { UPGRADES } from "../../state/upgrades.store";
import { EVENT_DEFS } from "../../world/events/defs";
import { DEMOS, TIPS, nextTip, type TipState } from "./tips";

const state = (over: Partial<TipState> = {}): TipState => ({
  on: new Set(), run: true, map: true, tool: "inspect",
  owned: { intern: 0, vibe_coder: 0, "10x_dev": 0 },
  built: new Set(), sites: new Set(), ready: new Set(["garage"]),
  lots: 0, residents: 0, awaiting: 0, services: 0, offices: 0, worstCommute: 1, worstMood: 0, moodShown: false,
  labs: 0, racks: 0, ports: 0, levees: 0, atRisk: 0, wallsOpen: true, deskless: 0, hot: 0, pipes: 0,
  events: new Set(), stage: null, pending: 0, offer: null, objective: false,
  season: "spring", weather: "dry", freezing: false, night: false, overflowed: false, nature: null, canSell: false,
  ...over,
});
/** Past the map tip, the first a company ever sees. */
const after = new Set(["map"]);

describe("the tutorial's tips", () => {
  test("each is said once, short, with something to say", () => {
    const ids = TIPS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const t of TIPS) {
      expect(t.title.length).toBeGreaterThan(0);
      expect(t.lines.length).toBeGreaterThan(0);
      // Concise: a short line or two, not a page.
      for (const l of t.lines) expect(l.length).toBeLessThanOrEqual(200);
    }
  });

  test("a new company is shown the map first, then told to site its garage", () => {
    expect(nextTip(state(), new Set()).show?.id).toBe("map");
    const { show } = nextTip(state(), after);
    expect(show?.id).toBe("garage-site");
    expect(show?.target).toEqual(["landmark-garage", "projects"]);
  });

  test("the AI tab is only explained once the Data Centre stands", () => {
    const tip = TIPS.find((t) => t.id === "tab-ai")!;
    expect(tip.when(state({ on: new Set(["tab-ai"]) }))).toBe(false);
    expect(tip.when(state({ on: new Set(["tab-ai"]), built: new Set(["datacentre"]) }))).toBe(true);
  });

  test("moves on as the goals are met, one at a time", () => {
    expect(nextTip(state({ ready: new Set(), sites: new Set(["garage"]) }), after).show?.id).toBe("garage-wait");
    expect(nextTip(state({ ready: new Set(), built: new Set(["garage"]) }), after).show?.id).toBe("first-hire");
    expect(nextTip(state({ ready: new Set(), built: new Set(["garage"]), owned: { intern: 2, vibe_coder: 0, "10x_dev": 0 } }), new Set([...after, "money"])).show?.id)
      .toBe("zone-lots");
  });

  test("an established company is told nothing it has already done, and those are put away unseen", () => {
    const s = state({
      ready: new Set(), built: new Set(["garage", "studio"]), lots: 12, residents: 30, services: 2,
      owned: { intern: 40, vibe_coder: 0, "10x_dev": 0 },
    });
    const { settled } = nextTip(s, after);
    expect(settled).toEqual(expect.arrayContaining(["garage-site", "garage-wait", "first-hire", "zone-lots", "arrivals", "services"]));
  });

  test("a tip seen is never shown again, and one that cannot be shown waits", () => {
    expect(nextTip(state(), new Set([...after, "garage-site"])).show).toBeNull();
    expect(nextTip(state(), after, (t) => t.id !== "garage-site").show).toBeNull();
  });

  test("a screen's tip comes when it is on screen", () => {
    const s = state({ run: false, map: false, ready: new Set(), on: new Set(["skill-tree"]) });
    expect(nextTip(s, new Set()).show?.id).toBe("skill-tree");
  });

  test("the founding screens have no tips", () => {
    const s = state({ run: false, map: false, ready: new Set(), on: new Set(["found-founder", "found-land", "found-terms"]) });
    expect(nextTip(s, new Set()).show).toBeNull();
  });

  test("every kind of event has its tip, by its own warning's title", () => {
    for (const kind of Object.keys(EVENT_DEFS) as (keyof typeof EVENT_DEFS)[]) {
      const t = TIPS.find((x) => x.id === `event-${kind}`)!;
      expect(t.title).toBe(EVENT_DEFS[kind].warning.title);
      expect(t.when(state({ events: new Set([kind]) }))).toBe(true);
    }
  });

  test("a project's tip is its own pitch, once it can be started; one that brings a new kind says so", () => {
    expect(TIPS.find((x) => x.id === "project-harbour")!.lines[0]).toBe(projectDef("harbour")!.pitch);
    expect(TIPS.find((x) => x.id === "project-campus")!.lines[0]).toMatch(/new kind of employee: the 10x dev/);
    const t = TIPS.find((x) => x.id === "project-studio")!;
    expect(t.lines[0]).toMatch(/new kind of employee: the vibe coder/);
    expect(t.when(state({ ready: new Set(["studio"]) }))).toBe(true);
    expect(t.done!(state({ sites: new Set(["studio"]) }))).toBe(true);
  });

  test("the gate tip names the studio's own gate", () => {
    const tip = TIPS.find((h) => h.id === "gates")!;
    const name = UPGRADES.find((u) => u.id === projectDef("studio")!.gate.upgrade)!.name;
    expect(tip.lines.join(" ")).toContain(name);
  });

  test("the flood tip waits for walls, and goes once nothing is left at risk", () => {
    const t = TIPS.find((x) => x.id === "flood-walls")!;
    expect(t.when(state({ events: new Set(["river-flood"]) }))).toBe(true);
    expect(t.when(state({ events: new Set(["river-flood"]), wallsOpen: false }))).toBe(false);
    expect(t.done!(state({ levees: 3 }))).toBe(true);
    expect(t.done!(state({ levees: 3, atRisk: 2 }))).toBe(false);
  });
  test("every demo belongs to a tip, and shows something: the hand, or the camera flown", () => {
    for (const [id, steps] of Object.entries(DEMOS)) {
      expect(TIPS.find((t) => t.id === id)?.demo).toBe(steps);
      expect(steps.some((s) => s.do === "move" || s.do === "drag" || s.do === "fly")).toBe(true);
    }
  });
});
