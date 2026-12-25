import { loadDeviceOpen } from "../load-progress";
import { installPipelinesSoon } from "./pipelines-soon";
/**
 * The WebGPU device, made HERE rather than by Pixi.
 *
 * Pixi makes its own and asks for three texture-compression features and
 * nothing else — the list is a literal in `GpuDeviceSystem` with no way in.
 * `timestamp-query` has to be asked for when a device is CREATED, and it is
 * the only way to find out what the GPU actually spends its time on: the frame
 * readout can only offer `frame - js`, which is the GPU's work and the wait
 * for vsync added together and is indistinguishable from either alone.
 *
 * What Pixi does leave open is `options.gpu` — hand it an adapter and a device
 * and it uses them and skips its own. So this makes the device with the
 * feature on where it exists, and the three Pixi wanted so that nothing it
 * relies on goes missing.
 *
 * ONCE, and cached as the PROMISE rather than the result: the editor asks for
 * it while it is mounting and a second ask must not make a second device.
 */

/** What Pixi asks for, so taking the job over does not take these away. */
const PIXI_WANTS = [
  "texture-compression-bc",
  "texture-compression-astc",
  "texture-compression-etc2",
] as const;

/** What this is all for. @see Stamps */
const TIMING = "timestamp-query";

export type HeldGpu = { adapter: GPUAdapter; device: GPUDevice };

let opened: Promise<HeldGpu | null> | null = null;

/**
 * The same thing, synchronously, once it has arrived.
 *
 * `openDevice` is a promise and most callers are happy to await it — but the
 * editor's panels are not: a slider's RANGE depends on what the device can do,
 * and a control cannot be half-rendered while a promise settles. The scene
 * opens the device while it mounts, so by the time anybody is dragging
 * anything this is filled in; before that it is null and callers take the
 * guaranteed minimum, which is the right answer for a machine with no WebGPU
 * anyway.
 */
let held: HeldGpu | null = null;
export const heldGpu = (): HeldGpu | null => held;

/**
 * WHY THERE IS NO DEVICE, when there is none: no WebGPU in this browser, no
 * adapter, or a device the adapter would not give. Null while one is held or
 * none has been asked for. It was silent — a machine without WebGPU fell
 * back to the CPU water with nothing in the console to say so. @see whyCpuWater
 */
let noDevice: string | null = null;
export const deviceWhy = (): string | null => noDevice;

/** What the adapter says it is, once a device is held; null if it says nothing (Firefox keeps it to itself). */
let adapterName: string | null = null;
export const adapterNameNow = (): string | null => adapterName;

/**
 * Why the device went, or null while it is still there.
 *
 * A device can be lost at any moment and for reasons that have nothing to do
 * with this program: the driver resets, the GPU is reclaimed while the tab is
 * in the background, the machine sleeps. Every call on a lost device is a
 * silent no-op and every `mapAsync` on it rejects — and those rejections are
 * caught on purpose all over the solver, because teardown makes them too. So
 * the failure mode without this was a map that quietly stopped moving with
 * nothing in the console to say why.
 */
let lost: string | null = null;

/** Whoever wants telling. Called once, on the frame the loss is noticed. */
const mourners = new Set<(why: string) => void>();

/** Whether the device has gone. @see onDeviceLost */
export const deviceLost = () => lost;

/**
 * Ask to be told when the device goes, and get an unsubscribe back.
 *
 * Called immediately if it has ALREADY gone, because a listener that arrives
 * after the event still needs to know — a scene rebuilt on a dead device is
 * the case this exists to prevent.
 */
export function onDeviceLost(fn: (why: string) => void): () => void {
  if (lost !== null) fn(lost);
  else mourners.add(fn);
  return () => mourners.delete(fn);
}

/** The least time between two reloads for a lost device, ms: one that goes again at once is not reloaded for twice. */
export const RELOAD_GAP = 60_000;
const RELOADED_AT = "gpu-lost-reloaded-at";

/** Whether a loss now is to be answered with a reload, given when the last one was (ms; null, never). */
export const mayReload = (now: number, last: number | null) => last === null || now - last >= RELOAD_GAP;

/** Whether a lost device reloads the page: in the game as it is played. In development the errors before it stay in the console to be read. */
const RELOAD_ON_LOSS = !import.meta.env?.DEV;

