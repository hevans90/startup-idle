/**
 * World v2 — ONLY WHAT CHANGED, SENT: a table of the whole map (its heights, its shade, a band's corners) that an
 * edit moved a few numbers of goes to the device as those few, not whole.
 *
 * What is sent is not what it costs to work out — it is carried to another process, and a burst of it stalls the
 * page: measured (2026-11-29, Chrome 158, a Mac), 288 KB written to a texture once every six frames held the frame
 * four and a half milliseconds, and two megabytes thirty — and an edit sent two megabytes, nearly all of it what
 * the device already had. So each table is kept as it was last sent, and the part that differs is found and sent.
 *
 * Without a device's own copy to write to — WebGL, a test, a table not drawn yet — the whole goes the usual way.
 * @see gpu-part.test
 */
import { RendererType, type Buffer, type Renderer, type TextureSource } from "pixi.js";

type Numbers = Float32Array | Uint32Array | Uint16Array | Uint8Array | Int32Array | Float64Array;
type Held = { _gpuData?: Record<number, { gpuBuffer?: GPUBuffer; gpuTexture?: GPUTexture } | undefined> };
type Gpu = { device: GPUDevice };

let renderer: Renderer | null = null;
/** The renderer whose device the parts are written to; none, and everything is sent whole. */
export const setPartRenderer = (r: Renderer | null) => { renderer = r; };
const device = (): GPUDevice | null => (renderer && renderer.type === RendererType.WEBGPU ? ((renderer as unknown as { gpu?: Gpu }).gpu?.device ?? null) : null);

const bytesOf = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
/**
 * Where two runs of bytes of one length first and last differ: `[first, last]`, or null where they are the same.
 * (By the bytes, so a number that is not a number is the same as itself.) Pure.
 */
export function differs(a: ArrayBufferView, b: ArrayBufferView): [number, number] | null {
  const x = bytesOf(a), y = bytesOf(b), n = x.length;
  // (Four bytes at a time where they lie so: most of a table is the same, and this is all of the work for it.)
  let i = 0;
  if (x.byteOffset % 4 === 0 && y.byteOffset % 4 === 0) {
    const X = new Uint32Array(x.buffer, x.byteOffset, n >> 2), Y = new Uint32Array(y.buffer, y.byteOffset, n >> 2);
    // (Eight of them a turn while they are the same: a table of a big map is megabytes, read at every edit.)
    let k = 0;
    const n8 = X.length & ~7;
    while (k < n8 && ((X[k] ^ Y[k]) | (X[k + 1] ^ Y[k + 1]) | (X[k + 2] ^ Y[k + 2]) | (X[k + 3] ^ Y[k + 3]) | (X[k + 4] ^ Y[k + 4]) | (X[k + 5] ^ Y[k + 5]) | (X[k + 6] ^ Y[k + 6]) | (X[k + 7] ^ Y[k + 7])) === 0) k += 8;
    while (k < X.length && X[k] === Y[k]) k++;
    i = k << 2;
  }
  while (i < n && x[i] === y[i]) i++;
  if (i >= n) return null;
  let j = n - 1;
  if (x.byteOffset % 4 === 0 && y.byteOffset % 4 === 0 && n % 4 === 0) {
    const X = new Uint32Array(x.buffer, x.byteOffset, n >> 2), Y = new Uint32Array(y.buffer, y.byteOffset, n >> 2);
    let k = X.length - 1;
    while (k << 2 > i && X[k] === Y[k]) k--;
    j = (k << 2) + 3;
  }
  while (j > i && x[j] === y[j]) j--;
  return [i, j];
}

/**
 * Every stretch of two runs of bytes of one length that differs, each `[first, last]` (whole fours of bytes), two
 * of them less than `gap` bytes apart taken as one: a table of several storeys changes in each of them, and from
 * the first of all to the last of all is most of the table. Pure.
 */
