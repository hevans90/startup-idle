import { describe, expect, test } from "bun:test";

import { FLASH_AT, FLASH_RISES, SEQUENCE_MS, SHADE_MS, beatsAt, beatsNow, sequenceDone, sequenceIntensity, sequenceProgress, sequenceShade, skipSequence, stepSequence } from "./ascension-sequence";

describe("the Ascension sequence", () => {
  test("starts once when the meter is full, plays out, and is forgotten when it is not", () => {
    expect(stepSequence(99, 0)).toBe(false);
    expect(sequenceProgress(0)).toBe(0);
    expect(stepSequence(100, 1000)).toBe(true);
    expect(stepSequence(100, 2000)).toBe(false);
    expect(sequenceIntensity(1000 + SEQUENCE_MS / 4)).toBeCloseTo(0.5);
    expect(sequenceDone(1000 + SEQUENCE_MS - 1)).toBe(false);
    expect(sequenceDone(1000 + SEQUENCE_MS)).toBe(true);
    // A shutdown: the meter drops, and the next full meter plays it again.
    stepSequence(50, 30_000);
    expect(sequenceDone(40_000)).toBe(false);
    expect(stepSequence(100, 50_000)).toBe(true);
    stepSequence(0, 0);
  });

  test("a click skips it to its end; with none playing a skip does nothing", () => {
    skipSequence(5);
    expect(sequenceProgress(5)).toBe(0);
    expect(stepSequence(100, 1000)).toBe(true);
    expect(sequenceDone(2000)).toBe(false);
    skipSequence(2000);
    expect(sequenceDone(2000)).toBe(true);
    expect(stepSequence(100, 3000)).toBe(false);
    stepSequence(0, 0);
  });

  test("told \"not yet\" it goes off the map, and the map is an ordinary one till it is begun; begun, it plays", () => {
    stepSequence(100, 0);
    const end = SEQUENCE_MS + 1000;
    expect(sequenceIntensity(end)).toBe(1); expect(beatsNow(end).dim).toBe(1);
    expect(stepSequence(100, end, true)).toBe(false);
    // It goes gently, and never brighter on its way.
    const seen = [0, 0.25, 0.5, 0.75].map((k) => sequenceIntensity(end + k * SHADE_MS));
    for (let k = 1; k < seen.length; k++) expect(seen[k]).toBeLessThan(seen[k - 1]);
    stepSequence(100, end + SHADE_MS, true);
    const after = end + SHADE_MS;
    expect(sequenceIntensity(after)).toBe(0); expect(sequenceDone(after)).toBe(false);
    for (const v of Object.values(beatsNow(after))) expect(v).toBe(0);
    // It stays off for as long as it waits — a reload, still told to wait, never starts it.
    expect(stepSequence(100, after + 60_000, true)).toBe(false);
    expect(sequenceProgress(after + 60_000)).toBe(0);
    expect(stepSequence(100, after + 61_000, false)).toBe(true);
    stepSequence(0, 0);
  });

  test("begun again before its dark is off the map, it comes back from there, never a step in a frame", () => {
    stepSequence(100, 0); skipSequence(0);
    const at = SEQUENCE_MS;
    stepSequence(100, at, true);
    const left = at + SHADE_MS * 0.8;
    stepSequence(100, left, true);
    const was = sequenceShade(left);
    expect(was).toBeLessThan(0.2);
    stepSequence(100, left);
    expect(sequenceShade(left)).toBeCloseTo(was);
    for (let t = left, had = was; t < left + SHADE_MS; t += 16) { const k = sequenceShade(t); expect(k - had).toBeLessThan(0.05); had = k; }
    expect(sequenceShade(left + SHADE_MS)).toBe(1);
    stepSequence(0, 0);
  });

  test("skipped early, the map goes to its dark from where it stood, not in a frame; calm too", () => {
    stepSequence(100, 0);
    const at = 200, dim = beatsNow(at - 1).dim, light = sequenceIntensity(at - 1);
    skipSequence(at);
    expect(sequenceDone(at)).toBe(true);
    expect(beatsNow(at, true).dim).toBeCloseTo(dim, 2); expect(sequenceIntensity(at)).toBeCloseTo(light, 2);
    for (let t = at, was = beatsNow(at, true).dim; t <= at + SHADE_MS; t += 16) { const d = beatsNow(t, true).dim; expect(d - was).toBeLessThan(0.02); was = d; }
    expect(beatsNow(at + SHADE_MS).dim).toBe(1); expect(sequenceIntensity(at + SHADE_MS)).toBe(1);
    stepSequence(0, 0);
  });

  test("taken up at its end, its dark comes over the map gently", () => {
    stepSequence(100, 0);
    skipSequence(0, true);
    expect(sequenceDone(0)).toBe(true); expect(sequenceShade(0)).toBe(0); expect(sequenceShade(SHADE_MS)).toBe(1);
    stepSequence(0, 0);
  });

  test("the flash rises over half a second, not in a frame; and calm, there is none, nor bolts, nor cuts", () => {
    const frame = 1000 / 60 / SEQUENCE_MS;
    expect(FLASH_RISES * SEQUENCE_MS).toBeGreaterThanOrEqual(500);
    let was = 0;
    for (let p = FLASH_AT; p < FLASH_AT + FLASH_RISES; p += frame) { const f = beatsAt(p).flash; expect(f - was).toBeLessThan(0.06); was = f; }
    stepSequence(100, 0);
    for (let t = 0; t <= SEQUENCE_MS; t += 100) { const b = beatsNow(t, true); expect([b.flash, b.bolts, b.cut]).toEqual([0, 0, 0]); }
    stepSequence(0, 0);
  });
});
