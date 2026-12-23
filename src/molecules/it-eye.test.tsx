import { afterAll, beforeAll, describe, expect, jest, test } from "bun:test";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { installDom } from "../test/dom";
import { ConsoleMotionOverride } from "../ui/motion";
import { ItEye } from "./it-eye";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => { dom.remove(); });

async function render(node: ReactNode, calm: boolean) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  let root!: Root;
  await act(async () => { root = createRoot(host); root.render(<ConsoleMotionOverride.Provider value={{ calm }}>{node}</ConsoleMotionOverride.Provider>); });
  return { host, unmount: async () => { await act(async () => root.unmount()); host.remove(); } };
}

/** The pointer, moved far to the right of everything. */
const pointerRight = () => act(async () => { window.dispatchEvent(new PointerEvent("pointermove", { clientX: 900, clientY: 10 })); });

describe("its eye", () => {
  test("it looks to the side the pointer is on", async () => {
    const { host, unmount } = await render(<ItEye />, false);
    expect(host.textContent).toBe("<( o )>");
    await pointerRight();
    expect(host.textContent).toBe("<(  o)>");
    await unmount();
  });

  test("calm, it is still: it does not follow the pointer, and does not blink", async () => {
    // (A blink is a timer of the window's: none is to be set for it.)
    const real = window.setTimeout;
    const waits: number[] = [];
    window.setTimeout = ((fn: () => void, ms?: number) => { waits.push(ms ?? 0); return real(fn, ms); }) as typeof window.setTimeout;
    try {
      const { host, unmount } = await render(<ItEye />, true);
      await pointerRight();
      expect(host.textContent).toBe("<( o )>");
      expect(waits).not.toContain(2500);
      await unmount();
    } finally { window.setTimeout = real; }
  });
});
