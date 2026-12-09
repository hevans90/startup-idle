/**
 * A BIG TABLE SENT TO THE DEVICE A STRIP AT A TIME, not whole.
 *
 * What is written to a texture or a buffer is carried to another process in memory both hold, and the browser
 * keeps that memory, as big as the biggest thing ever sent, for the next. A map of a thousand tiles sent tables of
 * sixty megabytes in one write (the grass's green, the night's scene), and so each process held two blocks that
 * size for good (measured 2026-12-09: 338 MB of such blocks against 206 on a small map). A strip at a time, the
 * blocks are no bigger than a strip.
 * @see strip-writes.test
 */
type Queue = {
  writeTexture: (dest: { texture: unknown; origin?: unknown; mipLevel?: number; aspect?: unknown }, data: ArrayBuffer | ArrayBufferView, layout: { offset?: number; bytesPerRow?: number; rowsPerImage?: number }, size: unknown) => void;
  writeBuffer: (buffer: unknown, at: number, data: ArrayBuffer | ArrayBufferView, from?: number, size?: number) => void;
};

/** The most sent in one write, bytes. */
export const STRIP = 2 << 20;

const three = (v: unknown, fill: number): [number, number, number] => {
  if (Array.isArray(v) || ArrayBuffer.isView(v)) { const a = v as ArrayLike<number>; return [a[0] ?? fill, a[1] ?? fill, a[2] ?? fill]; }
  const o = (v ?? {}) as { x?: number; y?: number; z?: number; width?: number; height?: number; depthOrArrayLayers?: number };
  return [o.x ?? o.width ?? fill, o.y ?? o.height ?? fill, o.z ?? o.depthOrArrayLayers ?? fill];
};

/** Start sending a device's big writes in strips; the function returned puts its queue back as it was. */
export function stripWrites(queue: unknown, strip = STRIP): () => void {
  const q = queue as Queue | null | undefined;
  if (!q || typeof q.writeTexture !== "function" || typeof q.writeBuffer !== "function") return () => {};
  const tex = q.writeTexture, buf = q.writeBuffer;
  const texture: Queue["writeTexture"] = function (this: unknown, dest, data, layout, size) {
    const [w, h, d] = three(size, 1), row = layout.bytesPerRow ?? 0;
    // (Rows of one flat picture only: anything else goes as it ever did.)
    // (And only one whose rows are a texel high: a packed sheet's are four, and it has a quarter of the bytes.)
    const flat = data.byteLength - (layout.offset ?? 0) > row * (h - 1);
    if (d !== 1 || row <= 0 || h < 2 || row * h <= strip || !flat) { tex.call(this, dest, data, layout, size as never); return; }
    const [x, y, z] = three(dest.origin, 0), rows = Math.max(1, Math.floor(strip / row));
    for (let r = 0; r < h; r += rows) {
      const n = Math.min(rows, h - r);
      tex.call(this, { ...dest, origin: [x, y + r, z] }, data, { offset: (layout.offset ?? 0) + r * row, bytesPerRow: row }, [w, n, 1] as never);
    }
  };
  const buffer: Queue["writeBuffer"] = function (this: unknown, to, at, data, from = 0, size) {
    // (A view's place and length are in its own numbers; bare bytes' are in bytes.)
    const each = ArrayBuffer.isView(data) ? ((data as unknown as { BYTES_PER_ELEMENT?: number }).BYTES_PER_ELEMENT ?? 1) : 1;
    const all = ArrayBuffer.isView(data) ? data.byteLength / each : data.byteLength, n = size ?? all - from;
    if (n * each <= strip) { buf.call(this, to, at, data, from, size); return; }
    // (Whole fours of bytes a strip: a buffer is written at a multiple of four.)
    const step = Math.max(1, Math.floor(strip / each / 4) * 4);
    for (let k = 0; k < n; k += step) buf.call(this, to, at + k * each, data, from + k, Math.min(step, n - k));
  };
  q.writeTexture = texture;
  q.writeBuffer = buffer;
  return () => {
    if (q.writeTexture === texture) q.writeTexture = tex;
    if (q.writeBuffer === buffer) q.writeBuffer = buf;
  };
}
