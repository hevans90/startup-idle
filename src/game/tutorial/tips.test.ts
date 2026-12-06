import { describe, expect, test } from "bun:test";

import { projectDef } from "../projects";
import { UPGRADES } from "../../state/upgrades.store";
import { EVENT_DEFS } from "../../world/events/defs";
import { TIPS, cardsFor, nextTip, seenTip, type TipState } from "./tips";

const state = (over: Partial<TipState> = {}): TipState => ({
  on: new Set(), run: true, map: true, tool: "inspect",
  owned: { intern: 0, vibe_coder: 0, "10x_dev": 0 }, upgrades: 0,
  built: new Set(), sites: new Set(), ready: new Set(["garage"]),
  lots: 0, residents: 0, awaiting: 0, services: 0, offices: 0, worstCommute: 1, worstMood: 0, moodShown: false,
  labs: 0, racks: 0, ports: 0, levees: 0, atRisk: 0, wallsOpen: true, deskless: 0, hot: 0, pipes: 0,
  events: new Set(), stage: null, pending: 0, offer: null, objective: false,
  season: "spring", weather: "dry", freezing: false, night: false, overflowed: false, nature: null, canSell: false, trunks: 0, sewered: 0,
  ...over,
});
/** Past the map tip, the first a company ever sees. */
const after = new Set(["map"]);

describe("the tutorials", () => {
  const tut = (id: string) => TIPS.find((t) => t.id === id)!;
  const titles = (id: string, s: TipState) => cardsFor(tut(id), s).map((c) => c.title);
  const hired = (intern = 1, vibe_coder = 0, x = 0) => ({ intern, vibe_coder, "10x_dev": x });

  test("a few, each a run of stages, every line short", () => {
    const ids = TIPS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TIPS.length).toBeLessThanOrEqual(25);
    for (const id of ["map", "upgrades", "tool-sewer", "project-hq", "project-campus", "project-datacentre"]) expect(tut(id).cards.length).toBeGreaterThanOrEqual(3);
    for (const c of TIPS.flatMap((t) => t.cards)) {
      expect(c.title.length).toBeGreaterThan(0);
      for (const l of c.lines) expect(l.length).toBeLessThanOrEqual(200);
    }
  });

  test("the first company is one tutorial, from the map to people moved in, each stage done before the next", () => {
    expect(nextTip(state(), new Set()).show?.id).toBe("map");
    expect(titles("map", state())).toEqual(["The map", "Your first project", "Building it", "Hiring", "Money", "Homes", "Moving in", "Morale"]);
    const t = tut("map").cards;
    expect(t.find((c) => c.title === "Your first project")!.until!(state({ sites: new Set(["garage"]) }))).toBe(true);
    expect(t.find((c) => c.title === "Hiring")!.until!(state({ owned: hired() }))).toBe(true);
  });

  test("begun again, it starts after the last stage already done", () => {
    expect(titles("map", state({ ready: new Set(), built: new Set(["garage"]) }))).toEqual(["Hiring", "Money", "Homes", "Moving in", "Morale"]);
    expect(titles("map", state({ ready: new Set(), built: new Set(["garage"]), owned: hired(), lots: 2 }))).toEqual(["Moving in", "Morale"]);
  });

  test("the studio's tutorial runs from the first upgrade to a vibe coder hired", () => {
    expect(tut("upgrades").when(state({ upgrades: 1 }))).toBe(true);
    expect(titles("upgrades", state({ upgrades: 1 }))).toEqual(["Upgrades", "Micromanagement", "The Vibe Coder Studio", "Building it", "Vibe coders", "Innovation"]);
    const name = UPGRADES.find((u) => u.id === projectDef("studio")!.gate.upgrade)!.name;
    expect(tut("upgrades").cards[1].title).toBe(name);
    expect(tut("upgrades").cards[2].lines[0]).toMatch(/new kind of employee: the vibe coder/);
  });

  test("slop: a trunk, then a connection", () => {
    const t = tut("tool-sewer");
    expect(titles("tool-sewer", state({ on: new Set(["tool-sewer"]) }))).toEqual(["Slop", "A sewer trunk", "Connections"]);
    expect(titles("tool-sewer", state({ trunks: 5 }))).toEqual(["Connections"]);
    expect(t.done!(state({ sewered: 1 }))).toBe(true);
  });

  test("a stage on a sidebar tab opens it", () => {
    expect(tut("map").cards.find((c) => c.title === "Hiring")?.tab).toBe("employees");
    expect(tut("project-datacentre").cards.find((c) => c.title === "Training")?.tab).toBe("ai");
  });

  test("an established company is told nothing it has done already, and those are put away unseen", () => {
    const s = state({ ready: new Set(), built: new Set(["garage", "studio"]), lots: 12, residents: 30, owned: hired(40, 2) });
    expect(nextTip(s, new Set()).settled).toEqual(expect.arrayContaining(["map", "upgrades"]));
  });

  test("a player who saw the old tips has seen the tutorials they became", () => {
    expect(seenTip(tut("events"), new Set(["event-heatwave"]))).toBe(true);
    expect(seenTip(tut("map"), new Set(["zone-lots"]))).toBe(true);
    expect(seenTip(tut("project-datacentre"), new Set(["tab-ai"]))).toBe(true);
  });

  test("one that cannot be shown waits; a screen's comes when it is on screen; the founding screens have none", () => {
    expect(nextTip(state(), new Set(), (t) => t.id !== "map").show).toBeNull();
    expect(nextTip(state({ run: false, map: false, ready: new Set(), on: new Set(["skill-tree"]) }), new Set()).show?.id).toBe("skill-tree");
    expect(nextTip(state({ run: false, map: false, ready: new Set(), on: new Set(["found-founder", "found-land", "found-terms"]) }), new Set()).show).toBeNull();
  });

  test("one card for every kind of event, the first time any comes", () => {
    for (const kind of Object.keys(EVENT_DEFS) as (keyof typeof EVENT_DEFS)[]) expect(tut("events").when(state({ events: new Set([kind]) }))).toBe(true);
  });

  test("the flood stage waits for walls, and is done once nothing is left at risk", () => {
    const t = tut("flood-walls");
    expect(t.when(state({ events: new Set(["river-flood"]), wallsOpen: false }))).toBe(false);
    expect(t.cards[0].until!(state({ levees: 3 }))).toBe(true);
    expect(t.cards[0].until!(state({ levees: 3, atRisk: 2 }))).toBe(false);
  });

  test("a demo only on a stage to read, and it shows something", () => {
    for (const c of TIPS.flatMap((t) => t.cards)) {
      if (!c.demo?.length) continue;
      expect(c.until).toBeUndefined();
      expect(c.demo.some((s) => s.do === "move" || s.do === "drag" || s.do === "fly")).toBe(true);
    }
  });
});
