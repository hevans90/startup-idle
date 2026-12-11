/**
 * World v2 — A MAP'S PIPELINES BUILT WHILE IT LOADS, NOT IN THE WAY OF THE PAGE.
 *
 * `createRenderPipeline` costs this thread nothing: the shader is compiled in the browser's GPU process, on the one
 * thread that also puts the page itself on the screen. A map asks for eighty of them in its first frames — the
 * water's solver alone is fifty — and on a slow machine with Direct3D each is a compile of its own, one after
 * another: the whole page, the React side of it too, stood still for as long as they took. Minutes, on a bad one.
 *
 * `createRenderPipelineAsync` is the same pipeline built on the GPU process's other threads, several at once, and
 * the page drawn meanwhile. But its answer comes later, and everything here is written to be handed a pipeline at
 * once. So, WHILE A MAP IS LOADING and only for whoever asks (@see pipelinesSoon), the plain call hands back a
 * STAND-IN: it is asked for in the background, and until it has come
 *  - a pass that is given it draws and dispatches nothing (@see install) — the loading screen is over the map;
 *  - a bind group made from its layout is made when it has come, the first time it is set.
 * Once it has come the stand-in is passed through to the real one, for good.
 *
 * WHAT CANNOT WAIT DOES NOT: a picture drawn once and kept (the people's sheets, the houses' lit pages) is not asked
 * for through here, and Pixi's pipeline for one — which may be one the window is already waiting on — is built
 * there and then (@see pixiPipelinesSoon). And what keeps a state of its own — the water's solver — is built with
 * stand-ins and not handed over until all of them have come (@see buildSoon).
 */
type Pipe = GPURenderPipeline | GPUComputePipeline;
type StandIn = {
  __soon: true;
  real: Pipe | null;
  /** Built here and now, the old way: for what cannot wait. */
  make: () => Pipe;
  getBindGroupLayout: (i: number) => unknown;
  label: string;
};
type SoonLayout = { __soonLayout: true; pipe: StandIn; index: number };
type SoonGroup = { __soonGroup: true; device: GPUDevice; desc: GPUBindGroupDescriptor; real: GPUBindGroup | null };
type Dead = { __dead?: boolean };
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Fn = (this: any, ...a: any[]) => unknown;

/** A map is loading: stand-ins are handed out to those who ask. */
let warming = false;
/** Who is asking, nested. */
let asking = 0;
/** Stand-ins not yet come. */
let pending = 0;
/** The stand-ins made in the build now under way. @see buildSoon */
let collecting: Promise<void>[] | null = null;
const told = new Set<() => void>();
const tell = () => { for (const fn of [...told]) fn(); };

/** How many pipelines asked for in the background have not come. */
export const pipelinesPending = (): number => pending;
export const onPipelinesPending = (fn: () => void): (() => void) => { told.add(fn); return () => told.delete(fn); };
/** A map's load beginning, or over: after it, a pipeline is built the plain way, as it is asked for. */
export const pipelinesWarming = (on: boolean): void => { warming = on; };
export const arePipelinesWarming = (): boolean => warming;

/** Whatever `fn` asks for may come late: what it draws with them is drawn afresh every frame. */
export function pipelinesSoon<T>(fn: () => T): T {
  asking++;
  try { return fn(); } finally { asking--; }
}

/**
 * Build a thing that keeps a state of its own, its pipelines in the background: `ready` is when all of them have
 * come (null, none was waited for) and it must not be used before — a pass of it skipped is a state half written.
 */
export function buildSoon<T>(make: () => T): { value: T; ready: Promise<void> | null } {
  const outer = collecting;
  const mine: Promise<void>[] = (collecting = []);
  try {
    const value = pipelinesSoon(make);
    if (outer) outer.push(...mine);
    return { value, ready: mine.length ? Promise.all(mine).then(() => undefined) : null };
  } finally { collecting = outer; }
}

const isStandIn = (p: unknown): p is StandIn => !!p && (p as StandIn).__soon === true;

/** The stand-in's pipeline here and now, if it has not come: for a picture that is drawn once. */
export function pipelineNow(p: unknown): void {
  if (isStandIn(p) && !p.real) p.real = p.make();
}

const INSTALLED = Symbol.for("startup-idle.pipelines-soon");

