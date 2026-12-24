/** A LANDMARK DRAWN FROM ITS BAKED PICTURE is found under the pointer, measured and made glass as any other building. */
import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Texture } from "pixi.js";

import { createGrid, fillTerrain, type Structure } from "../grid";
import { setLandmarkSprites } from "../landmarks/landmarks-sheet";
import { createBandLayer } from "../render/bands";
import { createStructureLayer, drawnBounds, drawnTop, structureHitAt, syncStructures } from "./layer";
import "./project-renderer";

const NAMES = ["hq", "boardroom", "ipo", "garage"];

describe("a baked landmark", () => {
  // Nobody at work on it: with a page about, their own sheet would be asked for. @see bakedPeople
  const had = Object.getOwnPropertyDescriptor(globalThis, "document");
  beforeAll(() => { Object.defineProperty(globalThis, "document", { value: undefined, configurable: true, writable: true }); });
  afterAll(() => {
    setLandmarkSprites(null);
    if (had) Object.defineProperty(globalThis, "document", had);
    else delete (globalThis as { document?: unknown }).document;
  });

  for (const baked of [false, true]) {
    test(`${baked ? "from its picture" : "drawn"}: it has a top, bounds, and is hit by what is drawn of it`, () => {
      const one = { tex: Texture.WHITE, anchor: { x: 0.5, y: 0.9 } }, none = Array(15).fill(null);
      const sheet = { w: 5, h: 3, tiles: Array(15).fill(one), over: none, snow: none, snowOver: none };
      setLandmarkSprites(baked ? { res: 1, snowRes: 1, marks: new Map(NAMES.map((n) => [n, sheet])) } as never : null);
      for (const def of NAMES) {
        const g = createGrid(20, 20);
        fillTerrain(g, 1);
        g.structures.set(1, { id: 1, def, x: 5, y: 5, w: 5, h: 3, facing: "S" } as Structure);
        const sl = createStructureLayer();
        syncStructures(sl, { bands: createBandLayer(20, 20), grid: g, scale: 1 } as never);
        const b = drawnBounds(sl, 1);
        expect(drawnTop(sl, 1)).not.toBeNull();
        expect(b).not.toBeNull();
        // Somewhere in what it drew, a click is on it; well clear of it, none is.
        let hit = 0;
        for (let k = 1; k < 20; k++) for (let j = 1; j < 20; j++) if (structureHitAt(sl, b!.x + (b!.w * k) / 20, b!.y + (b!.h * j) / 20)?.id === 1) hit++;
        expect(hit).toBeGreaterThan(0);
        expect(structureHitAt(sl, b!.x - 500, b!.y - 500)).toBeNull();
      }
    });
  }
});
