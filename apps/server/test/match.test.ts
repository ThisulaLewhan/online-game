import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ONE_TEAM, WEAPONS, getWorld } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";

const FAST = "http://localhost:2602", REAL = "http://localhost:2603", CREW = "http://localhost:2604";
let fast: ChildProcess, real: ChildProcess, crew: ChildProcess;
beforeAll(async () => { [fast, real, crew] = await Promise.all([startServer(2602, { DROPZONE_TIME_SCALE: "0.03" }), startServer(2603, { DROPZONE_TEST: "1" }), startServer(2604, { DROPZONE_TEST: "1", DROPZONE_TIME_SCALE: "0.02" })]); }, 20000);
afterAll(() => { fast.kill(); real.kill(); crew.kill(); });

async function lobby(url: string, n: number, mode: string, more: object = {}) {
  const host = await new Bot(url, "P0").create({ mode, ...more });
  const rest = await Promise.all(Array.from({ length: n - 1 }, (_, i) => new Bot(url, `P${i + 1}`).join(host.state.code)));
  rest.forEach((b) => b.room.send("ready", true));
  await until(() => host.others.length === n - 1 && host.others.every((p) => p.ready));
  host.room.send("start");
  const all = [host, ...rest];
  await until(() => all.every((b) => b.state.phase === "playing"), 8000, "playing");
  return all;
}

it.concurrent("six clients fight to one winner and all get the same result", async () => {
  const all = await lobby(REAL, 6, "classic", { squad: 1 });
  await until(() => all.every((b) => b.inv));
  expect(all[0].inv!.slots).toEqual([null, null]);
  for (const b of all) b.test({ inv: { slots: [{ w: "pistol", mag: 17 }, null], active: 0, ammo: { ...b.inv!.ammo, ammo9: 90 } } });
  const loop = setInterval(() => all.forEach((b) => b.think([60, 45])), 33);
  try { await until(() => all.every((b) => b.results.length), 170000, "a winner"); } finally { clearInterval(loop); }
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
}, 215000);

it.concurrent("the zone shrinks, hurts, and ends a solo match", async () => {
  const [a] = await lobby(FAST, 1, "classic", { duration: 15 });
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
  const [a, b] = await lobby(REAL, 2, "classic", { squad: 1 });
  const items = [...a.state.loot.entries()] as [string, any][];
  expect(items.length).toBeGreaterThan(100);
  // too far away to pick up from the air
  a.room.send("pickup", items[0][0]);
  await sleep(150);
  expect(a.state.loot.has(items[0][0])).toBe(true);
  // both stand over the same thing, one that nobody picks up by accident, and grab it on the same frame
  const p = a.world.map.pois[0], x = p.x + 4, z = p.z + 13, y = a.world.map.height(x, z), had = new Set(a.state.loot.keys());
  b.test({ at: [x + 0.8, y, z] }); a.test({ at: [x - 0.8, y, z], loot: ["fuelcan", 1, x, y, z] });
  let id = ""; await until(() => { for (const [k, l] of a.state.loot) if (!had.has(k) && l.kind === "fuelcan") id = k; return id; });
  await sleep(400); expect(a.state.loot.has(id)).toBe(true);
  a.picked = []; b.picked = [];
  a.room.send("pickup", id); b.room.send("pickup", id);
  await until(() => a.picked.length && b.picked.length);
  expect([a, b].filter((p) => p.picked[0].kind)).toHaveLength(1);
  await until(() => !a.state.loot.has(id) && !b.state.loot.has(id), 1000, "loot removed for both");

  a.test({ inv: { slots: [{ w: "pistol", mag: 17 }, null], active: 0 } }); await until(() => a.inv!.slots[0]?.w === "pistol");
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
}, 90000);

it.concurrent("shows the first safe zone only after a while", async () => {
  const [a] = await lobby(FAST, 1, "classic", { duration: 25 }), z = a.state.zone, first = [z.x, z.z, z.r];
  expect([z.nx, z.nz, z.nr]).toEqual(first); expect(z.until).toBeGreaterThan(a.state.time);
  await until(() => z.nr < z.r, 30000, "the first circle");
  expect([z.x, z.z, z.r]).toEqual(first); expect(Math.hypot(z.nx - z.x, z.nz - z.z) + z.nr).toBeLessThanOrEqual(z.r + 0.01);
  await a.room.leave();
}, 45000);

it.concurrent("four friends in one team play a zombie royale together and win by lasting until the final circle", async () => {
  const all = await lobby(CREW, 4, "classic", { squad: ONE_TEAM, map: "island", size: "XL", zombies: true }), [a, b] = all, w = getWorld("island", "XL"), z = () => a.state.zone;
  expect(a.state).toMatchObject({ squad: ONE_TEAM, zombies: true, size: "XL" }); expect(new Set([...a.state.players.values()].map((p: any) => p.team)).size).toBe(1);
  const safe = setInterval(() => all.forEach((p, i) => { if (!p.me.alive || (p === b && hit)) return; const x = z().nx + i, y = z().nz; p.test({ at: [x, w.groundAt(x, y, 1e3) + 0.1, y], state: { hp: 250 } }); }), 60); let hit = false;
  try {
    // One of them dies: the others play on.
    await sleep(1500); hit = true; b.test({ at: [w.map.radius * 0.98, 30, 0], state: { hp: 1 } });
    const sick = setInterval(() => b.me?.alive && b.test({ state: { hp: 1 } }), 200);
    await until(() => a.state.zone.stage >= 3, 40000, "the later circles"); clearInterval(sick); expect(a.results).toHaveLength(0);
    await until(() => a.results.length, 40000, "the end");
  } finally { clearInterval(safe); }
  expect(a.results[0]).toMatchObject({ why: "time", team: 0, squad: ONE_TEAM }); expect(a.results[0].rows).toHaveLength(4);
  expect(a.others.filter((p) => p.alive).length).toBeGreaterThanOrEqual(2);
  await Promise.all(all.map((p) => p.room.leave()));
}, 90000);

it.concurrent("one team loses when nobody is left", async () => {
  const all = await lobby(CREW, 2, "classic", { squad: ONE_TEAM });
  const far = getWorld(all[0].state.map, all[0].state.size).map.radius, out = setInterval(() => all.forEach((p) => p.me?.alive && p.test({ at: [far * 0.9, 30, 0], state: { hp: 1 } })), 200);
  try { await until(() => all[0].results.length, 60000, "the end"); } finally { clearInterval(out); }
  expect(all[0].results[0]).toMatchObject({ why: "last", team: -1 }); expect(all[0].kills.every((k) => !k.place)).toBe(true);
  await Promise.all(all.map((p) => p.room.leave()));
}, 70000);
