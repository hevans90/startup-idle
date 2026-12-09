import { describe, expect, test } from "bun:test";
import { stripWrites } from "./strip-writes";

describe("a big table sent a strip at a time", () => {
  const fake = () => {
    const tex: { y: number; offset: number; rows: number; w: number }[] = [], buf: { at: number; from: number; size: number | undefined }[] = [];
    const q = {
      writeTexture(dest: { origin?: number[] }, _d: unknown, layout: { offset?: number }, size: number[]) { tex.push({ y: dest.origin?.[1] ?? 0, offset: layout.offset ?? 0, rows: size[1], w: size[0] }); },
      writeBuffer(_b: unknown, at: number, _d: unknown, from?: number, size?: number) { buf.push({ at, from: from ?? 0, size }); },
    };
    return { q, tex, buf };
  };

  test("a picture over the strip goes as runs of rows that cover it once, each where it lies", () => {
    const { q, tex } = fake();
    stripWrites(q, 1000);
    // 100 texels of 4 bytes a row, 25 rows: 10 000 bytes, two rows a strip.
    q.writeTexture({ origin: [0, 3] }, new Uint8Array(10100), { offset: 100, bytesPerRow: 400 } as never, [100, 25]);
    expect(tex.length).toBe(13);
    expect(tex.reduce((n, t) => n + t.rows, 0)).toBe(25);
    for (const [k, t] of tex.entries()) { expect(t.y).toBe(3 + k * 2); expect(t.offset).toBe(100 + k * 800); expect(t.w).toBe(100); }
  });

  test("a small picture, and one of several layers, go as they were", () => {
    const { q, tex } = fake();
    stripWrites(q, 1000);
    q.writeTexture({}, new Uint8Array(800), { bytesPerRow: 400 } as never, [100, 2]);
    q.writeTexture({}, new Uint8Array(8000), { bytesPerRow: 400 } as never, [100, 10, 2]);
    // (A packed sheet: 400 bytes a row of blocks four texels high.)
    q.writeTexture({}, new Uint8Array(2000), { bytesPerRow: 400 } as never, [100, 20]);
    expect(tex).toEqual([{ y: 0, offset: 0, rows: 2, w: 100 }, { y: 0, offset: 0, rows: 10, w: 100 }, { y: 0, offset: 0, rows: 20, w: 100 }]);
  });

  test("a buffer's numbers go in strips counted in its own numbers, placed in bytes", () => {
    const { q, buf } = fake();
    const back = stripWrites(q, 1000);
    q.writeBuffer(null, 16, new Float32Array(600), 10);
    // 590 floats left, 248 a strip (whole fours of bytes under 1000).
    expect(buf).toEqual([{ at: 16, from: 10, size: 248 }, { at: 16 + 248 * 4, from: 258, size: 248 }, { at: 16 + 496 * 4, from: 506, size: 94 }]);
    back();
    q.writeBuffer(null, 0, new Float32Array(600));
    expect(buf.length).toBe(4);
  });
});
