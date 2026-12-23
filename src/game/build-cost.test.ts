import { afterEach, describe, expect, test } from "bun:test";

import { BORE_PER_PIPE, PIPE_PER_ROAD, ROAD_FLOOR, boreCost, pipeCost, roadCost, setRoadsFree } from "./build-cost";

describe("what road and pipe cost", () => {
  afterEach(() => setRoadsFree(false));

  test("a bypass makes road free, and pipe and a wider bore no cheaper", () => {
    const pipe = pipeCost(10).toNumber(), bore = boreCost(10).toNumber();
    expect(pipe).toBe(roadCost(10).toNumber() * PIPE_PER_ROAD);
    expect(pipe).toBeGreaterThanOrEqual(10 * ROAD_FLOOR * PIPE_PER_ROAD);
    expect(bore).toBe(pipe * BORE_PER_PIPE);
    setRoadsFree(true);
    expect(roadCost(10).toNumber()).toBe(0);
    expect(pipeCost(10).toNumber()).toBe(pipe);
    expect(boreCost(10).toNumber()).toBe(bore);
  });
});
