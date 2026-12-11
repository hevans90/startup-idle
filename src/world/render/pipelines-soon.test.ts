import { beforeAll, expect, test } from "bun:test";

// A device and its passes, as far as the stand-ins touch them.
class FakePass {
  log: string[] = [];
  setPipeline(p: { name: string }) { this.log.push(`pipe ${p.name}`); }
  setBindGroup(i: number, g: { name: string }) { this.log.push(`group ${i} ${g.name}`); }
  draw(n: number) { this.log.push(`draw ${n}`); }
  drawIndexed() { this.log.push("drawIndexed"); }
  drawIndirect() { this.log.push("drawIndirect"); }
  drawIndexedIndirect() { this.log.push("drawIndexedIndirect"); }
  dispatchWorkgroups(n: number) { this.log.push(`dispatch ${n}`); }
  dispatchWorkgroupsIndirect() { this.log.push("dispatchIndirect"); }
}
class FakeRenderPass extends FakePass {}
class FakeComputePass extends FakePass {}
const waiting: (() => void)[] = [];
class FakeDevice {
  plain = 0;
  createRenderPipeline(d: { label: string }) { this.plain++; return { name: `${d.label} plain`, getBindGroupLayout: (i: number) => ({ of: d.label, i }) }; }
  createComputePipeline(d: { label: string }) { this.plain++; return { name: `${d.label} plain`, getBindGroupLayout: (i: number) => ({ of: d.label, i }) }; }
  createRenderPipelineAsync(d: { label: string }) { return new Promise((r) => waiting.push(() => r({ name: `${d.label} later`, getBindGroupLayout: (i: number) => ({ of: d.label, i }) }))); }
  createComputePipelineAsync(d: { label: string }) { return new Promise((r) => waiting.push(() => r({ name: `${d.label} later`, getBindGroupLayout: (i: number) => ({ of: d.label, i }) }))); }
  createBindGroup(d: { layout: { of: string; i: number } }) { return { name: `group of ${d.layout.of}` }; }
}
// (Turns of the promise queue, not a timer: the tests' clock is held.)
const turns = async () => { for (let i = 0; i < 8; i++) await Promise.resolve(); };
const come = async () => { for (const w of waiting.splice(0)) w(); await turns(); };

let soon: typeof import("./pipelines-soon");
const device = new FakeDevice();
type Any = any; // eslint-disable-line @typescript-eslint/no-explicit-any
beforeAll(async () => {
  (globalThis as Any).GPURenderPassEncoder = FakeRenderPass;
  (globalThis as Any).GPUComputePassEncoder = FakeComputePass;
  soon = await import("./pipelines-soon");
  soon.installPipelinesSoon(device as Any);
});

test("the plain call is the plain call unless a loading map asks", () => {
  const a = device.createRenderPipeline({ label: "a" });
  expect(a.name).toBe("a plain");
  soon.pipelinesWarming(true);
  expect(device.createRenderPipeline({ label: "b" }).name).toBe("b plain");
  soon.pipelinesWarming(false);
  expect(soon.pipelinesSoon(() => device.createRenderPipeline({ label: "c" })).name).toBe("c plain");
  expect(soon.pipelinesPending()).toBe(0);
});

test("a stand-in draws nothing till it has come, then is the real one", async () => {
  soon.pipelinesWarming(true);
  const p = soon.pipelinesSoon(() => device.createRenderPipeline({ label: "sky" }));
  const ready = device.createRenderPipeline({ label: "ground" });
  soon.pipelinesWarming(false);
  expect(soon.pipelinesPending()).toBe(1);
  const pass = new FakeRenderPass();
  pass.setPipeline(p); pass.draw(3);
  pass.setPipeline(ready); pass.draw(4);
  pass.setPipeline(p); pass.drawIndexed();
  expect(pass.log).toEqual(["pipe ground plain", "draw 4"]);
  await come();
  expect(soon.pipelinesPending()).toBe(0);
  const next = new FakeRenderPass();
  next.setPipeline(p); next.draw(3);
  expect(next.log).toEqual(["pipe sky later", "draw 3"]);
});

test("a bind group from a stand-in's layout is made when the pipeline has come", async () => {
  soon.pipelinesWarming(true);
  const p = soon.pipelinesSoon(() => device.createComputePipeline({ label: "solve" })) as Any;
  soon.pipelinesWarming(false);
  const group = device.createBindGroup({ layout: p.getBindGroupLayout(0) });
  const pass = new FakeComputePass();
  pass.setPipeline(p); pass.setBindGroup(0, group); pass.dispatchWorkgroups(8);
  expect(pass.log).toEqual([]);
  await come();
  const next = new FakeComputePass();
  next.setPipeline(p); next.setBindGroup(0, group); next.dispatchWorkgroups(8);
  expect(next.log).toEqual(["pipe solve later", "group 0 group of solve", "dispatch 8"]);
  // (And one asked of it now is a plain one.)
  expect(device.createBindGroup({ layout: p.getBindGroupLayout(0) }).name).toBe("group of solve");
});

test("what is built with stand-ins says when all of them have come; what cannot wait is built there and then", async () => {
  soon.pipelinesWarming(true);
  const built = soon.buildSoon(() => [device.createComputePipeline({ label: "one" }), device.createComputePipeline({ label: "two" })]);
  const none = soon.buildSoon(() => 5);
  soon.pipelinesWarming(false);
  expect(none.ready).toBeNull();
  let done = false;
  void built.ready!.then(() => { done = true; });
  await turns();
  expect(done).toBe(false);
  const before = device.plain;
  soon.pipelineNow(built.value[0]);
  expect(device.plain).toBe(before + 1);
  const pass = new FakeComputePass();
  pass.setPipeline(built.value[0]); pass.dispatchWorkgroups(1);
  expect(pass.log).toEqual(["pipe one plain", "dispatch 1"]);
  await come();
  expect(done).toBe(true);
  // (The one built there and then is kept: not swapped under whoever drew with it.)
  const next = new FakeComputePass();
  next.setPipeline(built.value[0]);
  expect(next.log).toEqual(["pipe one plain"]);
});