/** What the player is told while the map is blank and the page is not to reload itself. */
let blank: (() => void) | null = null, isBlank = false;
export function onBlankMap(fn: () => void): () => void {
  if (isBlank) fn();
  blank = fn;
  return () => { if (blank === fn) blank = null; };
}
const sayBlank = () => { isBlank = true; blank?.(); };

/**
 * THE PAGE LOADED AGAIN, since nothing less brings the canvas back: the game is saved as the page goes (the stores
 * as they change, the map on `pagehide`) and comes up where it was. Once the tab is showing — a device taken from a
 * tab in the background is not given back to it there — and not twice within a minute, so a machine that cannot
 * keep a device is left with the message and not a page loading for ever. `?noreload` in the address leaves it be.
 */
function reloadForLoss(): void {
  if (typeof window === "undefined" || typeof location === "undefined" || typeof document === "undefined") return;
  if (/[?&]noreload\b/.test(location.search)) { sayBlank(); return; }
  let last: number | null = null;
  try { const v = sessionStorage.getItem(RELOADED_AT); last = v === null ? null : Number(v); } catch { /* no storage: reload all the same */ }
  if (!mayReload(Date.now(), last)) { sayBlank(); return; }
  const go = () => {
    try { sessionStorage.setItem(RELOADED_AT, String(Date.now())); } catch { /* as above */ }
    location.reload();
  };
  if (!document.hidden) { go(); return; }
  const shown = () => { if (document.hidden) return; document.removeEventListener("visibilitychange", shown); go(); };
  document.addEventListener("visibilitychange", shown);
}

/** Say it once, to everyone, and remember it for whoever asks later. */
function mourn(why: string) {
  if (lost !== null) return;
  lost = why;
  // THE RENDERER IS ON THIS DEVICE TOO, which is the part that is easy to
  // miss and that no amount of solver bookkeeping fixes: Pixi was handed this
  // very device, so when it goes the canvas goes with it and the map is black
  // whatever the water does. What the handover below buys is a consistent
  // state and a message, not a picture. Rebuilding the renderer on a fresh
  // device means rebuilding every texture, buffer and pipeline Pixi holds,
  // and that is a different piece of work.
  console.error(
    "GPU: the device was lost —", why,
    "\nThe water has gone back to the host solver. The CANVAS is on the same "
    + "device and cannot come back without a reload" + (RELOAD_ON_LOSS ? ": the page reloads itself, once the tab is showing." : "."),
  );
  for (const fn of [...mourners]) {
    try { fn(why); } catch { /* a listener that throws is not the device's problem */ }
  }
  mourners.clear();
  if (RELOAD_ON_LOSS) reloadForLoss(); else sayBlank();
}

/**
 * THE FIRST ERROR IS THE ONLY ONE WORTH READING, and it was the one you could
 * never see.
 *
 * WebGPU poisons everything downstream of a mistake: an invalid texture makes
 * an invalid bind group, which makes an invalid command buffer, and each of
 * those reports itself once a frame at sixty frames a second saying only that
 * something earlier went wrong. Within about a second the console holds
 * thousands of them and the one message that named the actual fault has
 * scrolled out of the buffer. Finding a bad texture size this way cost most of
 * an afternoon.
 *
 * So the first real error is kept and shouted, and the cascade after it is
 * counted rather than printed. A cascade is not news — it is the same fault
 * being re-reported by everything that touched it.
 */
let firstError: string | null = null;
let cascade = 0;

/** The first GPU error that was not merely a consequence of another. */
export const gpuFirstError = () => firstError;

/** Whether a message is the API saying "something else went wrong earlier". */
const isCascade = (m: string) => m.includes("is invalid due to a previous error");

function report(message: string) {
  if (firstError !== null && isCascade(message)) {
    cascade++;
    // Once a thousand, so a wall that never stops is still visible as one.
    if (cascade % 1000 === 0) {
      console.warn(`GPU: ${cascade} further errors, all downstream of the first.`);
    }
    return;
  }
  if (firstError === null && !isCascade(message)) {
    firstError = message;
    console.error("GPU: FIRST ERROR —", message);
    return;
  }
  console.error("GPU:", message);
}

