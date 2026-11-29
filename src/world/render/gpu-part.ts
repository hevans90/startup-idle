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
    let k = 0;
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

const sent = new WeakMap<object, Uint8Array>();

/**
 * A texture's numbers changed: the rows that differ from what was last sent go to the device, or nothing where
 * none does. `source.resource` is the table, row by row from the top. @returns whether anything was sent.
 */
export function updateRows(source: TextureSource & { resource: Numbers }): boolean {
  const data = source.resource;
  // (Nothing of its own to compare: sent as it ever was.)
  if (!ArrayBuffer.isView(data)) { source.update(); return true; }
  const now = bytesOf(data), was = sent.get(source);
  const dev = device(), tex = dev ? (source as unknown as Held)._gpuData?.[renderer!.uid]?.gpuTexture : undefined;
  const H = source.pixelHeight, W = source.pixelWidth, row = now.length / H;
  if (!was || was.length !== now.length || !dev || !tex || !Number.isInteger(row) || tex.width !== W || tex.height !== H) {
    sent.set(source, now.slice());
    source.update();
    return true;
  }
  const d = differs(now, was);
  if (!d) return false;
  const y0 = Math.floor(d[0] / row), y1 = Math.floor(d[1] / row);
  was.set(now.subarray(y0 * row, (y1 + 1) * row), y0 * row);
  dev.queue.writeTexture({ texture: tex, origin: [0, y0] }, data.buffer as ArrayBuffer, { offset: data.byteOffset + y0 * row, bytesPerRow: row }, [W, y1 - y0 + 1]);
  return true;
}

/**
 * A buffer's numbers are now `next`: where it is as long as it was, the run of them that differs is put into the
 * buffer's own array and sent, or nothing where none does; of another length, the whole is, as ever.
 */
export function updateRun(buffer: Buffer, next: Float32Array | Uint32Array): boolean {
  const was = buffer.data as Float32Array | Uint32Array | null;
  const dev = device(), gpu = dev ? (buffer as unknown as Held)._gpuData?.[renderer!.uid]?.gpuBuffer : undefined;
  if (!was || was.length !== next.length || was.constructor !== next.constructor) { buffer.data = next; return true; }
  const d = differs(next, was);
  if (!d) return false;
  // (Whole numbers of four bytes: the device takes no less.)
  const a = d[0] >> 2, b = d[1] >> 2;
  was.set(next.subarray(a, b + 1), a);
  if (dev && gpu && gpu.size >= was.byteLength) dev.queue.writeBuffer(gpu, a * 4, was.buffer as ArrayBuffer, was.byteOffset + a * 4, (b - a + 1) * 4);
  else buffer.update();
  return true;
}

/**
 * A stretch of a device's buffer the page keeps the numbers of (`data`, written at `at` bytes into it): the run
 * that differs from what was last sent, or nothing. `key` says which stretch, for what was sent to be kept by.
 */
export function writeRun(dev: GPUDevice, buffer: GPUBuffer, at: number, data: Float32Array | Uint32Array, key: object): boolean {
  const now = bytesOf(data), was = sent.get(key);
  if (!was || was.length !== now.length) {
    sent.set(key, now.slice());
    dev.queue.writeBuffer(buffer, at, data);
    return true;
  }
  const d = differs(now, was);
  if (!d) return false;
  const a = d[0] & ~3, b = d[1] | 3;
  was.set(now.subarray(a, b + 1), a);
  dev.queue.writeBuffer(buffer, at + a, data.buffer as ArrayBuffer, data.byteOffset + a, b - a + 1);
  return true;
}
/** What was sent of `key` is not known any more (the device's buffer is another): the whole goes next. */
export const forgetRun = (key: object) => { sent.delete(key); };
