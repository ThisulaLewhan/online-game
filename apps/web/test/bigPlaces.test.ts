import { expect, it } from "vitest";
import { getWorld, royaleMaps } from "@dropzone/shared";
import { BIG_PLACES } from "../lib/bigPlaces";

it("knows where the big places of every royale map are", () => {
  for (const [id, size] of royaleMaps()) {
    const real = getWorld(id, size).map.pois.filter((p) => p.big).map((p) => [p.name, Math.round(p.x), Math.round(p.z), Math.round(p.r)]);
    expect(BIG_PLACES[`${id}-${size}`], `${id}-${size}`).toEqual(real);
  }
}, 120000);
