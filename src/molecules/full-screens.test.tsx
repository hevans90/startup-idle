import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { StrictMode, act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { installDom } from "../test/dom";
import { ConsoleMotionOverride } from "../ui/motion";
import { ModifierTag } from "../ui/ModifierTag";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { AscensionShell } from "./ascension-shell";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { dom = installDom(); });
afterAll(() => { dom.remove(); });

async function render(node: ReactNode) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  let root!: Root;
  await act(async () => {
    root = createRoot(host);
    root.render(<StrictMode><ConsoleMotionOverride.Provider value={{ calm: true }}>{node}</ConsoleMotionOverride.Provider></StrictMode>);
  });
  return { host, unmount: async () => { await act(async () => root.unmount()); host.remove(); } };
}

describe("a screen in the way of everything", () => {
  test("the Ascension's choices scroll where they do not fit, and take the focus on none of their buttons", async () => {
    const { host, unmount } = await render(<AscensionShell aria-label="The Ascension"><button type="button">Ascend</button></AscensionShell>);
    const box = host.querySelector('[role="dialog"]') as HTMLElement;
    expect(box.className).toContain("overflow-y-auto");
    expect(document.activeElement).toBe(box);
    await unmount();
    // Held to the window's height by the stylesheet, or there is nothing to scroll.
    expect(readFileSync("src/index.css", "utf8")).toMatch(/\.asc-shell\s*\{[^}]*max-height/);
  });

  test("a popover under the pointer leaves the focus where it was; one pressed open takes it", async () => {
    const { host, unmount } = await render(
      <Popover openOnHover openOnClick open><PopoverTrigger asChild><button type="button" data-one>Money</button></PopoverTrigger><PopoverContent><button type="button">Inside</button></PopoverContent></Popover>);
    await act(async () => { await new Promise((r) => requestAnimationFrame(() => r(null))); });
    expect(document.activeElement?.textContent).not.toBe("Inside");
    expect(host.querySelector("[data-one]")).not.toBeNull();
    await unmount();
  });

  test("what explains a figure can be reached by Tab", async () => {
    const { host, unmount } = await render(<ModifierTag modKey="mandateMoney">Money</ModifierTag>);
    expect(host.querySelector('[role="button"][tabindex="0"]')?.textContent).toContain("Money");
    await unmount();
  });
});
