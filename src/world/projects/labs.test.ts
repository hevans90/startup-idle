import { describe, expect, test } from "bun:test";

import { createGrid, type Structure } from "../grid";
import { LAB_REACH, LAB_SHARE, hubNear, labReading } from "./labs";

const put = (g: ReturnType<typeof createGrid>, s: Omit<Structure, "id">, id: number) => g.structures.set(id, { ...s, id });

describe("R&D labs", () => {
  test("each adds its share of innovation, twice that near the campus", () => {
    const g = createGrid(60, 60);
    expect(labReading(g)).toEqual({ count: 0, mult: 1, ordered: 0 });
    put(g, { def: "lab", x: 50, y: 50, w: 2, h: 2 }, 1);
    expect(labReading(g).mult).toBeCloseTo(1 + LAB_SHARE, 6);
    put(g, { def: "campus", x: 5, y: 5, w: 4, h: 4 }, 2);
    put(g, { def: "lab", x: 12, y: 6, w: 2, h: 2 }, 3);
    expect(labReading(g)).toEqual({ count: 2, mult: expect.closeTo(1 + 3 * LAB_SHARE, 6), ordered: 2 });
  });

  test("the hub a lab is near is the nearest in reach, whichever it is", () => {
    const g = createGrid(80, 80);
    put(g, { def: "campus", x: 5, y: 5, w: 4, h: 4 }, 1);
    put(g, { def: "datacentre", x: 60, y: 60, w: 3, h: 3 }, 2);
    const lab = (x: number, y: number): Structure => ({ id: 9, def: "lab", x, y, w: 2, h: 2 });
    expect(hubNear(g, lab(55, 60))?.def).toBe("datacentre");
    expect(hubNear(g, lab(12, 6))?.def).toBe("campus");
    expect(hubNear(g, lab(60 - 2 - LAB_REACH, 60))).toBeNull();
    expect(hubNear(g, lab(30, 30))).toBeNull();
  });
});