/**
 * `?gpuwhy=1` — name the call that went wrong, not the frames that noticed.
 *
 * The cascade above is only half the problem. The other half is that Pixi
 * creates its pipelines inside its OWN error scope, so a pipeline that fails
 * to build is never reported to `uncapturederror` at all: the first thing the
 * program hears is a render pass complaining about an invalid pipeline, an
 * indeterminate time later, with nothing to say which one or why. And it is
 * built once and cached, so it cannot be provoked into failing again.
 *
 * This wraps every creating call on the device in a scope of its own, which
 * catches the failure where it happens and with the descriptor's label still
 * in hand. Off unless asked for: a scope per call is a real cost, and this is
 * a thing you turn on when something has already gone wrong.
 */
const whyWanted = () =>
  typeof location !== "undefined" && new URLSearchParams(location.search).has("gpuwhy");

/** How many shaders and pipelines have been asked for, and when the first and the last were, ms from the page's start. */
const asked = { modules: 0, pipelines: 0, first: 0, last: 0, opened: 0, said: false, called: 0, adapter: 0 };

/** Count them: two additions a call. @see sayLoad */
function countPipelines(device: GPUDevice) {
  asked.opened = performance.now();
  const proto = Object.getPrototypeOf(device) as Record<string, unknown>;
  for (const name of ["createShaderModule", "createRenderPipeline", "createComputePipeline", "createRenderPipelineAsync", "createComputePipelineAsync"]) {
    const real = proto[name] as ((this: GPUDevice, d: unknown) => unknown) | undefined;
    if (!real) continue;
    proto[name] = function (this: GPUDevice, desc: unknown) {
      const t = performance.now();
      if (name === "createShaderModule") asked.modules++; else asked.pipelines++;
      if (!asked.first) asked.first = t;
      asked.last = t;
      return real.call(this, desc);
    };
  }
}

/**
 * WHERE A MAP'S FIRST LOAD WENT, said once in the console when the first frame of it has been drawn AND the GPU has
 * done everything asked of it up to then. A pipeline asked for costs this thread nothing — it is built in the GPU's
 * process, and on Direct3D that is each shader compiled, one after another, while the map waits unseen: a load of
 * two seconds here was ten on Windows, and nothing on this side of it said where they went.
 */
export function sayLoad(): void {
  const h = held;
  if (asked.said || !h) return;
  asked.said = true;
  const drawn = performance.now(), r = (v: number) => Math.round(v);
  // (When the GPU had done everything asked of it up to that first frame — the pipelines' shaders compiled among it.)
  let shown = 0;
  void h.device.queue.onSubmittedWorkDone().then(() => { shown = performance.now(); }).catch(() => { /* the device went */ });
  // (Once nothing more has been asked for in a second and a half: the water's passes are asked for after the
  // first frame of the ground is drawn.)
  const wait = setInterval(() => {
    if (performance.now() - asked.last < 1500) return;
    clearInterval(wait);
    const from = performance.now();
    void h.device.queue.onSubmittedWorkDone().then(() => {
      const done = performance.now();
      // (And what came before the device: the page and its scripts fetched, and the adapter asked for and given.)
      let page = "";
      try {
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        const res = (performance.getEntriesByType("resource") as PerformanceResourceTiming[]).filter((e) => e.responseEnd <= asked.first);
        const scripts = res.filter((e) => e.initiatorType === "script" || e.name.endsWith(".js"));
        const kb = Math.round(scripts.reduce((t, e) => t + (e.transferSize || 0), 0) / 1024);
        page = `page fetched by ${r(nav?.responseEnd ?? 0)} ms, parsed by ${r(nav?.domInteractive ?? 0)} · ${scripts.length} scripts (${kb} KB over the wire) in by ${r(Math.max(0, ...scripts.map((e) => e.responseEnd)))} ms · `
          + `adapter asked for at ${r(asked.called)} ms, given at ${r(asked.adapter)} · `;
      } catch { /* no timings here */ }
      console.info(
        `LOAD: ${page}device opened at ${r(asked.opened)} ms · first frame handed over at ${r(drawn)} ms and done by the GPU at ${r(shown)} · ${asked.modules} shaders and ${asked.pipelines} pipelines `
        + `asked for from ${r(asked.first)} to ${r(asked.last)} ms · the GPU had built and run them all by ${r(done)} ms`
        + `${done - from > 50 ? "" : " or sooner (it was idle when asked)"} — ${adapterName ?? "adapter hidden"}`,
      );
    }).catch(() => { /* the device went */ });
  }, 250);
}

