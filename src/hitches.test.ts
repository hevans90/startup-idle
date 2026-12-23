import { describe, expect, test } from "bun:test";
import { callerLine } from "./hitches";

describe("where a timer was registered", () => {
  test("in a build, where no frame names this file: the caller, not the wrapper", () => {
    const stack = [
      "Error",
      "    at Xa (https://example.test/assets/index-abc123.js:1:100)",
      "    at w.setInterval (https://example.test/assets/index-abc123.js:1:200)",
      "    at startLoop (https://example.test/assets/index-abc123.js:9:300)",
      "    at main (https://example.test/assets/index-abc123.js:9:400)",
    ].join("\n");
    expect(callerLine(stack)).toBe("startLoop (https://example.test/assets/index-abc123.js:9:300)");
  });

  test("in development, where the first two are this file's: the same", () => {
    const stack = [
      "Error",
      "    at whence (http://localhost:5173/src/hitches.ts:21:18)",
      "    at w.setInterval (http://localhost:5173/src/hitches.ts:43:52)",
      "    at http://localhost:5173/src/App.tsx:180:16",
    ].join("\n");
    expect(callerLine(stack)).toBe("http://localhost:5173/src/App.tsx:180:16");
  });

  test("on an engine that writes no line for the error itself", () => {
    const stack = [
      "whence@https://example.test/assets/index-abc123.js:1:100",
      "installHitches/w.setTimeout@https://example.test/assets/index-abc123.js:1:200",
      "startLoop@https://example.test/assets/index-abc123.js:9:300",
    ].join("\n");
    expect(callerLine(stack)).toBe("startLoop@https://example.test/assets/index-abc123.js:9:300");
  });

  test("a stack too short to say", () => {
    expect(callerLine("")).toBe("?");
  });
});
