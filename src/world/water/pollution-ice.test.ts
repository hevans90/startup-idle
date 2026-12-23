/**
 * POLLUTION UNDER ICE: a fouled lake frozen over is still a fouled lake. Its water is its ice and what is parked
 * under the sheet, and none of it is in `depth`. @see pollution, ColumnField.under
 */
import { describe, expect, test } from "bun:test";
import { FULL, POLLUTED } from "../../game/pollution";
import { MAIN_END, createGrid, fillTerrain, idx, setHeight } from "../grid";
import { createWaterField, setWaterEdge, type WaterField } from "./field";
import { pollutionAt, pollutionOf, pollutionSaved, restorePollution, setFoul, stashPollution, stepPollution, upstreamOfTown } from "./pollution";

/** A lake four deep over the west of a small map, every tile of it fouled to `strength`. */
function fouledLake(strength: number) {
  const g = createGrid(12, 8);
  fillTerrain(g, 1);
  for (let y = 0; y < 8; y++) for (let x = 0; x < 12; x++) { setHeight(g, x, y, x <= 5 ? -2 : 2); if (x <= 5) g.pool[idx(g, x, y)] = 4; }
  const f = createWaterField(g);
  setWaterEdge(f, false);
  for (let y = 0; y < 8; y++) for (let x = 0; x <= 5; x++) setFoul(f, x, y, strength);
  return { g, f };
}
/** A sheet, as the solver leaves one: the ice, the water under it parked, nothing on it. */
function freezeOver(f: WaterField, ice: number) {
  const c = f.columns;
  for (let i = 0; i < c.depth.length; i++) if (c.depth[i] > ice) { c.under[i] = c.depth[i] - ice; c.ice[i] = ice; c.depth[i] = 0; }
  c.iced = true;
}

describe("a fouled lake frozen over", () => {
  test("reads as fouled as it did open: to an intake, to the levels drawn and looked at, and in what is saved", () => {
    const { g, f } = fouledLake(FULL / 2);
    const open = pollutionAt(f, 2, 4), saved = pollutionSaved(f)!;
    expect(open).toBeCloseTo(0.5, 5);
    freezeOver(f, 0.4);
    expect(f.columns.depth[16 * f.columns.nx + 8]).toBe(0);
    expect(pollutionAt(f, 2, 4)).toBeCloseTo(open, 5);
    stepPollution(f, 1);
    const p = pollutionOf(f.columns);
    expect(p.any).toBe(true);
    expect(p.level[4 * p.w + 2]).toBeGreaterThan(POLLUTED * 255);
    expect(f.columns.fouled).toBe(true);
    const iced = pollutionSaved(f)!;
    expect(iced).not.toBeNull();
    expect(iced[4 * p.w + 2]).toBeCloseTo(saved[4 * p.w + 2], 4);
    // (And water under a sheet is water to what runs down to the town.)
    g.mainEnd[idx(g, 5, 4)] = MAIN_END.intake;
    expect(upstreamOfTown(f, g).size).toBeGreaterThan(0);
  });

  test("a clean lake under ice is clean, and a file's fouling goes back onto a lake that is frozen", () => {
    const { g, f } = fouledLake(0);
    freezeOver(f, 0.4);
    expect(pollutionAt(f, 2, 4)).toBe(0);
    expect(pollutionSaved(f)).toBeNull();
    const mass = new Float32Array(12 * 8);
    mass[4 * 12 + 2] = 2;
    stashPollution(g, mass);
    restorePollution(f, g);
    expect(pollutionAt(f, 2, 4)).toBeCloseTo(0.5, 5);
  });
});
