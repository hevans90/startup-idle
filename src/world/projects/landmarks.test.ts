import { afterAll, describe, expect, test } from "bun:test";

import { LANDMARKS, PROJECTS, projectDef, tierBelow, tiersIn } from "../../game/projects";
import { housingCapacity } from "../../game/housing";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx } from "../grid";
import { structureDef } from "../structures/def";
import { placeCommand, validatePlacement } from "../structures/place";
import { placesOf } from "../agents/roads";
import { createTown } from "../agents/town";
import { ensureFleet } from "../fleet/fleet";
import { deserializeWorld, serializeWorld } from "../io/serialize";
import { createNetwork } from "../roads/network";
import { builtProjects, siteOf, startUpgradeCommand, upgradeFrom } from "./works";
import { useWorldStore } from "../../state/world.store";
import { WORKPLACES } from "../agents/commute";

// (Not left playing for the files after it.)
afterAll(() => useWorldStore.setState({ playing: false }));

/** A road along row 5, and a building north of it. */
function street(def: string, w?: number, h?: number) {
  const g = createGrid(20, 12);
  fillTerrain(g, 1);
  for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
  const d = structureDef(def)!;
  const shaped = w ? { ...d, footprint: { w, h: h! } } : d;
  commit(g, createHistory(), placeCommand(g, shaped, 6, 5 - shaped.footprint.h)!);
  return { g, s: [...g.structures.values()][0] };
}

describe("the yard's gate", () => {
  /** A road along row 8 of a bare map. */
  const road = () => { const g = createGrid(24, 16); fillTerrain(g, 1); for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 8)] = 1; return g; };
  const garage = structureDef("garage")!;

  /** A road up column 8 of a bare map: the street as half of all maps have it. */
  const roadUp = () => { const g = createGrid(24, 16); fillTerrain(g, 1); for (let y = 0; y < g.h; y++) g.paved[idx(g, 8, y)] = 1; return g; };

  test("opens on a road: in front of the plot, or behind it and the yard turned to face it; with no road at any gate it is refused", () => {
    const g = road();
    // North of the road, its front on it: the gate's tile is road.
    expect(validatePlacement(g, garage, 4, 5, { needsRoad: true })).toMatchObject({ ok: true });
    expect(validatePlacement(g, garage, 4, 5, { needsRoad: true }).facing).toBeUndefined();
    // South of it, its back on it: the yard faces the back.
    expect(validatePlacement(g, garage, 4, 9, { needsRoad: true })).toMatchObject({ ok: true, facing: "N" });
    // Beside a road and no gate on it, front, back or turned: a stub of road under the far end of its house.
    const stub = createGrid(24, 16);
    fillTerrain(stub, 1);
    stub.paved[idx(stub, 4, 8)] = 1;
    expect(validatePlacement(stub, garage, 4, 5, { needsRoad: true })).toMatchObject({ ok: false, reason: "Yard gate needs a road" });
  });

  test("under the player's hand, near a road is enough: the plot is slid to the nearest place whose gate opens on it, turned as that road needs", () => {
    const g = roadUp();
    // Three tiles off the place a turned plot would stand: refused as a plan, slid and turned for the hand.
    expect(validatePlacement(g, garage, 12, 4, { needsRoad: true }).ok).toBe(false);
    const near = validatePlacement(g, garage, 12, 4, { needsRoad: true, near: true });
    expect(near).toMatchObject({ ok: true, facing: "W" });
    expect(near.at).toMatchObject({ x: 9, w: 3, h: 5 });
    // And built where the check says, not under the cursor.
    commit(g, createHistory(), placeCommand(g, garage, 12, 4, { needsRoad: true, near: true })!);
    const s = [...g.structures.values()][0];
    expect([s.x, s.w, s.h, s.facing]).toEqual([9, 3, 5, "W"]);
    // Far from any road, there is nowhere near to slide to.
    expect(validatePlacement(roadUp(), garage, 20, 4, { needsRoad: true, near: true }).ok).toBe(false);
  });

  test("a road up its side: the whole plot is turned to it, its gate on that road — east of it, and west of it", () => {
    const g = roadUp();
    // West of the road: turned to face east, three wide and five deep, its gate's tile the road beside its last row.
    const east = validatePlacement(g, garage, 5, 3, { needsRoad: true });
    expect(east).toMatchObject({ ok: true, facing: "E", at: { x: 5, y: 3, w: 3, h: 5 } });
    expect(east.cells.length).toBe(15);
    // East of it: turned to face west.
    expect(validatePlacement(g, garage, 9, 3, { needsRoad: true })).toMatchObject({ ok: true, facing: "W", at: { x: 9, y: 3, w: 3, h: 5 } });
    // A plot away from the road has no gate on it however it is turned.
    expect(validatePlacement(g, garage, 12, 3, { needsRoad: true }).ok).toBe(false);

    for (const [x, facing, gate] of [[5, "E", 8], [9, "W", 8]] as const) {
      const m = roadUp();
      commit(m, createHistory(), placeCommand(m, garage, x, 3, { needsRoad: true })!);
      const s = [...m.structures.values()][0];
      expect([s.w, s.h, s.facing]).toEqual([3, 5, facing]);
      // Come to and left by its gate: the road tile beside the last row of its plot.
      expect(placesOf(m, createNetwork(m)).find((p) => p.structure === s.id)).toMatchObject({ x: gate, y: 7 });
      // Its lorries stand in its yard, nose to the gate, and the yard is on its plot.
      const town = createTown();
      ensureFleet(m, town);
      expect(town.fleet.length).toBeGreaterThan(0);
      for (const f of town.fleet) {
        expect(f.m.x).toBeGreaterThan(s.x - 0.5); expect(f.m.x).toBeLessThan(s.x + s.w - 0.5);
        expect(f.m.y).toBeGreaterThan(s.y + 2.5); expect(f.m.y).toBeLessThan(s.y + s.h - 0.5);
        expect(Math.cos(f.m.heading)).toBeCloseTo(facing === "E" ? 1 : -1, 6);
      }
      // Kept through a save, and grown where it stands: the HQ on the same turned plot, facing as it faced.
      const again = deserializeWorld(serializeWorld(m, { terrain: [null, "grass"], paved: [null, "road"] })).grid.structures.get(s.id)!;
      expect([again.w, again.h, again.facing]).toEqual([3, 5, facing]);
      commit(m, createHistory(), startUpgradeCommand(m, projectDef("hq")!, { needsRoad: true }, 0)!);
      const up = m.structures.get(s.id)!;
      expect([up.def, up.x, up.y, up.w, up.h, up.facing]).toEqual(["hq", x, 3, 3, 5, facing]);
    }
  });

  test("is where its building is come to and left from", () => {
    const g = road();
    commit(g, createHistory(), placeCommand(g, garage, 4, 9, { needsRoad: true })!);
    const s = [...g.structures.values()][0];
    expect(s.facing).toBe("N");
    expect(placesOf(g, createNetwork(g)).find((p) => p.structure === s.id)).toMatchObject({ x: 8, y: 8 });
  });
});

