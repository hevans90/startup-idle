import { describe, expect, test } from "bun:test";
import { readFileSync, readdirSync } from "node:fs";

describe("the KTX2 transcoder served from this site", () => {
  test("is the one Pixi's loader was built against", () => {
    // (The script by its text, line endings aside: a Windows checkout gives the served copy CRLF. The wasm byte for byte.)
    const text = (p: string) => readFileSync(p, "utf8").replace(/\r\n/g, "\n");
    expect(text("public/transcoders/ktx/libktx.js") === text("node_modules/pixi.js/transcoders/ktx/libktx.js")).toBe(true);
    expect(readFileSync("public/transcoders/ktx/libktx.wasm").equals(readFileSync("node_modules/pixi.js/transcoders/ktx/libktx.wasm"))).toBe(true);
  });
  test("every page a sheet names is on disk", () => {
    const dir = "public/isometric_assets/derived", have = new Set(readdirSync(dir));
    for (const f of have) {
      if (!f.endsWith(".json")) continue;
      for (const page of readFileSync(`${dir}/${f}`, "utf8").match(/[a-z]+_\d+\.(?:png|webp|ktx2)/g) ?? []) expect(have.has(page)).toBe(true);
    }
  });
});
