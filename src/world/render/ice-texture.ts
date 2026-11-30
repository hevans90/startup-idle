/**
 * World v2 — THE ICE'S RELIEF, as a picture: one patch of a frozen lake's top — plates of ice, each at its own
 * level and leaning its own way, the cracks between them cut down into it, rubble thrown up along the breaks that
 * have worked, finer crazing inside a plate, hollows the wind has scoured — worked out once as HEIGHTS and kept as
 * a texture the water's shader reads where it is frozen (@see water-gpu waterLook): which way the top leans at a
 * point, how high it stands, and how near a crack it is. So thick ice is lit as a thing with a shape, and its
 * cracks are in it, not drawn on it.
 *
 * A patch `ICE_ACROSS` tiles a side, the same at its edges as at the edges across from them, so it repeats over a
 * lake with no seam. Four bytes a point: the lean across and down (128 level), the height, and how open — 255 on
 * a plate, nought in a crack. Pure: the same picture every time. @see ice-texture.test, rock-texture
 */

/** The patch, tiles a side; and its points a tile. */
export const ICE_ACROSS = 8, ICE_PER_TILE = 64;
/** Its size, points. */
export const ICE_SIZE = ICE_ACROSS * ICE_PER_TILE;
/** Plates a side of the patch, and the cells of the finer crazing inside them. */
const PLATES = 6, CRAZE = 17;

const hash = (x: number, y: number, salt: number) => {
  let h = Math.imul(x, 0x27d4eb2d) ^ Math.imul(y, 0x165667b1) ^ Math.imul(salt, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
};
const wrap = (i: number, n: number) => ((i % n) + n) % n;
/** Smooth noise that repeats every `n` cells, 0–1. */
function noise(x: number, y: number, n: number, salt: number): number {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const at = (di: number, dj: number) => hash(wrap(i + di, n), wrap(j + dj, n), salt);
  return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
}
const ease = (a: number, b: number, t: number) => { const k = Math.max(0, Math.min(1, (t - a) / (b - a))); return k * k * (3 - 2 * k); };

/**
 * The plates of a lattice `n` a side at a point (in its cells): how far the point is from the nearest break
 * between two (nought on one), which plate it is on, and which is across the break. A point scattered in every
 * cell, the plates the ground nearest each: straight breaks meeting at angles, as ice parts.
 */
function plates(x: number, y: number, n: number, salt: number): { edge: number; own: number; other: number } {
  const cx = Math.floor(x), cy = Math.floor(y);
  let f1 = 9, f2 = 9, own = 0, other = 0;
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const qx = cx + i, qy = cy + j, wx = wrap(qx, n), wy = wrap(qy, n);
    const dx = qx + hash(wx, wy, salt) - x, dy = qy + hash(wx, wy, salt + 1) - y, d = Math.hypot(dx, dy), id = wy * n + wx;
    if (d < f1) { f2 = f1; other = own; f1 = d; own = id; } else if (d < f2) { f2 = d; other = id; }
  }
  return { edge: f2 - f1, own, other };
}

