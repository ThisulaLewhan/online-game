import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { BTN, MODES, WEAPONS } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";

const FAST = "http://localhost:2602", REAL = "http://localhost:2603";
let fast: ChildProcess, real: ChildProcess;
beforeAll(async () => { [fast, real] = await Promise.all([startServer(2602, { DROPZONE_TIME_SCALE: "0.03" }), startServer(2603)]); }, 20000);
afterAll(() => { fast.kill(); real.kill(); });

async function lobby(url: string, n: number, mode: string) {
  const host = await new Bot(url, "P0").create({ mode, minPlayers: Math.min(n, 2) });
  const rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => new Bot(url, `P${i + 1}`).join(host.state.code)));
  rest.forEach((b) => b.room.send("ready", true));
  await until(() => host.others.length === n - 1 && host.others.every((p) => p.ready));
  host.room.send("start");
  const all = [host, ...rest];
  await until(() => all.every((b) => b.state.phase === "playing"), 8000, "playing");
  return all;
}

it.concurrent("six clients fight to one winner and all get the same result", async () => {
  const all = await lobby(REAL, 6, "blitz");
  await until(() => all.every((b) => b.inv));
  expect(all[0].inv!.slots[0]).toEqual({ w: "pistol", mag: 17 });
  const loop = setInterval(() => all.forEach((b) => b.think([60, 45])), 33);
  try { await until(() => all.every((b) => b.results.length), 110000, "a winner"); } finally { clearInterval(loop); }
  const r = all[0].results[0];
  for (const b of all) expect(b.results[0]).toEqual(r);
  expect(r.rows).toHaveLength(6);
  expect(r.rows.map((x) => x.place)).toEqual([1, 2, 3, 4, 5, 6]);
  expect(r.rows[0].id).toBe(r.winnerId);
  expect(r.rows.reduce((a, x) => a + x.kills, 0)).toBe(all[0].kills.filter((k) => k.killerId).length);
  expect(all[0].kills).toHaveLength(5);
  expect(all.some((b) => b.hits.some((h) => h.killed))).toBe(true);
  expect(all.some((b) => b.shots.length > 0)).toBe(true);
  // room resets and can be replayed
  await until(() => all[0].state.phase === "lobby", 12000, "reset");
  expect(all[0].state.loot.size).toBe(0);
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => all[0].others.every((p) => p.ready));
  all[0].room.send("start");
  await until(() => all[5].state.phase === "countdown");
  await Promise.all(all.map((b) => b.room.leave()));
}, 150000);

it.concurrent("the zone shrinks, hurts, and ends a solo match", async () => {
  const [a] = await lobby(FAST, 1, "classic");
  const radii: number[] = [];
  const loop = setInterval(() => { radii.push(a.state.zone.r); a.input(0, 0); }, 33);
  try { await until(() => a.results.length, 60000, "zone kill"); } finally { clearInterval(loop); }
  for (let i = 1; i < radii.length; i++) expect(radii[i]).toBeLessThanOrEqual(radii[i - 1] + 1e-3);
  expect(a.damage.some((d) => d.src === "zone")).toBe(true);
  expect(a.results[0].winnerId).toBe("");
  expect(a.kills[0].weapon).toBe("zone");
  await a.room.leave();
}, 70000);

