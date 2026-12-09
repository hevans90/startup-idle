import { describe, expect, test } from "bun:test";
import { meshRanges, type Ranged } from "./mesh-range";

describe("a mesh that draws a stretch of its quads", () => {
  const fake = () => {
    const drawn: { start?: number; size?: number }[] = [];
    const r = {
      encoder: { draw(o: { start?: number; size?: number }) { drawn.push({ start: o.start, size: o.size }); } },
      renderPipes: { mesh: { execute(_m: Ranged) { r.encoder.draw({}); } } },
    };
    return { r, drawn };
  };

  test("draws its stretch; a mesh with none draws all; put back, every mesh draws all", () => {
    const { r, drawn } = fake();
    const off = meshRanges(r);
    r.renderPipes.mesh.execute({ range: { start: 12, size: 30 } });
    r.renderPipes.mesh.execute({});
    off();
    r.renderPipes.mesh.execute({ range: { start: 12, size: 30 } });
    expect(drawn).toEqual([{ start: 12, size: 30 }, { start: undefined, size: undefined }, { start: undefined, size: undefined }]);
  });

  test("a draw that is not a mesh's is left alone", () => {
    const { r, drawn } = fake();
    meshRanges(r);
    r.renderPipes.mesh.execute({ range: { start: 6, size: 6 } });
    r.encoder.draw({});
    expect(drawn[1]).toEqual({ start: undefined, size: undefined });
  });
});