export function stretches(a: ArrayBufferView, b: ArrayBufferView, gap = 2048): [number, number][] {
  const d = differs(a, b);
  if (!d) return [];
  const x = bytesOf(a), y = bytesOf(b), out: [number, number][] = [];
  const lo = d[0] & ~3, hi = d[1] | 3;
  if (x.byteOffset % 4 !== 0 || y.byteOffset % 4 !== 0 || x.length % 4 !== 0) return [[lo, Math.min(hi, x.length - 1)]];
  const X = new Uint32Array(x.buffer, x.byteOffset, x.length >> 2), Y = new Uint32Array(y.buffer, y.byteOffset, x.length >> 2), g = gap >> 2;
  let from = lo >> 2, last = from;
  for (let k = from + 1, end = hi >> 2; k <= end; k++) {
    if (X[k] === Y[k]) continue;
    if (k - last > g) { out.push([from << 2, (last << 2) + 3]); from = k; }
    last = k;
  }
  out.push([from << 2, (last << 2) + 3]);
  return out;
}

const sent = new WeakMap<object, Uint8Array>();
let scratch = new Uint8Array(0);

/**
 * A texture's numbers changed: the parts that differ from what was last sent go to the device — each run of rows
 * that changed, no wider than the columns that did — or nothing where none does. `source.resource` is the table,
 * row by row from the top. @returns whether anything was sent.
 */
export function updateRows(source: TextureSource & { resource: Numbers }, within?: readonly (readonly [number, number])[]): boolean {
  const data = source.resource;
  // (Nothing of its own to compare: sent as it ever was.)
  if (!ArrayBuffer.isView(data)) { source.update(); return true; }
  const now = bytesOf(data), was = sent.get(source);
  const dev = device(), tex = dev ? (source as unknown as Held)._gpuData?.[renderer!.uid]?.gpuTexture : undefined;
  const H = source.pixelHeight, W = source.pixelWidth, row = now.length / H, texel = row / W;
  if (!was || was.length !== now.length || !dev || !tex || !Number.isInteger(row) || !Number.isInteger(texel) || tex.width !== W || tex.height !== H) {
    sent.set(source, now.slice());
    source.update();
    return true;
  }
  // (Only the rows the writer says it wrote, where it says: a big map's table is megabytes to read against itself.)
  let any = false;
  if (within) { for (const [a, b] of within) if (rowsIn(Math.max(0, a), Math.min(H - 1, b))) any = true; return any; }
  const d = differs(now, was);
  if (!d) return false;
  return rowsIn(Math.floor(d[0] / row), Math.floor(d[1] / row));
  function rowsIn(yA: number, yB: number): boolean {
  // (Row by row: where each differs, and the rows that do gathered while they follow one another.)
  let sentAny = false;
  let y0 = -1, x0 = 0, x1 = 0;
  const send = (y1: number) => {
    const w = x1 - x0 + 1, h = y1 - y0 + 1, n = w * texel;
    if (scratch.length < n * h) scratch = new Uint8Array(n * h);
    for (let y = 0; y < h; y++) {
      const o = (y0 + y) * row + x0 * texel;
      scratch.set(now.subarray(o, o + n), y * n);
      was!.set(now.subarray(o, o + n), o);
    }
    dev!.queue.writeTexture({ texture: tex!, origin: [x0, y0] }, scratch.buffer as ArrayBuffer, { offset: 0, bytesPerRow: n }, [w, h]);
    sentAny = true;
  };
  for (let y = yA; y <= yB; y++) {
    const r = differs(now.subarray(y * row, (y + 1) * row), was!.subarray(y * row, (y + 1) * row));
    if (!r) { if (y0 >= 0) { send(y - 1); y0 = -1; } continue; }
    const a = Math.floor(r[0] / texel), b = Math.floor(r[1] / texel);
    if (y0 < 0) { y0 = y; x0 = a; x1 = b; } else { if (a < x0) x0 = a; if (b > x1) x1 = b; }
  }
  if (y0 >= 0) send(yB);
  return sentAny;
  }
}