/** Put the stand-ins in: once for the page, on the device's and the passes' prototypes. */
export function installPipelinesSoon(device: GPUDevice): void {
  const proto = Object.getPrototypeOf(device) as Record<string | symbol, unknown>;
  if (proto[INSTALLED]) return;
  proto[INSTALLED] = true;
  for (const [plain, later] of [["createRenderPipeline", "createRenderPipelineAsync"], ["createComputePipeline", "createComputePipelineAsync"]] as const) {
    const real = proto[plain] as Fn | undefined, realLater = proto[later] as ((this: unknown, d: unknown) => Promise<Pipe>) | undefined;
    if (!real || !realLater) continue;
    proto[plain] = function (this: GPUDevice, desc: { label?: string }) {
      if (!warming || asking === 0) return real.call(this, desc);
      const s: StandIn = {
        __soon: true, real: null, label: desc?.label ?? "",
        make: () => real.call(this, desc) as Pipe,
        getBindGroupLayout: (i) => (s.real ? s.real.getBindGroupLayout(i) : ({ __soonLayout: true, pipe: s, index: i } satisfies SoonLayout)),
      };
      pending++;
      tell();
      let asked: Promise<Pipe>;
      try { asked = realLater.call(this, desc); } catch (e) { asked = Promise.reject(e instanceof Error ? e : new Error(String(e))); }
      const done = asked.then(
        (p) => { s.real ??= p; },
        // (One that would not build: asked for the plain way, which says why in the console as it always did.)
        () => { if (!s.real) { try { s.real = s.make(); } catch { /* the device went */ } } },
      ).then(() => { pending--; tell(); });
      collecting?.push(done);
      return s;
    };
  }

  // A BIND GROUP FROM A STAND-IN'S LAYOUT: made when its pipeline has come. @see setBindGroup below
  const realGroup = proto.createBindGroup as Fn;
  const groupNow = (device: GPUDevice, desc: GPUBindGroupDescriptor, l: SoonLayout): GPUBindGroup | null =>
    l.pipe.real ? realGroup.call(device, { ...desc, layout: l.pipe.real.getBindGroupLayout(l.index) }) as GPUBindGroup : null;
  proto.createBindGroup = function (this: GPUDevice, desc: GPUBindGroupDescriptor) {
    const l = desc?.layout as unknown as SoonLayout | undefined;
    if (!l || l.__soonLayout !== true) return realGroup.call(this, desc);
    return groupNow(this, desc, l) ?? ({ __soonGroup: true, device: this, desc, real: null } satisfies SoonGroup);
  };

  const passes = [
    [typeof GPURenderPassEncoder !== "undefined" ? GPURenderPassEncoder.prototype : null, ["draw", "drawIndexed", "drawIndirect", "drawIndexedIndirect"]],
    [typeof GPUComputePassEncoder !== "undefined" ? GPUComputePassEncoder.prototype : null, ["dispatchWorkgroups", "dispatchWorkgroupsIndirect"]],
  ] as const;
  for (const [p, works] of passes) {
    if (!p) continue;
    const pass = p as unknown as Record<string, Fn>;
    const setPipeline = pass.setPipeline;
    pass.setPipeline = function (this: Dead, pipe: unknown) {
      if (isStandIn(pipe)) {
        // NOT COME: this pass does nothing until it is given one that has.
        if (!pipe.real) { this.__dead = true; return undefined; }
        pipe = pipe.real;
      }
      if (this.__dead) this.__dead = false;
      return setPipeline.call(this, pipe);
    };
    const setBindGroup = pass.setBindGroup;
    // (Handed on as they came, with no list made of them: these are called thousands of times a frame.)
    /* eslint-disable prefer-rest-params */
    pass.setBindGroup = function (this: Dead, _index: unknown, group: unknown) {
      const g = group as SoonGroup | null | undefined;
      if (g && g.__soonGroup === true) {
        g.real ??= groupNow(g.device, g.desc, g.desc.layout as unknown as SoonLayout);
        // (Its pipeline has not come, so neither has the pass's: nothing is drawn with it.)
        if (!g.real) return undefined;
        const a = Array.from(arguments) as unknown[];
        a[1] = g.real;
        return setBindGroup.apply(this, a);
      }
      return setBindGroup.apply(this, arguments as unknown as unknown[]);
    };
    for (const name of works) {
      const work = pass[name];
      if (!work) continue;
      pass[name] = function (this: Dead) {
        if (this.__dead) return undefined;
        return work.apply(this, arguments as unknown as unknown[]);
      };
    }
    /* eslint-enable prefer-rest-params */
  }
}

type PixiPipelines = { getPipeline: (...a: unknown[]) => unknown };
// (`renderingToScreen`, not the target's `isRoot`: that is true of whatever a render was asked to draw into.)
type PixiRenderer = { pipeline?: PixiPipelines; renderTarget?: { renderingToScreen?: boolean; renderTarget?: unknown } };

/** Pixi's draws into a texture inside `fn` are drawn afresh every frame too: their pipelines may come late. */
let lagging = 0;
export function pipelinesMayLag<T>(fn: () => T): T {
  lagging++;
  try { return fn(); } finally { lagging--; }
}

/**
 * PIXI'S OWN PIPELINES, which it asks for as each thing is first drawn: in the background for what is drawn on the
 * window, every frame. Into a texture it is a picture drawn once and kept, and that one is built there and then —
 * the window's own stand-in too, if it is the same pipeline. Returns the undo.
 */
export function pixiPipelinesSoon(renderer: unknown): () => void {
  const r = renderer as PixiRenderer, sys = r.pipeline;
  if (!sys || typeof sys.getPipeline !== "function") return () => {};
  const real = sys.getPipeline;
  const undo = () => { if (sys.getPipeline === mine) sys.getPipeline = real; };
  const mine = function (this: unknown, ...a: unknown[]) {
    if (!warming) {
      // (The load over and nothing waited for: Pixi's own again.)
      if (pending === 0) undo();
    } else if (lagging > 0 || r.renderTarget?.renderingToScreen) {
      return pipelinesSoon(() => real.apply(this, a));
    }
    const out = real.apply(this, a);
    pipelineNow(out);
    return out;
  };
  sys.getPipeline = mine;
  return undo;
}