function watchCreation(device: GPUDevice) {
  const calls = [
    "createShaderModule", "createRenderPipeline", "createComputePipeline",
    "createBindGroup", "createBindGroupLayout", "createTexture", "createBuffer",
  ] as const;
  // THE PROTOTYPE, not the instance. Pixi is handed this device, but anything
  // that made its own would report into the same console with none of its
  // calls watched — and a second device is one of the things worth ruling out.
  const proto = Object.getPrototypeOf(device) as Record<string, unknown>;
  for (const name of calls) {
    const real = proto[name] as (this: GPUDevice, d: unknown) => unknown;
    proto[name] = function (this: GPUDevice, desc: { label?: string }) {
      this.pushErrorScope("validation");
      const made = real.call(this, desc);
      void this.popErrorScope().then((e) => {
        if (e) console.error(`GPU: ${name}(${desc?.label ?? "unlabelled"}) —`, e.message);
      }).catch(() => { /* the device went; nothing to report it to */ });
      return made;
    };
  }
  watchSubmits(device);
  console.info("GPU: watching every creating call (?gpuwhy). This costs a scope per call.");
}

/**
 * AND WHO SUBMITTED IT, which the message cannot say.
 *
 * "[Buffer (unlabeled)] used in submit while destroyed" names neither the
 * buffer nor the caller, and by the time it surfaces the stack is gone: the
 * error is asynchronous and the submit that caused it is several frames back.
 * There are half a dozen things submitting here — the solver, the gathering,
 * the brink pass, Pixi's own render, and any harness that is open — and
 * nothing in the message tells them apart.
 *
 * So under the same switch every submit is scoped, with its own stack captured
 * at the call, and a failure prints the two together. A stack per submit is far
 * too expensive to leave on, which is why this lives behind `?gpuwhy` with the
 * rest.
 */
function watchSubmits(device: GPUDevice) {
  const proto = Object.getPrototypeOf(device.queue) as Record<string, unknown>;
  const real = proto.submit as (this: GPUQueue, b: readonly GPUCommandBuffer[]) => void;
  if (typeof real !== "function") return;
  proto.submit = function (this: GPUQueue, buffers: readonly GPUCommandBuffer[]) {
    const from = new Error("submitted here").stack;
    device.pushErrorScope("validation");
    real.call(this, buffers);
    void device.popErrorScope().then((e) => {
      if (e) console.error(`GPU: a submit was refused — ${e.message}\n${from}`);
    }).catch(() => { /* the device went; nothing to report it to */ });
  };
}

