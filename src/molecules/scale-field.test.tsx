import { afterAll, beforeAll, beforeEach, describe, expect, jest, test } from "bun:test";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";

import { isPhone } from "../hooks/use-phone";
import { useGlobalSettingsStore } from "../state/global-settings.store";
import { installDom } from "../test/dom";
import { ConsoleMotionOverride } from "../ui/motion";
import { Popover, PopoverContent, PopoverTrigger } from "../ui/Popover";
import { installScale, uiScale } from "../ui/scale";
import { ScaleField } from "./scale-field";

let dom: ReturnType<typeof installDom>, stop: () => void;
const size = (w: number, h: number) => act(async () => {
  Object.defineProperty(window, "innerWidth", { value: w, configurable: true, writable: true });
  Object.defineProperty(window, "innerHeight", { value: h, configurable: true, writable: true });
  window.dispatchEvent(new Event("resize"));
});
beforeAll(() => { jest.useRealTimers(); dom = installDom(); stop = installScale(); });
afterAll(() => { stop(); useGlobalSettingsStore.setState({ uiScale: 1 }); dom.remove(); });
beforeEach(async () => { await size(1920, 1080); await act(async () => useGlobalSettingsStore.getState().setUiScale(1)); });

async function render() {
  const host = document.createElement("div");
  document.body.appendChild(host);
  let root!: Root;
  await act(async () => { root = createRoot(host); root.render(<ConsoleMotionOverride.Provider value={{ calm: true }}><ScaleField /></ConsoleMotionOverride.Provider>); });
  const slider = host.querySelector("input")!;
  return {
    host, slider,
    // (Its handlers called as React holds them: an input's events do not reach React in this DOM.)
    slide: (v: number) => act(async () => props(slider).onChange({ target: { value: String(v) } })),
    unmount: async () => { await act(async () => root.unmount()); host.remove(); },
  };
}
type Handlers = { onChange: (e: { target: { value: string } }) => void };
const props = (el: Element) => (el as unknown as Record<string, Handlers>)[Object.keys(el).find((k) => k.startsWith("__reactProps$"))!];
const root = () => document.documentElement;

describe("the interface's scale, set", () => {
  test("the slider is taken up as it moves", async () => {
    const f = await render();
    await f.slide(1.25);
    expect(uiScale()).toBe(1.25);
    await f.slide(1.5);
    expect(f.host.textContent).toContain("150%");
    expect(uiScale()).toBe(1.5);
    expect(root().style.fontSize).toBe("150%");
    expect(useGlobalSettingsStore.getState().uiScale).toBe(1.5);
    await f.unmount();
  });

  test("Reset is there when it is not at 100%, and puts it there", async () => {
    const f = await render();
    const reset = () => [...f.host.querySelectorAll("button")].find((b) => b.textContent === "Reset");
    expect(reset()).toBeUndefined();
    await f.slide(0.75);
    await act(async () => reset()!.click());
    expect(uiScale()).toBe(1);
    expect(reset()).toBeUndefined();
    await f.unmount();
  });

  test("a window made smaller holds it to what fits, keeps what was chosen, and has it back", async () => {
    const f = await render();
    await f.slide(2);
    await size(1366, 768);
    expect(uiScale()).toBeCloseTo(1.4, 6);
    expect(Number(f.slider.max)).toBeCloseTo(1.4, 6);
    expect(useGlobalSettingsStore.getState().uiScale).toBe(2);
    await size(1920, 1080);
    expect(uiScale()).toBe(2);
    await f.unmount();
  });

  test("whatever measures in pixels hears of it; the phone's layout goes by the room there is", async () => {
    let heard = 0;
    const hear = () => { heard++; };
    window.addEventListener("resize", hear);
    await act(async () => useGlobalSettingsStore.getState().setUiScale(1.5));
    window.removeEventListener("resize", hear);
    expect(heard).toBe(1);
    await size(1100, 900);
    expect(isPhone()).toBe(false);
    // (Held to 110% there: 1000 wide, still the desktop's.)
    expect(uiScale()).toBeCloseTo(1.1, 6);
  });

  test("a phone's window is a phone's at any scale: drawn smaller, it gets no more of the desktop's layout", async () => {
    await size(700, 900);
    const at100 = root().dataset.bp!.split(" ").filter((b) => b !== "short");
    await act(async () => useGlobalSettingsStore.getState().setUiScale(0.75));
    expect(uiScale()).toBe(0.75);
    expect(isPhone()).toBe(true);
    expect(root().dataset.bp!.split(" ").filter((b) => b !== "short")).toEqual(at100);
  });

  test("a popover that is still keeps its size as the scale changes, and has the new one when next opened", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    let r!: Root;
    await act(async () => { r = createRoot(host); r.render(<Popover still><PopoverTrigger asChild><button type="button">Settings</button></PopoverTrigger><PopoverContent className="w-80">within</PopoverContent></Popover>); });
    const press = () => act(async () => host.querySelector("button")!.click());
    const zoom = () => Number(document.querySelector<HTMLElement>("[data-held]")!.style.getPropertyValue("--held"));
    await press();
    expect(zoom()).toBe(1);
    await act(async () => useGlobalSettingsStore.getState().setUiScale(1.6));
    expect(zoom()).toBeCloseTo(1 / 1.6, 6);
    await press();
    expect(document.querySelector("[data-held]")).toBeNull();
    await press();
    expect(zoom()).toBe(1);
    await act(async () => r.unmount());
    host.remove();
  });
});
