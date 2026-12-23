import { describe, expect, test } from "bun:test";

import { arrowIsElsewhere } from "./world-viewport";

/** An element, as much as the arrow keys ask of one. */
const el = (tagName: string, parent: ReturnType<typeof el> | null = null, role: string | null = null): {
  tagName: string; parentElement: ReturnType<typeof el> | null; isContentEditable?: boolean; getAttribute(name: string): string | null;
} => ({ tagName, parentElement: parent, getAttribute: (name: string) => (name === "role" ? role : null) });
const never = () => false;

describe("the arrow keys", () => {
  const body = el("BODY");

  test("pan the map from the page with nothing in focus, from its canvas, and from a button that has no use for them", () => {
    expect(arrowIsElsewhere(null, "ArrowUp", never)).toBe(false);
    expect(arrowIsElsewhere(body, "ArrowUp", never)).toBe(false);
    // (The window or the document: no element at all.)
    expect(arrowIsElsewhere({} as never, "ArrowUp", never)).toBe(false);
    expect(arrowIsElsewhere(el("BUTTON", el("DIV", body)), "ArrowLeft", never)).toBe(false);
    // The canvas, whatever it sits in.
    const panel = el("DIV", body);
    expect(arrowIsElsewhere(el("CANVAS", panel), "ArrowDown", (e) => e === panel)).toBe(false);
  });

  test("are a field's, a list's, a menu's or a tab strip's, pressed in one", () => {
    for (const tag of ["INPUT", "TEXTAREA", "SELECT"]) expect(arrowIsElsewhere(el(tag, body), "ArrowUp", never)).toBe(true);
    expect(arrowIsElsewhere({ ...el("DIV", body), isContentEditable: true }, "ArrowUp", never)).toBe(true);
    for (const role of ["listbox", "menu", "tablist", "radiogroup", "slider"]) {
      expect(arrowIsElsewhere(el("BUTTON", el("DIV", body, role)), "ArrowRight", never)).toBe(true);
    }
  });

  test("are a panel's that scrolls the way they go, and the map's the other way", () => {
    const panel = el("DIV", body), inIt = el("BUTTON", el("LI", panel));
    const tall = (e: unknown, across: boolean) => e === panel && !across;
    expect(arrowIsElsewhere(inIt, "ArrowDown", tall)).toBe(true);
    expect(arrowIsElsewhere(inIt, "ArrowUp", tall)).toBe(true);
    expect(arrowIsElsewhere(inIt, "ArrowLeft", tall)).toBe(false);
  });
});