export function openDevice(): Promise<HeldGpu | null> {
  if (opened) return opened;
  opened = (async () => {
    const gpu = (navigator as unknown as { gpu?: GPU }).gpu;
    if (!gpu) {
      noDevice = "this browser has no WebGPU (navigator.gpu is missing: an old browser, an insecure origin, or WebGPU switched off)";
      console.warn("GPU:", noDevice);
      return null;
    }
    try {
      // (The one the page asked for as it loaded, if it did: @see index.html. Asked for here otherwise.)
      const early = window as unknown as { __adapter?: Promise<GPUAdapter | null>; __adapterAt?: number; __adapterGot?: number };
      asked.called = early.__adapter ? early.__adapterAt ?? performance.now() : performance.now();
      let adapter = early.__adapter ? await early.__adapter.catch(() => null) : null;
      if (early.__adapter && adapter) asked.adapter = early.__adapterGot ?? performance.now();
      early.__adapter = undefined;
      if (!adapter) { adapter = await gpu.requestAdapter(); asked.adapter = performance.now(); }
      if (!adapter) {
        noDevice = "the browser offered no GPU adapter (requestAdapter() gave null: WebGPU blocked for this GPU or driver, or chrome://gpu says it is disabled)";
        console.warn("GPU:", noDevice);
        return null;
      }
      const wanted = [TIMING, ...PIXI_WANTS]
        .filter((f) => adapter.features.has(f)) as GPUFeatureName[];
      // AND THE TEXTURE SIZE THE ADAPTER ALREADY HAS.
      //
      // A device gets the GUARANTEED limits unless it asks — 8,192 across for
      // a 2D texture — however much the hardware can actually do. The quad
      // list is a texture as wide as the widest band's worth of quads, eighty
      // per tile, so 8,192 stops at 102 tiles and a 128² map made a texture
      // the device refused. Nothing threw where the map was made: the texture
      // came back invalid, Pixi bound it anyway, and every frame after was a
      // wall of "invalid due to a previous error" with no first error to find.
      // This adapter reports 16,384, which is 204 tiles. Asking for what is
      // there costs nothing and cannot fail — a device may be asked for any
      // limit up to its adapter's.
      //
      // AND THE BUFFER SIZES, for the same reason and with the same silence
      // when they are missing. The solver keeps every field in one storage
      // buffer, and on a map with a deck that is two storeys of everything:
      // at 128 tiles it wants a 161 MB binding against the 128 the device
      // gets unasked, and at 204 a 407 MB buffer against 256. Neither throws.
      // The bind group comes back invalid, every frame after is "invalid due
      // to a previous error", and the water stops — the host's copy freezes at
      // whatever it last held and anything poured simply vanishes. This
      // adapter offers four gigabytes of both. @see mapSizeCeiling
      const device = await adapter.requestDevice({
        requiredFeatures: wanted,
        requiredLimits: {
          maxTextureDimension2D: adapter.limits.maxTextureDimension2D,
          maxStorageBufferBindingSize: adapter.limits.maxStorageBufferBindingSize,
          maxBufferSize: adapter.limits.maxBufferSize,
        },
      });
      // SUBSCRIBED ONCE, HERE, because this is the only place a device is
      // made. `lost` RESOLVES rather than rejecting, so there is nothing to
      // catch and a `.then` is the whole of it.
      //
      // EVERY REASON COUNTS, INCLUDING "destroyed". The instinct is to treat a
      // destroy as a deliberate teardown and stay quiet, and it would be right
      // in a program that destroys its own device. Nothing here ever does —
      // the device outlives every scene and every solver on purpose — so a
      // destroy can only have come from outside, and the map is just as dead
      // as for any other reason. It is also the only way to stage one, which
      // is how this gets tested at all.
      void device.lost.then((info) => {
        mourn(info.message || info.reason || "no reason given");
      });
      // AND ERRORS NOBODY SCOPED. The solver pushes a validation scope on its
      // first four frames and nothing after, so a pipeline that only goes
      // wrong on the thousandth frame had nowhere to be reported. This is the
      // catch-all: it costs nothing and it is the difference between a bug
      // with a message and a map that stopped drawing.
      device.addEventListener("uncapturederror", (e) => {
        report((e as GPUUncapturedErrorEvent).error.message);
      });
      if (whyWanted()) watchCreation(device);
      countPipelines(device);
      // (And those a loading map asks for, built in the background. @see pipelines-soon)
      installPipelinesSoon(device);
      held = { adapter, device };
      loadDeviceOpen();
      const info = (adapter as unknown as { info?: { vendor?: string; architecture?: string; description?: string } }).info;
      adapterName = [info?.vendor, info?.architecture, info?.description].filter(Boolean).join(" ") || null;
      console.info("GPU: WebGPU device opened —", adapterName ?? "adapter details hidden");
      return held;
    } catch (e) {
      // No WebGPU, or an adapter that will not give a device. Pixi makes its
      // own and falls back to WebGL exactly as it did before this existed.
      noDevice = `the adapter would not give a device: ${e instanceof Error ? e.message : String(e)}`;
      console.warn("GPU:", noDevice);
      return null;
    }
  })();
  return opened;
}

/**
 * The widest 2D texture this device will make, or the guaranteed minimum.
 *
 * The guarantee is what a caller gets when there is no device at all — WebGL,
 * or a machine with no WebGPU — because that is the one number that is true
 * everywhere, and a map sized for it works on anything.
 */
export const MIN_TEXTURE_DIMENSION = 8192;
export const textureLimit = (device: GPUDevice | null | undefined): number =>
  device?.limits.maxTextureDimension2D ?? MIN_TEXTURE_DIMENSION;

/** Whether this device can be asked when the GPU started and stopped. */
export const canTime = (device: GPUDevice | null | undefined) =>
  !!device && device.features.has(TIMING);
