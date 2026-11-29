/**
 * World v2 — THE ROCK'S RELIEF, as a picture: one patch of cliff face — beds of rock one on another, each jointed
 * into blocks, each block standing out its own distance, a few fallen out and the hole left; worn, pitted — worked
 * out once as HEIGHTS and kept as a texture the ground's shader reads (@see ground-mesh `rockAt`): how far the face
 * stands out toward the eye at each point, which way it leans there, and how shut in it is.
 *
 * A patch `ROCK_ACROSS` tiles across the screen by `ROCK_UP` up it, the same at its edges as at the edges across
 * from them, so it repeats along a cliff with no seam. Four bytes a point: the lean across and up (128 level), the
 * height, and how open to the sky (255 open). Pure: the same picture every time. @see rock-texture.test
 */

/** The patch, tiles across the screen and up it; and its points a tile. */
export const ROCK_ACROSS = 8, ROCK_UP = 4, ROCK_PER_TILE = 64;
/** Its size, points. */
export const ROCK_W = ROCK_ACROSS * ROCK_PER_TILE, ROCK_H = ROCK_UP * ROCK_PER_TILE;

const hash = (x: number, y: number, salt: number) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
/** Smooth noise that repeats every `px` by `py` cells, 0–1. */
function noise(x: number, y: number, px: number, py: number, salt: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const at = (di: number, dj: number) => hash((((i + di) % px) + px) % px, (((j + dj) % py) + py) % py, salt);
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
}
const ease = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/** The beds: where each one's top is (tiles down the patch) and how far it stands out, 0–1. Thick and thin, no two alike. */
function beds(): { top: number[]; out: number[] } {
  const top: number[] = [], out: number[] = [];
  let v = 0, k = 0;
  while (v < ROCK_UP - 0.16) {
    top.push(v);
    // (A bed stands out or back from the one over it by a good part of the whole: that is the depth of the face.)
    out.push(0.25 + 0.6 * hash(k, 7, 11));
    // (Thin beds in runs, and now and then a massive one.)
    v += hash(k, 3, 17) < 0.22 ? 0.55 + 0.35 * hash(k, 5, 19) : 0.1 + 0.3 * hash(k, 3, 17) ** 1.3;
    k++;
  }
  return { top, out };
}

