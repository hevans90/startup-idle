/**
 * World v2 — WORK FOR THE DEVICE, HANDED OVER TOGETHER: the mirror's pass, the clouds' strip and the water's step
 * are each a list of commands of their own, made one after another with nothing between them that reads what they
 * draw — and each was handed to the device on its own, three times a frame where once does.
 *
 * Each handing-over is work in the browser's other process whatever it holds (@see gpu-part, and the Windows note
 * in the README), so those that can wait are kept (`submitLater`) and go with the next that cannot (`submitNow`),
 * in the order they were made. A thing that reads its answer back must not wait: the device will not lend a buffer
 * to the page while commands that write it are still to come.
 */
const waiting: GPUCommandBuffer[] = [];
let of: GPUDevice | null = null;

/** These commands, with whatever is handed over next — or by the frame's end. @see submitNow */
export function submitLater(device: GPUDevice, commands: GPUCommandBuffer): void {
  // (Another device's are not this one's to hand over: a device lost and made again.)
  if (of !== device) { waiting.length = 0; of = device; }
  waiting.push(commands);
}

/** Everything kept, in the order it was made, and then these. Nothing kept and nothing given: nothing is done. */
export function submitNow(device: GPUDevice, commands?: GPUCommandBuffer): void {
  if (of !== device) { waiting.length = 0; of = device; }
  if (!waiting.length) { if (commands) device.queue.submit([commands]); return; }
  if (commands) waiting.push(commands);
  const all = waiting.splice(0);
  device.queue.submit(all);
}

/** How many are kept. */
export const submitsWaiting = () => waiting.length;
