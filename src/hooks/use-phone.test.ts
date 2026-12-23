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

  test("is chosen once: a window narrowed afterwards does not swap it at the next render", () => {
    g.window = { innerWidth: PHONE_MAX + 400 };
    expect(isPhone()).toBe(false);
    g.window = { innerWidth: PHONE_MAX - 400 };
    expect(isPhone()).toBe(false);
  });
});
