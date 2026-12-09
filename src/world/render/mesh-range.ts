/**
 * A MESH THAT DRAWS A STRETCH OF ITS QUADS, not all of them: several meshes over one buffer, each its own part.
 *
 * Pixi draws a mesh's whole index buffer, so a band of the ground had buffers of its own — two thousand pairs on a
 * map of a thousand tiles, and no way to draw four bands in one call without a second copy of their corners. With
 * a stretch a mesh, a chunk of bands shares one pair: each band draws its part, and far out one mesh draws the lot.
 * @see ground-mesh layBand
 */
export type Range = { /** The first index drawn, and how many. */ start: number; size: number };
export type Ranged = { range?: Range };
type Draw = { start?: number; size?: number };

/** Start honouring `range` on a renderer's meshes; the function returned puts it back as it was. */
export function meshRanges(renderer: unknown): () => void {
  const r = renderer as { renderPipes?: { mesh?: { execute: (m: Ranged) => void } }; encoder?: { draw: (o: Draw) => void } };
  const pipe = r.renderPipes?.mesh, enc = r.encoder;
  if (!pipe || !enc) return () => {};
  const exec = pipe.execute, draw = enc.draw;
  let cur: Range | null = null;
  const mine = function (this: unknown, m: Ranged) {
    cur = m.range ?? null;
    try { exec.call(this, m); } finally { cur = null; }
  };
  const drawn = function (this: unknown, o: Draw) {
    if (cur) { o.start = cur.start; o.size = cur.size; }
    draw.call(this, o);
  };
  pipe.execute = mine;
  enc.draw = drawn;
  return () => {
    if (pipe.execute === mine) pipe.execute = exec;
    if (enc.draw === drawn) enc.draw = draw;
  };
}
