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

describe("left to be read", () => {
  test("a page is all there with the last three tenths of its seconds to go; the pool and the last run to the end", async () => {
    const { READ_AT, READ_FROM, tearShown } = await import("./breach-art");
    for (const b of BREACH_MANIFEST) {
      const page = b.kind !== "bleed" && b.kind !== "open";
      expect(tearShown(b.kind, READ_FROM)).toBe(page ? READ_AT : READ_FROM);
      expect(tearShown(b.kind, 0.9)).toBe(page ? READ_AT : 0.9);
      expect(tearShown(b.kind, 1)).toBe(1);
      // (And what it stands for is long enough to read: three and a half seconds, at the least.)
      if (page && b.stage > 1) expect(b.seconds.tear * (1 - READ_FROM)).toBeGreaterThanOrEqual(3.5);
    }
  });
});

describe("how long it all is", () => {
  const all = BREACH_MANIFEST.map((b) => b.seconds.all);

  test("the first three are short, the last is long, and nothing between outstays itself", () => {
    for (const b of BREACH_MANIFEST) {
      const most = b.stage <= 3 ? 22 : b.stage < STAGES ? 40 : 70;
      expect(b.seconds.all).toBeLessThanOrEqual(most);
      expect(b.seconds.all).toBeGreaterThanOrEqual(15);
    }
  });

  test("the last is the longest, the first the shortest, and no part of one is nothing", () => {
    for (let i = 0; i < STAGES - 1; i++) expect(all[STAGES - 1]).toBeGreaterThan(all[i]);
    for (let i = 1; i < STAGES; i++) expect(all[i]).toBeGreaterThan(all[0]);
    for (const b of BREACH_MANIFEST) { expect(b.seconds.tear).toBeGreaterThan(5); expect(b.seconds.face).toBeGreaterThan(5); }
  });

  test("all ten, watched through, are under five minutes and a half", () => {
    expect(all.reduce((a, b) => a + b, 0)).toBeLessThan(330);
  });

  test("the pull request is the longest of the goings before the last", () => {
    const pr = BREACH_MANIFEST.find((b) => b.kind === "pullrequest")!;
    for (const b of BREACH_MANIFEST) if (b.stage < STAGES && b !== pr) expect(pr.seconds.tear).toBeGreaterThan(b.seconds.tear);
  });
});
