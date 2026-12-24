import { describe, expect, test } from "bun:test";

import { projectDef } from "../projects";
import { UPGRADES } from "../../state/upgrades.store";
import { EVENT_DEFS } from "../../world/events/defs";
import { useTutorialStore } from "../../state/tutorial.store";
import { TIPS, cardsFor, isGone, mapReading, nextTip, seenTip, sideOf, skipKey, stageOpen, standsBy, takenUp, urgentOver, waitsForMap, type TipState } from "./tips";

const state = (over: Partial<TipState> = {}): TipState => ({
  on: new Set(), run: true, map: true, loaded: true, tool: "inspect",
  owned: { intern: 0, vibe_coder: 0, "10x_dev": 0 }, upgrades: 0,
  works: new Set(), built: new Set(), sites: new Set(), ready: new Set(["garage"]),
  lots: 0, residents: 0, awaiting: 0, services: 0, offices: 0, worstCommute: 1, worstMood: 0, moodShown: false,
  labs: 0, racks: 0, ports: 0, levees: 0, atRisk: 0, wallsOpen: true, deskless: 0, hot: 0, pipes: 0, frostNear: false, heated: 0, wintered: false,
  events: new Set(), stage: null, pending: 0, offer: null, objective: false,
  season: "spring", weather: "dry", freezing: false, night: false, overflowed: false, nature: null, canSell: false, trunks: 0, sewered: 0, vibeBeds: 0, piped: false,
  canMandate: false, mandates: 0, bought: new Set(), oneKind: false,
  canManage: false, managed: 0, canPilot: false, piloted: false,
  ...over,
});

