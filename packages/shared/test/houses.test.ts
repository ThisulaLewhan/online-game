import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BTN, Builder, World, buildMap, gableWalls, makeRng, newMoveState, rayBox, type GameMap } from "../src";
import * as B from "../src/buildings";
import { buildSite } from "../src/sites";

type Hole = { x: number; y: number; z: number; c: number; s: number; w: number; h: number; t: number };
let holes: Hole[] = [];
const wall = Builder.prototype.wall;
beforeAll(() => {
  Builder.prototype.wall = function (axis, at, from, to, y, h, t, mat, tint, list = []) {
    for (const [c, w, b, top] of list) {
      const [x, z] = axis === "x" ? this.w(c, at) : this.w(at, c), [qx, qz] = axis === "x" ? this.w(c + 1, at) : this.w(at, c + 1);
      holes.push({ x, y: this.oy + y + b, z, c: qx - x, s: qz - z, w, h: top - b, t });
    }
    return wall.call(this, axis, at, from, to, y, h, t, mat, tint, list);
  };
});
afterAll(() => { Builder.prototype.wall = wall; });

const base = buildMap("urban", "S");
/** One building on an endless flat field. */
function alone(f: (b: Builder) => void) {
  holes = [];
  const map: GameMap = { ...base, boxes: [], cyls: [], gables: [], props: [], trees: [], rocks: [], bushes: [], tall: [], lootSpots: [], doors: [], ladders: [], parks: [], height: () => 0, top: 0, radius: 200 };
  f(new Builder(map, makeRng(5), 0, 0, 0, 0));
  return { map, world: new World(map), holes: [...holes] };
}
const KINDS: Record<string, (b: Builder) => void> = {
  house: (b) => B.house(b, 9, 7), wide: (b) => B.house(b, 10, 7.4), block: (b) => B.block(b, "plaster", 0xffffff), barracks: B.barracks, hangar: (b) => B.hangar(b, 0xffffff), depot: (b) => B.hangar(b, 0xffffff, true),
  tenement: (b) => B.tenement(b, 3, "brick", 0xffffff), shop: (b) => B.shop(b, 0xffffff), mudhouse: (b) => B.mudhouse(b, 9, 7), chapel: B.chapel, vault: B.vault,
  cabin: (b) => buildSite(b, "island", "graveyard"), pair: (b) => buildSite(b, "island", "pair"), quarry: (b) => buildSite(b, "desert", "quarry"),
};
/** Whether a ray meets a roof or the wall under one. */
function roofs(map: GameMap, o: number[], d: number[]) {
  return map.gables.some((g) => {
    const c = Math.cos(g.yaw), s = Math.sin(g.yaw), dx = o[0] - g.x, dz = o[2] - g.z, x = dx * c - dz * s, z = dx * s + dz * c, y = o[1] - g.y, ux = d[0] * c - d[2] * s, uz = d[0] * s + d[2] * c, uy = d[1], hx = g.w / 2, hz = g.d / 2, { ix, iz } = gableWalls(g);
    for (const e of [1, -1]) {
      // roof plane: y = h (1 - e z / hz)
      const t = (g.h * (1 - (e * z) / hz) - y) / (uy + (g.h * e * uz) / hz);
      if (t > 0 && Math.abs(x + ux * t) < hx + 0.01 && e * (z + uz * t) > -0.01 && e * (z + uz * t) < hz + 0.01) return true;
      const a = (e * ix - x) / ux, az = z + uz * a, ay = y + uy * a;
      if (a > 0 && Math.abs(az) < iz + 0.01 && ay > -0.01 && ay < g.h * (1 - Math.abs(az) / hz) + 0.05) return true;
      const q = (e * iz - z) / uz, qy = y + uy * q;
      if (q > 0 && Math.abs(x + ux * q) < ix + 0.01 && qy > -0.01 && qy < g.h * (1 - iz / hz) + 0.05) return true;
    }
    return false;
  });
}

