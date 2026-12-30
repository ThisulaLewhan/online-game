import { expect, it } from "vitest";
import { BTN, MODE, getWorld, newMoveState, type Box } from "../src";

it("moves people exactly the same whether all vehicles are looked at or only those close by", () => {
  const map = getWorld("island", "S"), quick = map.fork(), full = map.fork(); full.focus = () => {};
  const at = map.map.lootSpots.filter((_, i) => i % 9 === 0).slice(0, 40), hulls = at.map((p, i): Box => {
    const yaw = i * 0.7; return { x: p.x + 3, y: p.y + 0.8, z: p.z, hx: 1, hy: 0.8, hz: 2.3, yaw, c: Math.cos(yaw), s: Math.sin(yaw), mat: "metal", tint: 0, vis: false, solid: true };
  });
  quick.movers = hulls; full.movers = hulls; let met = 0, seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const p of at) {
    const a = newMoveState(p.x, p.y, p.z), b = newMoveState(p.x, p.y, p.z); a.mode = b.mode = MODE.GROUND; let yaw = -Math.PI / 2;
    for (let n = 0; n < 300; n++) {
      if (n % 40 === 39) yaw = rnd() * 6.28; const keys = BTN.FWD | (rnd() < 0.2 ? BTN.JUMP : 0) | (rnd() < 0.5 ? BTN.SPRINT : 0);
      quick.step(a, keys, yaw); full.step(b, keys, yaw); if (hulls.some((h) => Math.hypot(h.x - a.x, h.z - a.z) < 1.6)) met++;
    }
    expect(a).toEqual(b);
  }
  expect(met).toBeGreaterThan(100);
});
