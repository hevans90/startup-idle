import { describe, expect, test } from "bun:test";

import { TRACKS, clock, musicGain, trackAfter } from "./music";

describe("music", () => {
  test("the level is the game's own times the music's share, and the mute mutes it", () => {
    expect(musicGain(1, false, 1)).toBe(1);
    expect(musicGain(0.5, false, 0.5)).toBeCloseTo(0.125);
    expect(musicGain(1, true, 1)).toBe(0);
    expect(musicGain(1, false, 0)).toBe(0);
    expect(musicGain(3, false, 2)).toBe(1);
  });
  test("the tracks go round at both ends", () => {
    expect(trackAfter(0, 1)).toBe(1);
    expect(trackAfter(TRACKS.length - 1, 1)).toBe(0);
    expect(trackAfter(0, -1)).toBe(TRACKS.length - 1);
  });
  test("a time is told in minutes and seconds", () => {
    expect(clock(0)).toBe("0:00");
    expect(clock(65.9)).toBe("1:05");
  });
});