describe("the tutorials", () => {
  const tut = (id: string) => TIPS.find((t) => t.id === id)!;
  const titles = (id: string, s: TipState) => cardsFor(tut(id), s).map((c) => c.title);
  const hired = (intern = 1, vibe_coder = 0, x = 0) => ({ intern, vibe_coder, "10x_dev": x });

  test("a few, each a run of stages, every line short", () => {
    const ids = TIPS.map((t) => t.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(TIPS.length).toBeLessThanOrEqual(27);
    for (const id of ["map", "upgrades", "tool-sewer", "project-hq", "project-campus", "project-datacentre"]) expect(tut(id).cards.length).toBeGreaterThanOrEqual(3);
    for (const c of TIPS.flatMap((t) => t.cards)) {
      expect(c.title.length).toBeGreaterThan(0);
      for (const l of c.lines) expect(l.length).toBeLessThanOrEqual(200);
    }
  });

  test("the first company is one tutorial, from the map to people moved in, each stage done before the next", () => {
    expect(nextTip(state(), new Set()).show?.id).toBe("map");
    expect(titles("map", state())).toEqual(["The map", "Your first project", "Building it", "Hiring", "Money", "Homes", "Filling the Lot", "Moving in", "Morale"]);
    const t = tut("map").cards;
    expect(t.find((c) => c.title === "Your first project")!.until!(state({ sites: new Set(["garage"]) }))).toBe(true);
    expect(t.find((c) => c.title === "Hiring")!.until!(state({ owned: hired() }))).toBe(true);
  });

  test("begun again, it starts after the last stage already done", () => {
    expect(titles("map", state({ ready: new Set(), built: new Set(["garage"]) }))).toEqual(["Hiring", "Money", "Homes", "Filling the Lot", "Moving in", "Morale"]);
    expect(titles("map", state({ ready: new Set(), built: new Set(["garage"]), owned: hired(), lots: 2 }))).toEqual(["Filling the Lot", "Moving in", "Morale"]);
    expect(titles("map", state({ ready: new Set(), built: new Set(["garage"]), owned: hired(), lots: 2, awaiting: 1 }))).toEqual(["Moving in", "Morale"]);
  });

  test("the studio's tutorial runs from the first upgrade to a vibe coder hired", () => {
    expect(tut("upgrades").when(state({ upgrades: 1 }))).toBe(true);
    expect(titles("upgrades", state({ upgrades: 1 }))).toEqual(["Upgrades", "Micromanagement", "The Vibe Coder Studio", "Building it", "Beds for them", "Vibe coders"]);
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

  test("what a stage asks for is done once ordered: it does not go on asking while the crews are at it", () => {
    const card = (tip: string, title: string) => tut(tip).cards.find((c) => c.title === title)!;
    const at = (...defs: string[]) => state({ works: new Set(defs) });
    expect(card("tool-sewer", "A sewer trunk").until!(at("sewer"))).toBe(true);
    expect(card("project-campus", "Labs").until!(at("lab"))).toBe(true);
    expect(card("project-datacentre", "A rack").until!(at("rack"))).toBe(true);
    // One that may not have done it stands by till it is laid, and comes back if it did not.
    const joins = card("tool-sewer", "Connections");
    expect(standsBy(joins, state({ trunks: 0 }))).toBe(true);
    expect(standsBy(joins, state({ trunks: 5, works: new Set(["drain"]) }))).toBe(true);
    expect(standsBy(joins, state({ trunks: 5 }))).toBe(false);
    expect(standsBy(card("cooling", "Cooling"), state({ hot: 4, works: new Set(["main"]) }))).toBe(true);
    expect(standsBy(card("cooling", "Cooling"), state({ hot: 4, pipes: 6 }))).toBe(false);
    expect(standsBy(card("first-frost", "The first frost"), at("boiler"))).toBe(true);
  });

  test("the HQ has no site to choose: it rises on the garage's", () => {
    const said = (tip: string) => tut(tip).cards[tip === "project-hq" ? 0 : 1].lines.join(" ");
    expect(said("project-hq")).toContain("Press Build");
    expect(said("project-hq")).not.toContain("Choose its site");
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
    const flood = state({ events: new Set(["river-flood"]), atRisk: 2 });
    expect(t.when({ ...flood, wallsOpen: false })).toBe(false);
    expect(t.when({ ...flood, atRisk: 0 })).toBe(false);
    expect(t.when(flood)).toBe(true);
    // It goes with the flood, unseen, and comes back with the next; not while homes are still in its way.
    const card = t.cards[0], over = state({ atRisk: 2 });
    expect(isGone(t, card, flood)).toBe(false);
    expect(isGone(t, card, { ...flood, levees: 1 })).toBe(false);
    expect(isGone(t, card, over)).toBe(true);
    expect(isGone(t, card, { ...flood, atRisk: 0 })).toBe(true);
    expect(isGone(t, card, { ...flood, atRisk: 0, levees: 3 })).toBe(false);
    expect(nextTip(over, new Set(["map"])).settled).not.toContain("flood-walls");
    expect(nextTip(flood, new Set(["map", "events"])).show?.id).toBe("flood-walls");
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

  test("a main that waters a drinker will do, though a winter keeps some agents hot", () => {
    expect(tut("cooling").cards[0].until!(state({ hot: 3, pipes: 4, piped: true }))).toBe(true);
    expect(tut("cooling").cards[0].until!(state({ hot: 3, pipes: 4 }))).toBe(false);
  });

  test("an urgent lesson does not wait behind a card to do, which is taken up again where it stood", () => {
    const up = tut("upgrades"), seen = new Set(["map"]);
    expect(urgentOver(up, state({ upgrades: 1 }), seen)).toBeNull();
    expect(urgentOver(up, state({ upgrades: 1, deskless: 4 }), seen)?.id).toBe("desks");
    // Of two, the one that loses more; one no more urgent than what is up waits its turn.
    const cold = state({ deskless: 4, hot: 2, frostNear: true, lots: 3 });
    expect(urgentOver(up, cold, seen)?.id).toBe("first-frost");
    expect(urgentOver(tut("desks"), state({ deskless: 4, hot: 2 }), seen)).toBeNull();
    expect(urgentOver(tut("first-frost"), cold, seen)).toBeNull();
    expect(urgentOver(tut("first-frost"), state({ ...cold, events: new Set(["heatwave"]) }), seen)?.id).toBe("events");
    // Seen, or not able to be shown now: not again.
    expect(urgentOver(up, state({ deskless: 4 }), new Set(["map", "desks"]))).toBeNull();
    expect(urgentOver(up, state({ deskless: 4 }), seen, (t) => t.id !== "desks")).toBeNull();
    // Taken up again at the card it stepped back from, or at the next left if that was done meanwhile.
    const card = up.cards.find((c) => c.title === "The Vibe Coder Studio")!;
    expect(takenUp(up, card, state({ upgrades: 1 }))[0].title).toBe("The Vibe Coder Studio");
    expect(takenUp(up, card, state({ upgrades: 1, built: new Set(["garage", "studio"]) }))[0].title).not.toBe("The Vibe Coder Studio");
  });

  test("a card is on the side of a phone's screen it is done on", () => {
    const side = (id: string, title: string) => sideOf(tut(id).cards.find((c) => c.title === title)!);
    expect(side("map", "Hiring")).toBe("company");
    expect(side("map", "Your first project")).toBe("map");
    expect(side("cooling", "Cooling")).toBe("map");
  });

  test("nothing asks for innovation before there is any to spend: managers and the pilot wait for their price, not the HQ", () => {
    const seen = new Set(["map", "upgrades", "project-hq"]), open = state({ ready: new Set(), built: new Set(["garage", "hq"]) });
    expect(titles("project-hq", state())).toEqual(["Company HQ", "Building it", "Valuation"]);
    expect(nextTip(open, seen).show).toBeNull();
    expect(nextTip({ ...open, canManage: true }, seen).show?.id).toBe("managers");
    expect(nextTip({ ...open, canManage: true, managed: 1 }, seen).settled).toContain("managers");
    expect(nextTip({ ...open, canPilot: true }, seen).show?.id).toBe("pilot");
    expect(nextTip({ ...open, built: new Set(["garage", "hq", "datacentre"]), canPilot: true }, seen).settled).toContain("pilot");
    // Innovation is met with the kind that makes it.
    expect(titles("project-campus", state())).toEqual(["The Campus", "Building it", "10x devs", "Innovation", "Labs"]);
  });

  test("the vibe coder's introduction comes when their studio can be sited, and not before", () => {
    const up = tut("upgrades"), studio = up.cards.find((c) => c.title === "The Vibe Coder Studio")!;
    const bought = new Set(["intern_upgrade_1"]);
    // Micromanagement bought is that stage done, whatever else is going up; the studio waits for it to stand.
    const busy = state({ ready: new Set(), built: new Set(["garage"]), sites: new Set(["harbour"]), bought });
    expect(titles("upgrades", busy)[0]).toBe("The Vibe Coder Studio");
    expect(stageOpen(studio, busy)).toBe(false);
    expect(stageOpen(studio, { ...busy, sites: new Set(), ready: new Set(["studio"]) })).toBe(true);
    // Up, and another landmark begun first: it stands by. Its own begun: it is done.
    expect(standsBy(studio, busy)).toBe(true);
    expect(standsBy(studio, { ...busy, sites: new Set(["studio"]) })).toBe(false);
  });

  test("a founder held to one kind is told of no other: no garage, no studio, no campus", () => {
    const s = state({ oneKind: true, upgrades: 2, owned: hired(0, 20), built: new Set(["hq"]), bought: new Set(["vibe_coder_upgrade_2"]) });
    const under = { skipped: new Set<string>(), left: new Set(["map", "upgrades", "project-campus"]) };
    expect(nextTip(s, new Set()).show).toBeNull();
    expect(nextTip(s, new Set(), () => true, under).show).toBeNull();
    expect(nextTip({ ...s, oneKind: false, owned: hired(20) }, new Set(["map"])).show?.id).toBe("upgrades");
  });

  test("mandates are told of once the board would pass one, not with the HQ", () => {
    const seen = new Set(["map", "upgrades", "project-hq"]), open = state({ ready: new Set(), built: new Set(["garage", "hq"]) });
    expect(nextTip({ ...open, canMandate: true }, seen).show?.id).toBe("board-mandates");
    expect(nextTip({ ...open, canMandate: true, mandates: 1 }, seen).settled).toContain("board-mandates");
  });

  test("with no company, only a menu's", () => {
    const none = state({ run: false, map: false, loaded: false });
    for (const t of TIPS) expect(waitsForMap(t, none)).toBe(!t.menu);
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
    expect(titles("project-hq", built)[0]).toBe("Valuation");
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
