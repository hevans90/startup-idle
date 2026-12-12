import { describe, expect, test } from "bun:test";

import { STAGES, TEAR_KINDS } from "./breach-art";
import { BREACH_MANIFEST, SCENE_NAMES, TEAR_BEATS, breachEntry } from "./breach-manifest";

describe("each time the wall comes down, in one place", () => {
  test("there is a row a time, in order, and each goes its own way to its own scene", () => {
    expect(BREACH_MANIFEST.length).toBe(STAGES);
    expect(BREACH_MANIFEST.map((b) => b.stage)).toEqual(Array.from({ length: STAGES }, (_, i) => i + 1));
    expect(new Set(BREACH_MANIFEST.map((b) => b.kind)).size).toBe(STAGES);
    expect(new Set(BREACH_MANIFEST.map((b) => b.scene)).size).toBe(STAGES);
    expect(SCENE_NAMES.length).toBe(STAGES);
    for (const b of BREACH_MANIFEST) { expect(b.name.length).toBeGreaterThan(0); expect(b.says.length).toBeGreaterThan(0); expect(breachEntry(b.stage)).toBe(b); }
  });

  test("every way of going is beaten out in something, but the last, which goes quietly", () => {
    for (const kind of TEAR_KINDS) if (kind === "open") expect(TEAR_BEATS[kind]).toBeNull(); else expect(TEAR_BEATS[kind]).not.toBeNull();
  });

  test("more is taken from the AI each time, and less of it is the AI", () => {
    for (let i = 1; i < STAGES; i++) {
      expect(BREACH_MANIFEST[i].ai.taken).toBeGreaterThanOrEqual(BREACH_MANIFEST[i - 1].ai.taken);
      expect(BREACH_MANIFEST[i].ai.share).toBeLessThan(BREACH_MANIFEST[i - 1].ai.share);
    }
    expect(BREACH_MANIFEST[0].ai.taken).toBe(0);
  });
});
