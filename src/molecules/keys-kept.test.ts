import { describe, expect, test } from "bun:test";

import { mapsKey } from "./keys-kept";

describe("the keys a screen over the map keeps", () => {
  test("a figure pressed is kept from the build bar; nothing else is", () => {
    for (const key of ["1", "2", "5", "9", "0"]) expect(mapsKey({ key })).toBe(true);
    for (const key of ["Escape", "Tab", "Enter", " ", "ArrowLeft", "a", "F5", "10"]) expect(mapsKey({ key })).toBe(false);
  });

  test("a chord is the browser's", () => {
    expect(mapsKey({ key: "1", ctrlKey: true })).toBe(false);
    expect(mapsKey({ key: "2", metaKey: true })).toBe(false);
    expect(mapsKey({ key: "3", altKey: true })).toBe(false);
  });
});
