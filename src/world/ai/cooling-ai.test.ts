import { afterEach, describe, expect, test } from "bun:test";
import Decimal from "break_infinity.js";

import { setHousingReader } from "../../game/housing";
import { resetAllGameStores } from "../../simulation/reset-game-stores";
import { useMoneyStore } from "../../state/money.store";
import { useWorldStore } from "../../state/world.store";
import { commit, createHistory } from "../edit/commands";
import { createGrid, fillTerrain, idx, setHeight } from "../grid";
import { resetCooling, stepCooling, tankFor } from "../projects/cooling";
import { structureDef } from "../structures/def";
import { placeCommand } from "../structures/place";
import { waterDesk } from "./pilot/desks/water";
import { livePurse } from "./pilot/live";
import { createPilot } from "./pilot/pilot";
import { intakesInto, neededPipe, waterLeft, waterOver } from "./cooling-ai";
import { SAYS, sayOf } from "../water/main-says";
import type { MainReport } from "../water/mains";


/** Water down column 1, above the town; a Data Centre with a rack, on a road; no beds to hire into. */
function town() {
  const g = createGrid(24, 16);
  fillTerrain(g, 1);
  for (let y = 0; y < 16; y++) { setHeight(g, 1, y, -2); g.pool[idx(g, 1, y)] = 5; }
  for (let x = 4; x < 22; x++) g.paved[idx(g, x, 12)] = 1;
  const h = createHistory();
  commit(g, h, placeCommand(g, { ...structureDef("datacentre")!, placement: undefined }, 12, 9)!);
  commit(g, h, placeCommand(g, { ...structureDef("rack")!, placement: undefined }, 16, 10)!);
  useWorldStore.getState().loadGrid(g, [null]);
  useWorldStore.setState({ playing: true });
  unhouse = setHousingReader(() => ({ intern: 0, vibe_coder: 0, "10x_dev": 0 }));
  const live = useWorldStore.getState().grid;
  const dc = [...live.structures.values()].find((s) => s.def === "datacentre")!;
  // Four agents at work, two past what it runs dry: thirsty, and its tank empty.
  stepCooling(live, 4, false, 1);
  Object.assign(tankFor(dc.id)!, { level: 0, share: 0 });
  return { g: live, dc };
}
let unhouse = () => {};

afterEach(() => {
  unhouse();
  resetCooling();
  useWorldStore.setState({ playing: false });
  resetAllGameStores();
});

describe("the water a Data Centre would drink", () => {
  test("is told against its floor before it is sited, and how long a pond would last", () => {
    const g = createGrid(24, 16);
    fillTerrain(g, 1);
    expect(waterOver(g, { x: 12, y: 8, w: 4, h: 3 })).toBeNull();
    // A pond, six half steps up, off the edge of the map.
    for (let y = 4; y < 8; y++) for (let x = 4; x < 8; x++) { setHeight(g, x, y, 2); g.pool[idx(g, x, y)] = 4; }
    expect(waterOver(g, { x: 12, y: 8, w: 4, h: 3 })).toBe(6);
    for (let y = 8; y < 11; y++) for (let x = 12; x < 16; x++) setHeight(g, x, y, 14);
    expect(waterOver(g, { x: 12, y: 8, w: 4, h: 3 })).toBe(-8);
    const wet = (x: number, y: number) => g.pool[idx(g, x, y)] >= 1, depth = (x: number, y: number) => g.pool[idx(g, x, y)];
    expect(waterLeft(g, wet, depth, 0.5)(20, 2)).toBeNull();
    // 16 tiles, 4 deep, half a unit a second.
    expect(waterLeft(g, wet, depth, 0.5)(5, 5)).toBeCloseTo((16 * 4) / 0.5);
    // One that reaches the map's edge is a river: for ever.
    for (let x = 0; x < 4; x++) g.pool[idx(g, x, 5)] = 4;
    expect(waterLeft(g, wet, depth, 0.5)(5, 5)).toBe(Infinity);
  });

  test("a main with a pump that is still too low is not told it needs a pump", () => {
    const low = (pump: boolean) => sayOf({ state: "no-head", intakes: [{ pump }], sewer: null } as unknown as MainReport).text;
    expect(low(false)).toBe(SAYS["no-head"].text);
    expect(low(true)).not.toBe(low(false));
    expect(low(true)).not.toMatch(/needs a pump/i);
  });
});

describe("the AI keeps its Data Centre cool", () => {
  test("finds the Data Centre short of water, and the way to the water", () => {
    const { g, dc } = town();
    const need = neededPipe(g)!;
    expect(need.s.id).toBe(dc.id);
    expect(need.route.pump).toBeNull();
    expect(need.price).toBeGreaterThan(0);
  });

  test("the pilot's Water desk lays the pipe, paying for it, and the Data Centre is fed", () => {
    const { g, dc } = town();
    useMoneyStore.setState({ money: new Decimal(1e9) });
    // A company that earns: a main is worth a share of income, and nothing to one with none.
    const pilot = createPilot([waterDesk()]);
    for (let k = 0; k < 40 && intakesInto(g, dc) === 0; k++) pilot.tick(1, () => ({ ...livePurse(), income: 100 }), g.rev);
    expect(intakesInto(g, dc)).toBe(1);
    expect(pilot.last()).toMatch(/main/);
    expect(useMoneyStore.getState().money.lt(1e9)).toBe(true);
    // Fed, it is not short again.
    Object.assign(tankFor(dc.id)!, { share: 1 });
    expect(neededPipe(g)).toBeNull();
  });
});