it.concurrent("loot goes to exactly one player and ammunition is counted by the server", async () => {
  const [a, b] = await lobby(REAL, 2, "blitz");
  const items = [...a.state.loot.entries()] as [string, any][];
  expect(items.length).toBeGreaterThan(100);
  // too far away to pick up from the air
  a.room.send("pickup", items[0][0]);
  await sleep(150);
  expect(a.state.loot.has(items[0][0])).toBe(true);
  // glide to the nearest item lying in the open, as a player would, and grab it on the same frame
  const world = a.world;
  await until(() => a.ack && b.ack);
  const open = (t: { x: number; y: number; z: number }) => Math.abs(t.y - world.map.height(t.x, t.z)) < 0.5 && world.raycast(t.x, t.y + 0.5, t.z, 0, 1, 0, 60, false) >= 60
    && Array.from({ length: 24 }, (_, i) => (i / 24) * Math.PI * 2).every((q) => world.raycast(t.x, t.y + 0.6, t.z, Math.sin(q), 0, Math.cos(q), 5, false) >= 5);
  const far = (t: { x: number; z: number }) => Math.max(...[a, b].map((p) => Math.hypot(t.x - p.ack!.x, t.z - p.ack!.z)));
  // rehearse the glide and the walk in the shared physics, so a roof or a tree on the way rules an item out
  const arrives = (p: Bot, t: { x: number; y: number; z: number }) => {
    const k = p.ack!, m = { x: k.x, y: k.y, z: k.z, vx: k.vx, vy: k.vy, vz: k.vz, grounded: k.g, mode: k.m, stance: k.c, vault: k.v, cool: k.k, climb: k.l, down: k.d, impact: 0 };
    for (let i = 0; i < 60 * 40; i++) {
      const d = Math.hypot(t.x - m.x, t.z - m.z);
      if (m.mode === 0 && m.grounded && d < 1.5) return Math.abs(m.y - t.y) < 1;
      world.step(m, d > 1 ? BTN.FWD : 0, Math.atan2(-(t.x - m.x), -(t.z - m.z)));
    }
    return false;
  };
  const target = items.filter(([, t]) => open(t)).sort((p, q) => far(p[1]) - far(q[1])).find(([, t]) => arrives(a, t) && arrives(b, t))!;
  expect(target).toBeDefined();
  const [id, l] = target;
  const go = (p: Bot) => {
    if (!p.ack) { p.input(0, 0); return; }
    const d = Math.hypot(l.x - p.ack.x, l.z - p.ack.z), stuck = p.ack.m === 0 && Math.hypot(p.ack.vx, p.ack.vz) < 0.7;
    p.input(d > 1 ? BTN.FWD | (stuck ? BTN.JUMP | (Math.floor(Date.now() / 1000) % 2 ? BTN.LEFT : BTN.RIGHT) : 0) : 0, Math.atan2(-(l.x - p.ack.x), -(l.z - p.ack.z)));
  };
  const loop = setInterval(() => { go(a); go(b); }, 33);
  await until(() => a.ack?.m === 0 && b.ack?.m === 0, 40000, "both landed");
  const close = (p: Bot) => p.ack!.m === 0 && p.ack!.g && Math.abs(l.y - p.ack!.y) < 1 && Math.hypot(l.x - p.ack!.x, l.z - p.ack!.z) < 2;
  await until(() => close(a) && close(b), 30000, "both at the item");
  clearInterval(loop);
  a.picked = []; b.picked = [];
  a.room.send("pickup", id); b.room.send("pickup", id);
  await until(() => a.picked.length && b.picked.length);
  expect([a, b].filter((p) => p.picked[0].kind)).toHaveLength(1);
  await until(() => !a.state.loot.has(id) && !b.state.loot.has(id), 1000, "loot removed for both");

  // spam fire: rate and magazine are enforced
  const slot = a.inv!.active, before = b.shots.length, w = WEAPONS[a.inv!.slots[slot]!.w], mag = a.inv!.slots[slot]!.mag;
  const t0 = Date.now();
  while (Date.now() - t0 < 1000) { a.input(0, 0); a.shootAt(a.ack!.x + 5, a.ack!.y + 30, a.ack!.z); await sleep(10); }
  await sleep(250);
  const fired = b.shots.length - before;
  expect(fired).toBeGreaterThan(0);
  expect(fired).toBeLessThanOrEqual(Math.min(mag, Math.ceil(1000 / w.interval) + 2));
  await until(() => a.inv!.slots[slot]!.mag === mag - fired || a.inv!.reload > 0, 3000, "ammo sync");
  await Promise.all([a.room.leave(), b.room.leave()]);
  expect(MODES.blitz.startPistol).toBe(true);
}, 90000);
