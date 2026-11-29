import { expect, test } from "bun:test";
import { submitLater, submitNow, submitsWaiting } from "./gpu-queue";

test("what can wait goes with what cannot, in the order it was made, in one handing-over", () => {
  const sent: unknown[][] = [];
  const device = { queue: { submit: (b: unknown[]) => { sent.push(b.slice()); } } } as unknown as GPUDevice;
  const b = (n: number) => n as unknown as GPUCommandBuffer;
  submitNow(device);
  expect(sent.length).toBe(0);
  submitLater(device, b(1)); submitLater(device, b(2));
  expect(submitsWaiting()).toBe(2);
  submitNow(device, b(3));
  expect(sent).toEqual([[1, 2, 3]]);
  submitNow(device, b(4));
  expect(sent).toEqual([[1, 2, 3], [4]]);
  submitLater(device, b(5));
  submitNow(device);
  expect(sent[2]).toEqual([5]);
  // (Another device's are dropped, not handed to this one.)
  const other = { queue: { submit: (x: unknown[]) => { sent.push(x.slice()); } } } as unknown as GPUDevice;
  submitLater(device, b(6));
  submitNow(other, b(7));
  expect(sent[3]).toEqual([7]);
});
