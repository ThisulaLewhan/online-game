import { describe, expect, it } from "vitest";
import { addWorld, buildMap, getWorld, hasWorld, packMap } from "../src";

describe("a map built in a worker", () => {
  it("survives the trip between threads and is the same world", () => {
    const built = buildMap("depot", "A");
    expect(hasWorld("depot", "A")).toBe(false);
    // what postMessage does to it; the height function could not be sent
    const world = addWorld("depot", "A", structuredClone(packMap(built)));
    expect(hasWorld("depot", "A")).toBe(true);
    expect(getWorld("depot", "A")).toBe(world);
    expect(world.map.boxes).toEqual(built.boxes);
    for (let i = 0; i < 400; i++) { const x = ((i * 37) % 100) - 50, z = ((i * 53) % 100) - 50; expect(world.map.height(x, z)).toBe(built.height(x, z)); }
  });
  it("does not replace a world that is already in use", () => {
    const first = getWorld("range", "A");
    expect(addWorld("range", "A", packMap(buildMap("range", "A")))).toBe(first);
  });
});