/**
 * A TEXTURE WITH NO TABLE OF ITS OWN HERE, filled by rows: `make` writes rows `y0` up to `y1` into the bytes it is
 * given, and they go to the device a strip at a time — a table as big as a big map is never held, here or on the
 * way. `null` where there is no renderer yet (ask again); `false` where it has no device of that kind (the caller
 * keeps a table, as ever).
 */
export function fillRows(source: TextureSource, texel: number, make: (y0: number, y1: number, out: Uint8Array) => void, strip = 1 << 20): boolean | null {
  if (!renderer) return null;
  const dev = device();
  if (!dev) return false;
  const tex = (renderer as unknown as { texture: { getGpuSource: (s: TextureSource) => GPUTexture } }).texture.getGpuSource(source);
  const W = source.pixelWidth, H = source.pixelHeight, rows = Math.max(1, Math.floor(strip / (W * texel))), out = new Uint8Array(rows * W * texel);
  for (let y = 0; y < H; y += rows) {
    const n = Math.min(rows, H - y);
    make(y, y + n, out);
    dev.queue.writeTexture({ texture: tex, origin: [0, y] }, out.buffer as ArrayBuffer, { offset: 0, bytesPerRow: W * texel }, [W, n]);
  }
  return true;
}

/**
 * A buffer's numbers are now `next`: where it is as long as it was, the stretches of them that differ are put into
 * the buffer's own array and sent, or nothing where none does; of another length, the whole is, as ever.
 */
export function updateRun(buffer: Buffer, next: Float32Array | Uint32Array): boolean {
  const was = buffer.data as Float32Array | Uint32Array | null;
  const dev = device(), gpu = dev ? (buffer as unknown as Held)._gpuData?.[renderer!.uid]?.gpuBuffer : undefined;
  if (!was || was.length !== next.length || was.constructor !== next.constructor) { buffer.data = next; return true; }
  const all = stretches(next, was);
  if (!all.length) return false;
  const direct = !!dev && !!gpu && gpu.size >= was.byteLength;
  for (const [a, b] of all) {
    was.set(next.subarray(a >> 2, (b >> 2) + 1), a >> 2);
    if (direct) dev!.queue.writeBuffer(gpu!, a, was.buffer as ArrayBuffer, was.byteOffset + a, b - a + 1);
  }
  if (!direct) buffer.update();
  return true;
}

/**
 * A stretch of a device's buffer the page keeps the numbers of (`data`, written at `at` bytes into it): the parts
 * that differ from what was last sent, or nothing. `key` says which stretch, for what was sent to be kept by.
 * `within` holds only where EVERY writing of the table says where it wrote: a change outside it is never sent.
 */
export function writeRun(dev: GPUDevice, buffer: GPUBuffer, at: number, data: Float32Array | Uint32Array, key: object, within?: readonly (readonly [number, number])[]): boolean {
  const now = bytesOf(data), was = sent.get(key);
  if (!was || was.length !== now.length) {
    sent.set(key, now.slice());
    dev.queue.writeBuffer(buffer, at, data);
    return true;
  }
  // (`within`: the stretches of it, bytes, the writer says it wrote — only those are read against what was sent.)
  let sentAny = false;
  for (const [lo, hi] of within ?? [[0, now.length - 1] as const]) {
    const p = Math.max(0, lo & ~3), q = Math.min(now.length, (hi | 3) + 1);
    if (q <= p) continue;
    for (const [a0, b0] of stretches(now.subarray(p, q), was.subarray(p, q))) {
      const a = a0 + p, b = b0 + p;
      was.set(now.subarray(a, b + 1), a);
      dev.queue.writeBuffer(buffer, at + a, data.buffer as ArrayBuffer, data.byteOffset + a, b - a + 1);
      sentAny = true;
    }
  }
  return sentAny;
}
/** What was sent of `key` is not known any more (the device's buffer is another): the whole goes next. */
export const forgetRun = (key: object) => { sent.delete(key); };
