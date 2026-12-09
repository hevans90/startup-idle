/**
 * The solver's per-column fields are kept by the page, in a pool. @see PAGED_SLOT
 *
 * What is held here: a paged field takes no room of its own, a block's page gives each of its columns a place and
 * no two the same, a page once given is kept, the ring round a block is given with it, what is read back by the
 * page lands where the map has it, and arrivals past what one frame sends wait at the front for the next.
 */
import { describe, expect, test } from "bun:test";

import { clearArrivals, createArrivals } from "../columns";
import {
  arriveRoom, blockOfColumn, CHUNK_PAGES, fieldSizes, givePages, givePagesNear, PAGE, PAGED_PAIR, PAGED_SLOT,
  pagedKind, pagedRuns, pullPaged, type GpuState, type Paging,
} from "./state";

const COLS = PAGE * PAGE;
const stateFor = (nx: number, ny: number, at = 100) => {
  const bx = Math.ceil(nx / PAGE), by = Math.ceil(ny / PAGE), cells = nx * ny;
  const paging = {
    L: 1, W: PAGED_SLOT.length + PAGED_PAIR.length, bx, by, chunks: 1, most: 1,
    pageOf: new Int32Array(bx * by), blockOf: new Int32Array(bx * by + 1), used: 1,
    slotTab: new Int32Array(cells), pairTab: null, sub: { depth: 0 }, planes: { depth: 1 },
    inits: [], fresh: [], sparse: true, rev: 0, restSent: false,
  } as unknown as Paging;
  return { nx, ny, cells, layers: 1, paging, offset: { depth: at } } as unknown as GpuState;
};

describe("paged fields", () => {
  test("a paged field has no stretch of its own, and the pool has a chunk's worth", () => {
    const one = fieldSizes(64, 64, 1, 0, 1, 1), two = fieldSizes(64, 64, 1, 0, 1, 2);
    for (const n of PAGED_SLOT) { expect(one[n]).toBe(0); expect(pagedKind(n)).toBe(1); }
    for (const n of PAGED_PAIR) { expect(one[n]).toBe(0); expect(pagedKind(n)).toBe(2); }
    expect(pagedKind("ground")).toBe(0);
    expect(one.pool).toBe(CHUNK_PAGES * COLS * (PAGED_SLOT.length + PAGED_PAIR.length));
    expect(two.pool).toBe(2 * one.pool);
    expect(one.slotAt).toBe(64 * 64);
  });

  test("a block's page gives each of its columns a place of its own, and no other's", () => {
    const s = stateFor(40, 24), pg = s.paging;
    givePages(s, [1]);
    expect(pg.used).toBe(2);
    expect(pg.pageOf[1]).toBe(1);
    expect(pg.blockOf[1]).toBe(1);
    const seen = new Set<number>();
    for (let c = 0; c < s.cells; c++) {
      const inBlock = blockOfColumn(s, c) === 1;
      expect(pg.slotTab[c] !== 0).toBe(inBlock);
      if (inBlock) seen.add(pg.slotTab[c]);
    }
    expect(seen.size).toBe(COLS);
    // (The first page is nobody's: no column's place is in it.)
    for (const p of seen) expect(p).toBeGreaterThanOrEqual(COLS);
  });

  test("a page once given is kept, and a block off the map is not given one", () => {
    const s = stateFor(40, 24), pg = s.paging;
    givePages(s, [1, 1, -1, 99]);
    const was = pg.slotTab.slice();
    givePages(s, [1]);
    expect(pg.used).toBe(2);
    expect(pg.fresh).toEqual([1]);
    expect(Array.from(pg.slotTab)).toEqual(Array.from(was));
  });

  test("the ring round a block is given with it, as far as the map goes", () => {
    const s = stateFor(64, 64), pg = s.paging;
    givePagesNear(s, [0]);
    expect(pg.used - 1).toBe(4);
    givePagesNear(s, [5]);
    expect(pg.used - 1).toBe(9);
    for (const b of [0, 1, 2, 4, 5, 6, 8, 9, 10]) expect(pg.pageOf[b]).toBeGreaterThan(0);
    expect(pg.pageOf[3]).toBe(0);
  });

  test("a short block at the map's edge gives places only to the columns the map has", () => {
    const s = stateFor(40, 24), pg = s.paging;
    givePages(s, [5]);
    let n = 0;
    for (let c = 0; c < s.cells; c++) if (pg.slotTab[c]) n++;
    expect(n).toBe(8 * 8);
  });

  test("what is read back by the page lands where the map has it", () => {
    const s = stateFor(40, 24, 100), pg = s.paging;
    givePages(s, [4, 0]);
    const raw = new Float32Array(100 + 3 * COLS);
    for (let c = 0; c < s.cells; c++) if (pg.slotTab[c]) raw[100 + pg.slotTab[c]] = c + 1;
    const into = new Float32Array(s.cells).fill(-7);
    pullPaged(s, raw, "depth", into);
    for (let c = 0; c < s.cells; c++) expect(into[c]).toBe(pg.slotTab[c] ? c + 1 : -7);
    // (Only the rows asked for, and only the pages asked for.)
    const part = new Float32Array(s.cells).fill(-7);
    pullPaged(s, raw, "depth", part, 1, 2, 18, 19);
    for (let c = 0; c < s.cells; c++) {
      const y = (c / 40) | 0;
      expect(part[c]).toBe(blockOfColumn(s, c) === 4 && y >= 18 && y <= 19 ? c + 1 : -7);
    }
    expect(pagedRuns(s, "depth")).toEqual([{ at: 100 + COLS, len: 2 * COLS }]);
    expect(pagedRuns(s, "depth", 2, 3)).toEqual([{ at: 100 + 2 * COLS, len: COLS }]);
  });
});

describe("arrivals", () => {
  test("the list sent has room for a small map's every column and an eighth of a big one's", () => {
    expect(arriveRoom(1024)).toBe(1024);
    expect(arriveRoom(4_000_000)).toBe(500_000);
    expect(arriveRoom(200_000)).toBe(65536);
  });

  test("those past what a frame sends wait at the front for the next", () => {
    const a = createArrivals(64);
    for (const i of [3, 9, 20, 41]) { a.listed[i] = 1; a.cell[a.n++] = i; a.depth[i] = 1; }
    clearArrivals(a, 3);
    expect(a.n).toBe(1);
    expect(a.cell[0]).toBe(41);
    expect(a.depth[41]).toBe(1);
    expect(a.listed[41]).toBe(1);
    expect(a.depth[3] + a.depth[9] + a.depth[20]).toBe(0);
    expect(a.listed[9]).toBe(0);
    clearArrivals(a);
    expect(a.n).toBe(0);
    expect(a.depth[41]).toBe(0);
  });
});
