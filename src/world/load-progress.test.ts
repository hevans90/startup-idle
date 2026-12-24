import { describe, expect, test } from "bun:test";
import { loadBegan, loadDeviceOpen, loadFrameDrawn, loadLift, loadLifted, loadShown, loadStage, loadWaterReady } from "./load-progress";

describe("what a map's load says it is at", () => {
  const all = { device: true, frame: true, water: true, asked: 6, come: 6 };
  test("is the first thing not yet done, in the order they come", () => {
    expect(loadStage({ ...all, device: false, frame: false, water: false, come: 0 })).toBe("Opening the site");
    expect(loadStage({ ...all, frame: false, water: false, come: 2 })).toBe("Laying out the land");
    expect(loadStage({ ...all, water: false, come: 2 })).toBe("Raising the town · 2 of 6");
    expect(loadStage({ ...all, water: false })).toBe("Letting the water in");
  });
  test("is nothing once only the GPU is left", () => {
    expect(loadStage(all)).toBeNull();
  });
  test("is lifted only when its screen says so, and not once a canvas is put up again", () => {
    expect(loadLifted()).toBe(false);
    loadDeviceOpen(); loadFrameDrawn(); loadWaterReady();
    expect(loadLifted()).toBe(false);
    loadLift(true);
    expect(loadLifted()).toBe(true);
    loadBegan();
    expect(loadLifted()).toBe(false);
    loadShown();
  });
});