/** The heights of the patch, 0–1, a point a `1 / ROCK_PER_TILE` of a tile: row by row from its top. */
export function rockHeights(): Float32Array {
  const W = ROCK_W, H = ROCK_H, out = new Float32Array(W * H), B = beds(), n = B.top.length;
  // (Each bed's joints: where along it one block ends and the next begins — an uneven row of them, the same at both ends.)
  const joints: number[][] = [];
  for (let k = 0; k < n; k++) {
    const row: number[] = [];
    let u = hash(k, 1, 23) * 0.6;
    while (u < ROCK_ACROSS - 0.2) { row.push(u); u += 0.22 + 1.9 * hash(k, row.length, 29) ** 2.2; }
    joints.push(row);
  }
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const u0 = (i + 0.5) / ROCK_PER_TILE, v0 = (j + 0.5) / ROCK_PER_TILE;
      // NOTHING IN IT IS RULED: the whole face is pushed about before it is read — so a joint wanders and a bed's
      // edge is chipped — and THE BEDS' LIE WANDERS across it, all of them together and each a little on its own.
      const u = u0 + 0.2 * (noise(u0 * 1.5, v0 * 2, 12, 8, 79) - 0.5) + 0.05 * (noise(u0 * 6, v0 * 7, 48, 28, 83) - 0.5);
      const v = (v0 + 0.3 * (noise(u0 * 0.5, 0, 4, 1, 31) - 0.5) + 0.1 * (noise(u0 * 1.5, v0 * 1.5, 12, 6, 37) - 0.5) + 0.025 * (noise(u0 * 7, v0 * 9, 56, 36, 89) - 0.5) + ROCK_UP) % ROCK_UP;
      let k = n - 1;
      for (let b = 0; b < n; b++) if (v < B.top[b]) { k = b - 1; break; }
      if (k < 0) k = n - 1;
      const t0 = B.top[k], t1 = k + 1 < n ? B.top[k + 1] : ROCK_UP, thick = t1 - t0;
      const down = v >= t0 ? v - t0 : v + ROCK_UP - t0;
      // ITS BLOCK: between two joints of this bed, each joint leaning a little.
      const row = joints[k], lean = (hash(k, 5, 41) - 0.5) * 1.3;
      const ub = ((u - down * lean) % ROCK_ACROSS + ROCK_ACROSS) % ROCK_ACROSS;
      let b = row.length - 1;
      for (let q = 0; q < row.length; q++) if (ub < row[q]) { b = q - 1; break; }
      const wrap = b < 0;
      if (wrap) b = row.length - 1;
      const left = wrap ? row[b] - ROCK_ACROSS : row[b], right = b + 1 < row.length ? row[b + 1] : row[0] + ROCK_ACROSS;
      // (How far from its edge: a joint between two blocks is shut tight in places, and a bed's is not.)
      const shut = (q: number) => (hash(k * 31 + q, 12, 97) < 0.3 ? 0.5 : 0);
      const edge = Math.min(ub - left + shut(b), right - ub + shut(b + 1 < row.length ? b + 1 : 0), down, thick - down) + 0.02 * (noise(u0 * 14, v0 * 14, 112, 56, 101) - 0.5);
      // (One block in a dozen has fallen out: a hole as deep as the bed stands, dark.)
      const gone = hash(k * 31 + b, 9, 43) < 0.085;
      // (And the whole face bulges and falls back, a buttress and a hollow, a few tiles across.)
      let h = B.out[k] * 0.75 + (hash(k * 31 + b, 2, 47) - 0.5) * 0.26 + 0.28 * (noise(u0 * 0.5, v0 * 0.5, 4, 2, 103) - 0.5);
      if (gone) h = Math.max(0.02, h - 0.5);
      // (Its face leans, and bows a little; its edges are worn round; the joint between two is cut deep.)
      h += ((ub - left) / (right - left) - 0.5) * (hash(k * 31 + b, 4, 53) - 0.5) * 0.16 + (down / thick - 0.5) * (hash(k * 31 + b, 6, 59) - 0.5) * 0.12;
      h -= 0.16 * (1 - ease(0, 0.07, edge)) + 0.2 * (1 - ease(0, 0.022 + 0.03 * hash(k * 31 + b, 8, 61), edge));
      // WORN: ridges and hollows across it, and pits, finer.
      const ridge = 1 - Math.abs(2 * noise(u0 * 3, v0 * 5, 24, 20, 67) - 1);
      h += 0.2 * (ridge - 0.5) + 0.1 * (noise(u0 * 9, v0 * 13, 72, 52, 71) - 0.5) + 0.05 * (noise(u0 * 22, v0 * 26, 176, 104, 107) - 0.5) - 0.09 * ease(0.7, 0.9, noise(u0 * 6, v0 * 6, 48, 24, 73));
      out[j * W + i] = Math.max(0, Math.min(1, h));
    }
  }
  return out;
}

/**
 * The picture: four bytes a point — which way the face leans across and down the patch (128 level; `DEPTH` its
 * relief's depth against a tile), its height, and how open it is: a point with higher ground close round it is
 * shut in, and dark.
 */
export const ROCK_DEPTH = 0.3;
export function rockPicture(): Uint8Array {
  const W = ROCK_W, H = ROCK_H, h = rockHeights(), px = new Uint8Array(W * H * 4);
  const at = (i: number, j: number) => h[(((j % H) + H) % H) * W + (((i % W) + W) % W)];
  // (The mean height round each point, by a sum along the rows and then down them: what stands over it shuts it in.)
  const R = 5, rows = new Float32Array(W * H), mean = new Float32Array(W * H);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let d = -R; d <= R; d++) s += at(i + d, j); rows[j * W + i] = s; }
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { let s = 0; for (let d = -R; d <= R; d++) s += rows[(((j + d) % H) + H) % H * W + i]; mean[j * W + i] = s / ((2 * R + 1) * (2 * R + 1)); }
  const k = ROCK_DEPTH * ROCK_PER_TILE * 0.5;
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const o = (j * W + i) * 4, gx = (at(i + 1, j) - at(i - 1, j)) * k, gy = (at(i, j + 1) - at(i, j - 1)) * k, len = Math.hypot(gx, gy, 1);
    px[o] = Math.round(128 - (gx / len) * 127); px[o + 1] = Math.round(128 - (gy / len) * 127);
    px[o + 2] = Math.round(at(i, j) * 255);
    px[o + 3] = Math.round(255 * Math.max(0.25, Math.min(1, 1 - (mean[j * W + i] - at(i, j)) * 3.2)));
  }
  return px;
}
