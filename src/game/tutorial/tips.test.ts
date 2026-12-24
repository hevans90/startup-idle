import { describe, expect, test } from "bun:test";

import { projectDef } from "../projects";
import { UPGRADES } from "../../state/upgrades.store";
import { EVENT_DEFS } from "../../world/events/defs";
import { useTutorialStore } from "../../state/tutorial.store";
import { TIPS, cardsFor, mapReading, nextTip, seenTip, skipKey, waitsForMap, type TipState } from "./tips";

const state = (over: Partial<TipState> = {}): TipState => ({
  on: new Set(), run: true, map: true, loaded: true, tool: "inspect",
  owned: { intern: 0, vibe_coder: 0, "10x_dev": 0 }, upgrades: 0,
  built: new Set(), sites: new Set(), ready: new Set(["garage"]),
  lots: 0, residents: 0, awaiting: 0, services: 0, offices: 0, worstCommute: 1, worstMood: 0, moodShown: false,
  labs: 0, racks: 0, ports: 0, levees: 0, atRisk: 0, wallsOpen: true, deskless: 0, hot: 0, pipes: 0, frostNear: false, heated: 0, wintered: false,
  events: new Set(), stage: null, pending: 0, offer: null, objective: false,
  season: "spring", weather: "dry", freezing: false, night: false, overflowed: false, nature: null, canSell: false, trunks: 0, sewered: 0,
  ...over,
});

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

  test("the map is up once its loading screen has lifted and its camera is there, not once its component has mounted", () => {
    const mounted = { run: true, playing: true, hidden: false, lifted: false, camera: false, still: false };
    expect(mapReading(mounted)).toEqual({ map: false, loaded: false });
    // (The camera made under the loading screen; the screen lifted by its time limit with no camera yet.)
    expect(mapReading({ ...mounted, camera: true })).toEqual({ map: false, loaded: false });
    expect(mapReading({ ...mounted, lifted: true })).toEqual({ map: false, loaded: false });
    expect(mapReading({ ...mounted, lifted: true, camera: true })).toEqual({ map: true, loaded: true });
    // On a phone's other tab: loaded, not in sight. Put away as a picture: nothing to wait for.
    expect(mapReading({ ...mounted, lifted: true, camera: true, hidden: true })).toEqual({ map: false, loaded: true });
    expect(mapReading({ ...mounted, still: true })).toEqual({ map: false, loaded: true });
    expect(mapReading({ ...mounted, run: false, lifted: true, camera: true })).toEqual({ map: false, loaded: false });
  });

  test("no tip in a company before its map has loaded: none about the map, and none that would stop the game", () => {
    const loading = state({ ...mapReading({ run: true, playing: true, hidden: false, lifted: false, camera: false, still: false }), upgrades: 1, on: new Set(["map", "skill-tree"]) });
    for (const t of TIPS) expect(waitsForMap(t, loading)).toBe(true);
    expect(nextTip(loading, new Set(), (t) => !waitsForMap(t, loading)).show).toBeNull();
    const up = state({ on: new Set(["map"]) });
    expect(nextTip(up, new Set(), (t) => !waitsForMap(t, up)).show?.id).toBe("map");
    // On the other tab: the map's own tips wait, the rest do not. Outside a company nothing is waited for.
    const away = state({ map: false });
    expect(waitsForMap(tut("map"), away)).toBe(true);
    expect(waitsForMap(tut("skill-tree"), away)).toBe(false);
    expect(waitsForMap(tut("skill-tree"), state({ run: false, map: false, loaded: false }))).toBe(false);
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

  test("the cooling tutorial waits for agents running hot: not put away at the first look of a game, shown when they do, done once piped and cool", () => {
    expect(nextTip(state(), new Set()).settled).toEqual([]);
    expect(titles("cooling", state())).toEqual(["Cooling"]);
    const hot = state({ hot: 5 });
    expect(nextTip(hot, new Set(["map"])).show?.id).toBe("cooling");
    expect(tut("cooling").cards[0].until!(hot)).toBe(false);
    expect(tut("cooling").cards[0].until!(state({ pipes: 4 }))).toBe(true);
    expect(nextTip(state({ pipes: 4 }), new Set()).settled).toContain("cooling");
  });

  test("a stage skipped is that stage only: the rest comes once it is done, and other tutorials meanwhile", () => {
    const map = tut("map"), building = map.cards.find((c) => c.title === "Building it")!;
    const broken = { skipped: new Set([skipKey(map, building)]), left: new Set(["map"]) };
    const next = (s: TipState) => nextTip(s, new Set(), () => true, broken);
    const going = state({ ready: new Set(), sites: new Set(["garage"]) });
    expect(next(going)).toEqual({ show: null, settled: [] });
    expect(next(state({ ...going, upgrades: 1 })).show?.id).toBe("upgrades");
    const open = state({ ready: new Set(), built: new Set(["garage"]) });
    expect(next(open).show?.id).toBe("map");
    expect(titles("map", open)[0]).toBe("Hiring");
  });

  test("a landmark's tutorial, broken off, goes on once it stands, though it is no longer ready to build", () => {
    const hq = tut("project-hq"), broken = { skipped: new Set([skipKey(hq, hq.cards[1])]), left: new Set(["project-hq"]) };
    const up = state({ ready: new Set(), sites: new Set(["hq"]) }), built = state({ ready: new Set(), built: new Set(["garage", "hq"]) });
    expect(nextTip(up, new Set(["map"]), () => true, broken).show).toBeNull();
    expect(nextTip(built, new Set(["map"]), () => true, broken).show?.id).toBe("project-hq");
    expect(titles("project-hq", built)[0]).toBe("Managers");
    // Never begun, it is put away as before; and in a new company it waits for its moment again.
    expect(nextTip(built, new Set(["map"])).settled).toContain("project-hq");
    expect(nextTip(state({ ready: new Set() }), new Set(["map"]), () => true, { skipped: new Set(), left: broken.left }).show).toBeNull();
  });

  test("tutorials turned on again bring back what was skipped, and not what was finished", () => {
    const t = useTutorialStore.getState();
    t.reset();
    t.see(["upgrades"]);
    t.leave("map", "map/Building it");
    t.setOff(true);
    expect(useTutorialStore.getState().skipped).toEqual(["map/Building it"]);
    t.setOff(false);
    const { seen, skipped, left } = useTutorialStore.getState();
    expect({ seen, skipped, left }).toEqual({ seen: ["upgrades"], skipped: [], left: ["map"] });
    const going = state({ ready: new Set(), sites: new Set(["garage"]) });
    expect(nextTip(going, new Set(seen), () => true, { skipped: new Set(skipped), left: new Set(left) }).show?.id).toBe("map");
    expect(titles("map", going)[0]).toBe("Building it");
    t.reset();
  });

  test("the first frost is told of before it comes, once there is a building to heat, and done by heating one or by a winter over", () => {
    const t = tut("first-frost"), near = state({ frostNear: true, lots: 3 });
    expect(t.when(state({ lots: 3 }))).toBe(false);
    expect(t.when(state({ frostNear: true }))).toBe(false);
    expect(nextTip(near, new Set(["map"])).show?.id).toBe("first-frost");
    expect(t.cards[0].until!(near)).toBe(false);
    expect(t.cards[0].until!(state({ ...near, heated: 1 }))).toBe(true);
    expect(nextTip(state({ wintered: true }), new Set()).settled).toContain("first-frost");
  });

  test("a landmark's building stage names every kind that leaves its desks for it", () => {
    const SAID = { intern: "interns", vibe_coder: "vibe coders", "10x_dev": "10x devs" } as const;
    for (const [tip, id] of [["upgrades", "studio"], ["project-campus", "campus"], ["project-datacentre", "datacentre"]] as const) {
      const line = tut(tip).cards.find((c) => c.title === "Building it")!.lines[0];
      for (const kind of projectDef(id)!.builders) expect(line).toContain(SAID[kind as keyof typeof SAID]);
      for (const [kind, said] of Object.entries(SAID)) if (!projectDef(id)!.builders.includes(kind as never)) expect(line).not.toContain(said);
    }
  });

  test("a demo only on a stage to read, and it shows something", () => {
    for (const c of TIPS.flatMap((t) => t.cards)) {
      if (!c.demo?.length) continue;
      expect(c.until).toBeUndefined();
      expect(c.demo.some((s) => s.do === "move" || s.do === "drag" || s.do === "fly")).toBe(true);
    }
  });
});