describe("landmarks", () => {
  test("every project is a tier or a wing of one landmark, and a line's tiers share a footprint", () => {
    for (const p of PROJECTS) expect(LANDMARKS.filter((l) => l.tiers.includes(p.id) || l.wings?.includes(p.id)).length).toBe(1);
    for (const l of LANDMARKS) {
      const sizes = new Set(l.tiers.map((id) => JSON.stringify(structureDef(projectDef(id)!.structure)!.footprint)));
      expect(sizes.size).toBe(1);
    }
    expect(tierBelow("boardroom")?.id).toBe("hq");
    expect(tierBelow("garage")).toBeNull();
    expect(tierBelow("refinery")).toBeNull();
    expect(tiersIn("boardroom")).toEqual(["garage", "hq", "boardroom"]);
  });

  test("a tier rises where its landmark stands: same id, the tiers under it still built, its own once it opens", () => {
    const { g, s } = street("garage");
    const hq = projectDef("hq")!;
    expect(upgradeFrom(g, hq)?.id).toBe(s.id);
    commit(g, createHistory(), startUpgradeCommand(g, hq, { needsRoad: true }, 0)!);
    const site = siteOf(g, hq)!;
    expect(site.id).toBe(s.id);
    expect([site.x, site.y]).toEqual([s.x, s.y]);
    expect(g.structures.size).toBe(1);
    expect([...builtProjects(g)]).toEqual(["garage"]);
    delete site.build;
    expect([...builtProjects(g)].sort()).toEqual(["garage", "hq"]);
    // Nothing to rise from for a first tier, nor for a tier two above what stands.
    expect(upgradeFrom(g, projectDef("garage")!)).toBeNull();
    expect(upgradeFrom(g, projectDef("ipo")!)).toBeNull();
    expect(upgradeFrom(g, projectDef("boardroom")!)?.id).toBe(s.id);
  });

  test("a smaller first tier from an older save grows out into the next tier's footprint", () => {
    const { g, s } = street("garage", 2, 1);
    const cmd = startUpgradeCommand(g, projectDef("hq")!, { needsRoad: true }, 0)!;
    commit(g, createHistory(), cmd);
    const up = g.structures.get(s.id)!;
    expect([up.w, up.h]).toEqual([5, 3]);
    expect(up.y + up.h).toBe(s.y + s.h);
    expect(up.x <= s.x && up.x + up.w >= s.x + s.w).toBe(true);
  });

  test("the Agency is the 10x devs' home as the Campus was, and a Campus going up houses nobody", () => {
    const { g } = street("campus");
    const beds = housingCapacity(g)["10x_dev"];
    commit(g, createHistory(), startUpgradeCommand(g, projectDef("agency")!, {}, 0)!);
    expect(housingCapacity(g)["10x_dev"]).toBe(0);
    delete siteOf(g, projectDef("agency")!)!.build;
    expect(housingCapacity(g)["10x_dev"]).toBe(beds);
  });

  test("the Studio is the vibe coders' own: no Campus rises over it", () => {
    expect(tierBelow("campus")).toBeNull();
    expect(tiersIn("agency")).toEqual(["campus", "agency"]);
    expect(upgradeFrom(street("studio").g, projectDef("campus")!)).toBeNull();
    // Every tier of a line is a workplace of the kind its first tier is.
    for (const l of LANDMARKS) {
      const first = structureDef(projectDef(l.tiers[0])!.structure)!.id;
      const kind = Object.entries(WORKPLACES).find(([, defs]) => defs.includes(first))?.[0];
      if (!kind) continue;
      for (const id of l.tiers) expect(WORKPLACES[kind as keyof typeof WORKPLACES]).toContain(projectDef(id)!.structure);
    }
  });
});

