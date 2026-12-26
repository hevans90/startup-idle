/** A SHIP'S CALL, kept through a reload. @see saveFleet, readBoat */
import { expect, test } from "bun:test";

import { FLOW_DEFAULTS, createColumnField } from "../../fluid/columns";
import { createGrid, fillTerrain } from "../grid";
import { deserializeWorld, serializeWorld } from "../io/serialize";
import { addBoat, createFleet, restoreFleet } from "./fleet";

const PALETTE = { terrain: [null, "grass"], paved: [null] } as const;

test("a ship alongside, one on her way in and the investor's yacht load as they were", () => {
  const c = createColumnField(64, 64, { ...FLOW_DEFAULTS, wind: 0 }, 0.25);
  c.depth.fill(4);
  const f = createFleet();
  Object.assign(addBoat(f, c, 4, 4)!, { route: [7, 9], berth: 1, dockLeft: 12.5, dockFor: 30, cls: 1, fit: "trade", moor: { x: 4, y: 4 } });
  Object.assign(addBoat(f, c, 9, 9)!, { route: [7], fit: "pontoon", vip: true });
  Object.assign(addBoat(f, c, 12, 4)!, { convoy: true });
  const g = createGrid(16, 16);
  fillTerrain(g, 1);
  const file = JSON.parse(JSON.stringify(serializeWorld(g, PALETTE, undefined, f)));
  const { boats } = deserializeWorld(file);
  const back = createFleet();
  restoreFleet(back, c, boats);
  expect(back.boats[0]).toMatchObject({ route: [7, 9], berth: 1, dockLeft: 12.5, cls: 1, fit: "trade", moor: { x: 4, y: 4 } });
  expect(back.boats[1]).toMatchObject({ route: [7], fit: "pontoon", vip: true });
  expect(back.boats[1].berth).toBeUndefined();
  expect(back.boats[2].convoy).toBe(true);
  expect(back.boats[2].route).toBeUndefined();
  // Nonsense in the file is a boat with no call.
  file.boats = [{ x: 4, y: 4, heading: 0, route: ["a", -1], berth: 2, dockLeft: 5 }];
  expect(deserializeWorld(file).boats).toEqual([{ x: 4, y: 4, heading: 0 }]);
});