describe.each(Object.keys(KINDS))("%s", (kind) => {
  it("shows the outside through its doors and windows only", () => {
    const { map, world, holes } = alone(KINDS[kind]), seen = map.boxes.filter((b) => b.vis), rng = makeRng(9), out: string[] = [];
    let rays = 0;
    // From everywhere somebody can stand with a roof over their head.
    for (let gx = -16; gx <= 16; gx += 1.1) for (let gz = -11; gz <= 11; gz += 1.1) for (const from of [0.5, 3.8, 7]) {
      const y = world.groundAt(gx, gz, from) + 1.6;
      if (y < 1.7 || !world.clear(gx, gz, 0.35, y - 1.2, y + 0.2) || world.raycast(gx, y, gz, 0, 1, 0, 12, false) >= 12) continue;
      // Inside means walls to nearly every side, so porches do not count.
      let shut = 0; for (let i = 0; i < 12; i++) { const a = i * 0.5236; if (world.raycast(gx, y + 0.9 < 3 ? y - 1.4 : y, gz, Math.cos(a), 0, Math.sin(a), 32, false) < 32) shut++; }
      if (shut < 8) continue;
      for (let i = 0; i < 160; i++) {
        const a = rng.next() * 6.2832, up = -0.25 + rng.next() * 1.2, l = Math.hypot(1, up), o = [gx, y, gz], d = [Math.cos(a) / l, up / l, Math.sin(a) / l]; rays++;
        if (seen.some((b) => rayBox(b, o[0], o[1], o[2], d[0], d[1], d[2]) < 60) || roofs(map, o, d)) continue;
        if (d[1] < 0 && y / -d[1] < 4) continue;
        // The stairs of the flats end in an opening in the roof.
        if (kind === "tenement" && d[1] > 0) { const t = (9.8 - y) / d[1]; if (Math.abs(gx + d[0] * t) < 7 && Math.abs(gz + d[2] * t) < 5) continue; }
        const through = holes.some((h) => {
          const nx = -h.s, nz = h.c, k = (h.x - o[0]) * nx + (h.z - o[2]) * nz, v = d[0] * nx + d[2] * nz;
          return [-h.t / 2, 0, h.t / 2].some((off) => { const t = (k + off) / v; if (!(t > 0)) return false; const px = o[0] + d[0] * t - h.x, pz = o[2] + d[2] * t - h.z, along = px * h.c + pz * h.s, py = o[1] + d[1] * t - h.y; return Math.abs(along) < h.w / 2 + 0.03 && py > -0.03 && py < h.h + 0.03; });
        });
        if (!through) out.push(`from ${o.map((v) => v.toFixed(1))} towards ${d.map((v) => v.toFixed(2))}`);
      }
    }
    expect(rays).toBeGreaterThan(1000);
    expect(out.length, out.slice(0, 6).join("\n")).toBe(0);
  });
  it("lets people jump through every window from both sides", () => {
    const { world, holes } = alone(KINDS[kind]), bad = stuck(world, holes);
    expect(bad.length, bad.join("\n")).toBe(0);
  });
});
it.each(["island", "valley", "desert", "urban", "mountain"] as const)("lets people through the windows of %s", (id) => {
  holes = [];
  const bad = stuck(new World(buildMap(id, "S")), holes);
  expect(holes.length).toBeGreaterThan(100);
  expect(bad.length, `${bad.length} of ${holes.length}\n${bad.slice(0, 12).join("\n")}`).toBe(0);
});
/** Windows that somebody running at them and jumping does not get through. */
function stuck(world: World, holes: Hole[]) {
    const bad: string[] = [];
    for (const [i, h] of holes.entries()) {
      const sill = h.y, wide = h.w >= 1.1 && h.h >= 1.2;
      for (const side of [1, -1]) {
        const nx = -h.s * side, nz = h.c * side, x = h.x + nx * 1.3, z = h.z + nz * 1.3, floor = world.groundAt(x, z, sill + 0.2);
        // Doorways, slits and windows high above the ground outside are something else.
        // Neither are plans that were dropped again because a bridge came in the way.
        if (Math.abs(world.groundAt(h.x, h.z, sill + 0.05, 0.05) - sill) > 0.03) continue;
        if (!wide || sill - floor < 0.5 || sill - floor > 1.6) continue;
        const s = newMoveState(x, floor, z); s.grounded = true;
        for (let k = 0; k < 100; k++) world.step(s, BTN.FWD | (k > 8 ? BTN.JUMP : 0), Math.atan2(nx, nz));
        if ((s.x - h.x) * nx + (s.z - h.z) * nz > -0.5) bad.push(`window ${i} at ${h.x.toFixed(1)}, ${h.z.toFixed(1)}, sill ${sill.toFixed(2)}, ${side > 0 ? "from +" : "from -"} ended ${s.x.toFixed(2)} ${s.y.toFixed(2)} ${s.z.toFixed(2)}`);
      }
    }
    return bad;
}