describe("a company's map, as it loads", () => {
  /** A road along row 5, and these north of it, side by side. */
  function town(...defs: string[]) {
    const g = createGrid(40, 12);
    fillTerrain(g, 1);
    for (let x = 0; x < g.w; x++) g.paved[idx(g, x, 5)] = 1;
    let x = 2;
    for (const d of defs) {
      const def = structureDef(d)!;
      commit(g, createHistory(), placeCommand(g, def, x, 5 - def.footprint.h)!);
      x += def.footprint.w + 1;
    }
    return g;
  }
  const load = (g: ReturnType<typeof town>, owned: Record<string, number>, features: string[]) => {
    useWorldStore.setState({ grid: g, playing: true });
    useWorldStore.getState().foundEarnedProjects(owned, new Set(features) as never);
    const after = useWorldStore.getState().grid;
    return { stands: [...after.structures.values()].map((s) => s.def).sort(), built: [...builtProjects(after)].sort() };
  };

  test("leaders rehired before the Agency leave the Campus a Campus", () => {
    expect(load(town("garage", "studio", "campus"), { intern: 5, vibe_coder: 5, "10x_dev": 2 }, ["leaders"]).stands).toEqual(["campus", "garage", "studio"]);
    // Nor drop an Agency that would count the Campus built.
    expect(load(town("garage"), { intern: 5 }, ["leaders"]).built).toEqual(["garage"]);
  });

  test("mandates kept from the last company build no Boardroom, over the HQ or beside the Garage", () => {
    expect(load(town("hq"), { intern: 5 }, ["mandates"]).stands).toEqual(["hq"]);
    expect(load(town("garage"), { intern: 5 }, ["mandates", "managers"]).built).toEqual(["garage"]);
  });

  test("a Campus that rose over the Studio in an older save gets the vibe coders their Studio back", () => {
    expect(load(town("garage", "campus"), { intern: 5, vibe_coder: 5, "10x_dev": 2 }, []).stands).toEqual(["campus", "garage", "studio"]);
  });
});
