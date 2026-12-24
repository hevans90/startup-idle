/**
 * WHAT WAITS FOR AN ANSWER, on a phone's Company tab: an event's card is there
 * with its choices, can be answered there, and is gone once it is. And a
 * popover is held to the room there is, its header out of what scrolls.
 * @see CommsAsks, POPOVER_BARE
 */
import { afterAll, afterEach, beforeAll, describe, expect, jest, test } from "bun:test";
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";

import { useWorldStore } from "../../state/world.store";
import { installDom } from "../../test/dom";
import type { GameEvent } from "../../world/events/events";
import { PopCard, POPOVER_BARE } from "../console";
import { Popover, PopoverContent, PopoverTrigger } from "../Popover";
import CommsAsks from "./comms-asks";

let dom: ReturnType<typeof installDom>;
beforeAll(() => { jest.useRealTimers(); dom = installDom(); });
afterAll(() => dom.remove());

let host: HTMLElement, root: Root;
async function show(node: ReactNode) {
  host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => { root = createRoot(host); root.render(node); });
}
afterEach(async () => {
  await act(async () => root.unmount());
  host.remove();
  useWorldStore.setState({ events: [] });
});

const flood: GameEvent = {
  id: 7, kind: "river-flood", title: "Flood coming", text: "The river is rising.", where: { x: 1, y: 1 }, phase: "warning", strikesAt: Date.now() + 45_000,
  choices: [{ id: "brace", label: "Brace", cost: "Free" }, { id: "wait", label: "Wait", cost: "Free" }],
};

describe("what waits for an answer, on the company's tab", () => {
  test("nothing asked, nothing there", async () => {
    await show(<CommsAsks />);
    expect(host.querySelector("[data-comms-asks]")!.childElementCount).toBe(0);
  });

  test("an event is shown with its choices, answered there, and then gone", async () => {
    useWorldStore.setState({ events: [flood, { ...flood, id: 8, title: "Answered already", chosen: "wait" }, { ...flood, id: 9, title: "Over", phase: "over" }] });
    await show(<CommsAsks />);
    expect(host.textContent).toContain("Flood coming");
    expect(host.textContent).not.toContain("Answered already");
    expect(host.querySelectorAll('[data-hint="event"]')).toHaveLength(1);
    const brace = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("Brace"))!;
    await act(async () => { brace.click(); });
    expect(useWorldStore.getState().events.find((e) => e.id === 7)?.chosen).toBe("brace");
    expect(host.querySelector("[data-comms-asks]")!.childElementCount).toBe(0);
  });
});

describe("a popover, however long what is in it", () => {
  test("is held to the room there is, and only what is under its header scrolls", async () => {
    await show(
      <Popover initialOpen>
        <PopoverTrigger>open</PopoverTrigger>
        <PopoverContent className={POPOVER_BARE}><PopCard title="Long" foot="Foot">{Array.from({ length: 200 }, (_, k) => <p key={k}>{k}</p>)}</PopCard></PopoverContent>
      </Popover>,
    );
    // (Its place is worked out over a few promises, not a timer.)
    await act(async () => { for (let i = 0; i < 50; i++) await Promise.resolve(); });
    const box = document.querySelector<HTMLElement>('[role="dialog"]')!;
    expect(box.className).toContain("max-h-[var(--popover-room");
    expect(parseInt(box.style.getPropertyValue("--popover-room"), 10)).toBeGreaterThanOrEqual(120);
    const scrolls = [...box.querySelectorAll(".overflow-y-auto")];
    expect(scrolls).toHaveLength(1);
    expect(scrolls[0].textContent).not.toContain("Long");
    expect(box.querySelector("header")!.className).toContain("shrink-0");
  });
});
