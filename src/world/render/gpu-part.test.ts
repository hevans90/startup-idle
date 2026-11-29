import { describe, expect, test } from "bun:test";
import { Buffer, BufferUsage } from "pixi.js";
import { differs, stretches, updateRun } from "./gpu-part";

describe("only what changed is sent", () => {
  test("where two tables differ: the first byte and the last, or nothing", () => {
    const a = new Float32Array(64), b = new Float32Array(64);
    expect(differs(a, b)).toBeNull();
    b[10] = 1; b[40] = 2;
    const d = differs(a, b)!;
    expect(Math.floor(d[0] / 4)).toBe(10);
    expect(Math.floor(d[1] / 4)).toBe(40);
    // (By the bytes: a number that is not one is the same as itself, and nothing is not minus nothing.)
    a.fill(NaN); b.fill(NaN);
    expect(differs(a, b)).toBeNull();
    a.fill(0); b.fill(0); b[3] = -0;
    expect(differs(a, b)).toEqual([15, 15]);
    // (And of any length, a byte at a time at its end.)
    const c = new Uint8Array(7), e = new Uint8Array(7);
    e[6] = 9;
    expect(differs(c, e)).toEqual([6, 6]);
    e[0] = 1;
    expect(differs(c, e)).toEqual([0, 6]);
  });

  test("two changes far apart are two stretches, near ones one", () => {
    const a = new Float32Array(4096), b = new Float32Array(4096);
    b[10] = 1; b[20] = 1; b[3000] = 1;
    expect(stretches(a, b)).toEqual([[40, 83], [12000, 12003]]);
    expect(stretches(a, a)).toEqual([]);
  });

  test("a buffer of the same length takes the new numbers into its own array; of another, the new array", () => {
    const first = new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]);
    const buffer = new Buffer({ data: first, usage: BufferUsage.VERTEX | BufferUsage.COPY_DST });
    expect(updateRun(buffer, new Float32Array([1, 2, 3, 4, 5, 6, 7, 8]))).toBe(false);
    expect(updateRun(buffer, new Float32Array([1, 2, 9, 4, 5, 9, 7, 8]))).toBe(true);
    expect(buffer.data).toBe(first);
    expect(Array.from(first)).toEqual([1, 2, 9, 4, 5, 9, 7, 8]);
    const longer = new Float32Array(12);
    expect(updateRun(buffer, longer)).toBe(true);
    expect(buffer.data).toBe(longer);
  });
});

describe("the rows a field says it wrote", () => {
  test("are said only where every count since has said where it wrote", async () => {
    const { groundRowsSince, groundRowsWritten } = await import("../../fluid/columns");
    const f = { groundRev: 3, groundSpans: [] as { rev: number; y0: number; y1: number }[] } as unknown as Parameters<typeof groundRowsSince>[0];
    expect(groundRowsSince(f, 3)).toBeNull();
    f.groundRev = 4; groundRowsWritten(f, 10, 14);
    f.groundRev = 5; groundRowsWritten(f, 2, 3);
    expect(groundRowsSince(f, 3)).toBeNull();
    expect(groundRowsSince(f, 4)).toEqual([2, 14]);
    expect(groundRowsSince(f, 5)).toEqual([2, 3]);
    // A count moved with nothing said of where: anywhere.
    f.groundRev = 6;
    expect(groundRowsSince(f, 5)).toBeNull();
  });
});
