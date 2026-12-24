import { afterAll, describe, expect, test } from "bun:test";

import { PHONE_MAX, isPhone, phoneWide } from "./use-phone";

describe("the phone's layout", () => {
  const g = globalThis as { window?: unknown };
  const had = "window" in g, was = g.window;
  afterAll(() => { if (had) g.window = was; else delete g.window; });

  test("is for a window no wider than the limit", () => {
    expect(phoneWide(PHONE_MAX)).toBe(true);
    expect(phoneWide(PHONE_MAX + 1)).toBe(false);
  });

  test("goes with the window: one made full size, or a phone turned, gets the other", () => {
    g.window = { innerWidth: PHONE_MAX + 400 };
    expect(isPhone()).toBe(false);
    g.window = { innerWidth: PHONE_MAX - 400 };
    expect(isPhone()).toBe(true);
  });
});