/** The heights of the patch, 0–1, a point a `1 / ICE_PER_TILE` of a tile, row by row; and how open each point is, 0–1. */
export function iceHeights(): { height: Float32Array; open: Float32Array } {
  const S = ICE_SIZE, height = new Float32Array(S * S), open = new Float32Array(S * S);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    // (In the plates' own cells, the whole pushed about a little first: a break wanders.)
    const u0 = (i + 0.5) / S, v0 = (j + 0.5) / S;
    const u = u0 * PLATES + 0.22 * (noise(u0 * 12, v0 * 12, 12, 3) - 0.5) + 0.06 * (noise(u0 * 40, v0 * 40, 40, 5) - 0.5);
    const v = v0 * PLATES + 0.22 * (noise(u0 * 12, v0 * 12, 12, 7) - 0.5) + 0.06 * (noise(u0 * 40, v0 * 40, 40, 9) - 0.5);
    const p = plates(u, v, PLATES, 11);
    // A PLATE: at its own level — one rafted a little over the next.
    let h = 0.5 + (hash(p.own, 3, 13) - 0.5) * 0.14;
    // THE BREAK between two: cut down into the ice, narrow, its lips worn round. Wider where it has worked.
    const pair = Math.min(p.own, p.other) * 977 + Math.max(p.own, p.other), worked = hash(pair, 4, 17);
    const wide = 0.012 + 0.02 * worked;
    const crack = 1 - ease(wide * 0.35, wide, p.edge);
    // RUBBLE along the breaks that have worked hard: blocks thrown up either side, uneven.
    const lumps = noise(u0 * 90, v0 * 90, 90, 19) * 0.6 + noise(u0 * 200, v0 * 200, 200, 23) * 0.4;
    const ridge = worked > 0.62 ? (1 - ease(0.015, 0.11, p.edge)) * ease(0.62, 0.8, worked) * (0.35 + 0.65 * lumps) : 0;
    // CRAZING inside a plate: finer breaks, shallow, in some plates and not others.
    const c = plates(u0 * CRAZE + 0.3 * (noise(u0 * 30, v0 * 30, 30, 29) - 0.5), v0 * CRAZE + 0.3 * (noise(u0 * 30, v0 * 30, 30, 31) - 0.5), CRAZE, 37);
    const crazed = ease(0.45, 0.7, hash(p.own, 5, 13)) * (1 - ease(0.02, 0.075, c.edge)) * (1 - crack);
    // And the top itself: scoured into broad hollows, rippled along the wind, pitted fine.
    const swell = noise(u0 * 5, v0 * 5, 5, 41) - 0.5, wind = noise(u0 * 9 + v0 * 4, v0 * 26 - u0 * 9, 0x7fff, 43) - 0.5;
    h += 0.16 * swell + 0.035 * (noise(u0 * 60, v0 * 60, 60, 47) - 0.5) + 0.3 * ridge - 0.42 * crack - 0.045 * crazed;
    // (The wind's ripples do not repeat with the patch: faded out toward its edges so no seam shows.)
    const inside = ease(0, 0.08, Math.min(u0, 1 - u0, v0, 1 - v0));
    h += 0.04 * wind * inside;
    height[j * S + i] = Math.max(0, Math.min(1, h));
    open[j * S + i] = 1 - Math.max(crack, 0.3 * crazed);
  }
  return { height, open };
}

/** How deep the relief is against a tile: what its leans are worked out by. */
export const ICE_DEPTH = 0.22;
/** The picture: four bytes a point — the lean across and down the patch (128 level), the height, how open. */
export function icePicture(): Uint8Array {
  const S = ICE_SIZE, { height: h, open } = iceHeights(), px = new Uint8Array(S * S * 4);
  const at = (i: number, j: number) => h[wrap(j, S) * S + wrap(i, S)];
  const k = ICE_DEPTH * ICE_PER_TILE * 0.5;
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const o = (j * S + i) * 4, gx = (at(i + 1, j) - at(i - 1, j)) * k, gy = (at(i, j + 1) - at(i, j - 1)) * k, len = Math.hypot(gx, gy, 1);
    px[o] = Math.round(128 - (gx / len) * 127); px[o + 1] = Math.round(128 - (gy / len) * 127);
    px[o + 2] = Math.round(h[j * S + i] * 255);
    px[o + 3] = Math.round(open[j * S + i] * 255);
  }
  return px;
}

/** The lots' picture: points a side, and how many of its points a cell of its noise is. */
export const LOTS_SIZE = 128, LOTS_CELL = 8;
/**
 * FOUR SMOOTH NOISES IN ONE PICTURE, a byte each, repeating with no seam: what the ice's look draws its patches,
 * drifts and grain from — one look at this for four of what was worked out a pixel, and the look asks seventeen.
 * A cell every `LOTS_CELL` points, sixteen cells a side — eight points to a cell, so that read between its points
 * it is a curve and not the flats and creases four gave (which, with one lattice under every reading, drew the
 * lake as a checkerboard); and each a broad swell with a finer one over it, so no reading is one lattice's blobs.
 * @see water-gpu waterLook
 */
export function iceLots(): Uint8Array {
  const S = LOTS_SIZE, n = S / LOTS_CELL, px = new Uint8Array(S * S * 4);
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) for (let c = 0; c < 4; c++) {
    const u = i / LOTS_CELL, v = j / LOTS_CELL;
    // (The finer one pushed about by a third: its cells do not sit square on the broad one's.)
    const wu = u + 0.6 * (noise(u * 0.5 + 3.3, v * 0.5 + 1.7, n / 2, 131 + c) - 0.5), wv = v + 0.6 * (noise(u * 0.5 + 7.1, v * 0.5 + 5.9, n / 2, 137 + c) - 0.5);
    const mixed = 0.62 * noise(wu, wv, n, 101 + c * 7) + 0.38 * noise(u * 2 + 0.37, v * 2 + 0.61, n * 2, 151 + c * 5);
    // (Spread again to nought and one: two added are bunched round a half, and the look's lines are drawn for one.)
    px[(j * S + i) * 4 + c] = Math.round(255 * Math.max(0, Math.min(1, 0.5 + (mixed - 0.5) * 1.45)));
  }
  return px;
}
