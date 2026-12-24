/** A TUTORIAL'S CARD PAUSES NOTHING FOR NOBODY: not in a hidden tab, nor with the game left; and it waits for them. */
import { afterAll, beforeAll, expect, jest, test } from "bun:test";
import { act } from "react";
import { createRoot } from "react-dom/client";

import type { Card } from "../../game/tutorial/tips";
import { usePauseStore } from "../../state/pause.store";
import { IDLE_AFTER_MS, installPresence, seenNow } from "../../state/presence";
import { installDom } from "../../test/dom";
import { TipCard } from "./tutorial-tip";

let dom: ReturnType<typeof installDom>;
let stop = () => {};
let visibility = "visible";
beforeAll(() => {
  dom =installDom();
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  // (No frames: they only follow the card's place, and there is no layout here.)
  Object.assign(globalThis, { innerWidth: 1280, innerHeight: 800, requestAnimationFrame: () => 0 });
  stop = installPresence();
});
afterAll(() => {
  stop();
  dom.remove();
  for (const k of ["innerWidth", "innerHeight"]) Reflect.deleteProperty(globalThis, k);
});

const held = () => usePauseStore.getState().holds.includes("tutorial");
const turn = (to: string) => act(async () => { visibility = to; document.dispatchEvent(new Event("visibilitychange")); });
const wait = (ms: number) => act(async () => { jest.advanceTimersByTime(ms); });

test("a stage done closes its card and brings up no other itself; a stage read is held for only while they are there", async () => {
  let built = false;
  const all: Card[] = [{ title: "Build it", lines: ["Build it."], until: () => built }, { title: "Valuation", lines: ["It is worth something."] }];
  const ended: string[] = [];
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host), up: { current: Card | null } = { current: null };
  await act(async () => { root.render(<TipCard cards={all} run up={up} onClose={(how) => ended.push(how)} />); });
  expect(up.current?.title).toBe("Build it");
  expect(held()).toBe(false);
  expect(document.querySelector("[data-tutorial]")!.textContent).toContain("1/2");

  built = true;
  await wait(400);
  expect(ended[0]).toBe("done");
  expect(up.current?.title).toBe("Build it");
  expect(held()).toBe(false);

  // Its next, come up when it may: numbered as in the whole.
  await act(async () => { root.render(<TipCard key="next" cards={all.slice(1)} all={all} run up={up} onClose={() => {}} />); });
  expect(up.current?.title).toBe("Valuation");
  expect(document.querySelector("[data-tutorial]")!.textContent).toContain("2/2");
  expect(held()).toBe(true);
  await turn("hidden");
  expect(held()).toBe(false);
  await turn("visible");
  expect(held()).toBe(true);

  // The tab in view, and nobody at it.
  seenNow(Date.now() - IDLE_AFTER_MS);
  await wait(1100);
  expect(held()).toBe(false);
  seenNow();
  await wait(1100);
  expect(held()).toBe(true);

  await act(async () => { root.unmount(); });
  expect(held()).toBe(false);
});
