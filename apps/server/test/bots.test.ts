import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ARENA_IDS, FLAG, getWorld, type MatchSettings } from "@dropzone/shared";
import { Paths } from "../src/bots/nav";
import { Bot, poll, sleep, startServer, until } from "./harness";

const URL = "http://localhost:2606";
let server: ChildProcess;
beforeAll(async () => { server = await startServer(2606, { DROPZONE_TEST: "1", DROPZONE_WAIT_SCALE: "0.02" }); }, 20000);
afterAll(() => { server.kill(); });

const AIR = FLAG.PLANE | FLAG.FREEFALL | FLAG.CHUTE;
const robots = (b: Bot) => [...b.state.players.values()].filter((p: any) => p.bot) as any[];
const make = (o: Partial<MatchSettings>) => new Bot(URL, "Host").create(o);
async function play(h: Bot) { h.room.send("start"); await until(() => h.state.phase === "playing", 28000, "playing"); }

it.concurrent("a room has as many bots as the host wants, and none by itself or where they cannot play", async () => {
  const h = await make({ mode: "survival" });
  await sleep(200); expect(robots(h)).toHaveLength(0);
  h.room.send("settings", { bots: 3 }); await until(() => robots(h).length === 3);
  expect(robots(h).every((p) => p.ready && p.loaded && p.connected && /^Bot /.test(p.name))).toBe(true);
  expect(h.state.hostId).toBe(h.room.sessionId);
  h.room.send("settings", { bots: 1, skill: 2 }); await until(() => robots(h).length === 1); expect(h.state.skill).toBe(2);
  h.room.send("settings", { bots: 10 }); h.room.send("settings", { bots: -1, skill: 3 }); await sleep(150); expect([h.state.bots, h.state.skill]).toEqual([1, 2]);
  h.room.send("settings", { bots: 2 }); await until(() => robots(h).length === 2);
  h.room.send("kick", robots(h)[0].id); await until(() => robots(h).length === 1); expect(h.state.bots).toBe(1);
  h.room.send("settings", { mode: "waves" }); await until(() => robots(h).length === 0); expect(h.state.bots).toBe(0);
  await h.room.leave();
}, 15000);

it.concurrent("bots make room for people and even out the teams", async () => {
  const h = await make({ mode: "tdm", squad: 0, bots: 9 }); await until(() => robots(h).length === 9);
  const sizes = () => [0, 1].map((t) => [...h.state.players.values()].filter((p: any) => p.team === t).length);
  await until(() => sizes().join() === "5,5");
  const f = await new Bot(URL, "Friend").join(h.state.code);
  await until(() => robots(h).length === 8 && h.state.players.size === 10);
  // Two friends on one side: the bots move over, not the friends.
  h.room.send("team", 0); f.room.send("team", 0);
  await until(() => h.me.team === 0 && h.others.find((p) => p.name === "Friend").team === 0 && sizes().join() === "5,5");
  await f.room.leave(); await until(() => robots(h).length === 9);
  await h.room.leave();
}, 15000);

it.concurrent("bots fight each other, come back, and are still there for the next match", async () => {
  const h = await make({ mode: "survival", map: "depot", bots: 6, skill: 2, target: 5 }); await until(() => robots(h).length === 6);
  await play(h);
  const from = new Map(robots(h).map((p) => [p.id, [p.x, p.z]]));
  await until(() => h.results.length, 100000, "a result");
  expect(h.results[0]).toMatchObject({ why: "score", goal: 5 });
  expect(h.results[0].rows).toHaveLength(7);
  expect(h.shots.length).toBeGreaterThan(30);
  // Nobody stayed where they started.
  for (const p of robots(h)) expect(from.get(p.id)!.join()).not.toBe([p.x, p.z].join());
  await until(() => h.state.phase === "lobby", 9000); expect(robots(h)).toHaveLength(6); expect(robots(h).every((p) => p.ready)).toBe(true);
  await h.room.leave();
}, 150000);

it.concurrent("bots do not see through walls, and shoot whoever stands in front of them", async () => {
  const h = await make({ mode: "survival", map: "ruins", bots: 1, skill: 2 }); await until(() => robots(h).length === 1);
  await play(h);
  // Finding somebody who stands still and makes no sound takes luck, so after a while they step into its view.
  const hit = () => h.damage.some((d) => d.src === "gun");
  for (let k = 0; k < 7 && !hit(); k++) {
    for (let i = 0; i < 100 && !hit(); i++) await sleep(100);
    const b = robots(h)[0], open = [0, 0.4, -0.4, 0.8, -0.8].map((t) => ({ dx: -Math.sin(b.yaw + t), dz: -Math.cos(b.yaw + t) })).find((d) => h.world.raycast(b.x, b.y + 1.2, b.z, d.dx, 0, d.dz, 14, false) >= 14);
    if (k > 1 && open && !hit()) h.test({ at: [b.x + open.dx * 12, b.y + 0.5, b.z + open.dz * 12] });
  }
  expect(hit()).toBe(true);
  // Every bullet that hurt had a clear way.
  const s = h.shots.find((q) => q.k.includes(2))!; expect(s).toBeTruthy();
  const [x, y, z] = s.o, [a, b, c] = s.e, l = Math.hypot(a - x, b - y, c - z);
  expect(h.world.raycast(x, y, z, (a - x) / l, (b - y) / l, (c - z) / l, l)).toBeGreaterThan(l - 0.6);
  await h.room.leave();
}, 130000);

it.concurrent("they hold the zone", async () => {
  const h = await make({ mode: "hold", map: "town", bots: 1, squad: 0, target: 50 }); await until(() => robots(h).length === 1);
  await play(h);
  const t = robots(h)[0].team; await until(() => h.state.scores[t] >= 5, 60000, "points for the bot");
  await h.room.leave();
}, 95000);

it.concurrent("a match that only bots are left in ends", async () => {
  const h = await make({ mode: "survival", bots: 3 }); await until(() => robots(h).length === 3); await play(h);
  const code = h.state.code, look = async () => { const r = await fetch(`${URL}/rooms/${code}`); return r.ok ? await r.json() : null; };
  expect(await look()).toMatchObject({ players: 1, started: true });
  await h.room.leave();
  await poll(async () => { const r = (await look()) as { started: boolean } | null; return !r || !r.started; }, 15000, "the match to end");
}, 50000);

it.concurrent("in a royale they jump, land on their feet and find weapons", async () => {
  const h = await make({ mode: "classic", map: "island", size: "S", bots: 9 }); await until(() => robots(h).length === 9);
  await play(h);
  await until(() => robots(h).filter((p) => p.alive && !(p.flags & AIR)).length >= 5, 70000, "bots on the ground");
  await until(() => new Set(robots(h).filter((p) => p.weapon !== "fists").map((p) => p.id)).size >= 4, 40000, "bots with guns");
  // Each looked for a place of its own.
  const on = robots(h).filter((p) => p.alive); expect(Math.max(...on.map((p) => Math.hypot(p.x - on[0].x, p.z - on[0].z)))).toBeGreaterThan(50);
  await h.room.leave();
}, 150000);

it.concurrent("a bot of the same team jumps after its person, helps them up and rides along", async () => {
  const h = await make({ mode: "classic", map: "island", size: "S", squad: 2, bots: 2 }); await until(() => robots(h).length === 2);
  await play(h);
  const pal = () => robots(h).find((p) => p.team === h.me.team), gap = () => Math.hypot(pal().x - h.me.x, pal().z - h.me.z), foe = robots(h).find((p) => p.team !== h.me.team)!;
  expect(pal()).toBeTruthy(); expect(foe).toBeTruthy();
  await sleep(6000); expect(pal().flags & FLAG.PLANE).toBeTruthy();
  h.room.send("jump"); await until(() => !(pal().flags & FLAG.PLANE), 1500, "the bot to leave too");
  await until(() => !(pal().flags & AIR) && !(h.me.flags & AIR), 60000, "both on the ground");
  // The person moves on, and the bot comes along.
  const park = h.world.map.parks.filter((p) => Math.hypot(p.x, p.z) < 200 && h.world.raycast(p.x, p.y + 1.5, p.z, 0, 1, 0, 60, false) >= 60 && ![...h.state.vehicles.values()].some((v: any) => Math.hypot(v.x - p.x, v.z - p.z) < 9)).sort((a, b) => Math.hypot(a.x - pal().x, a.z - pal().z) - Math.hypot(b.x - pal().x, b.z - pal().z))[0];
  h.test({ at: [park.x, park.y + 0.3, park.z] }); await until(() => gap() < 30, 90000, "the bot to follow");
  // Hurt by a fall, they are helped up.
  h.test({ at: [park.x, park.y + 45, park.z] }); for (let i = 0; i < 150 && !(h.me.flags & FLAG.DOWN); i++) { h.input(0, 0); await sleep(33); }
  expect(h.me.flags & FLAG.DOWN).toBeTruthy();
  await until(() => !(h.me.flags & FLAG.DOWN) && h.me.alive, 45000, "to be helped up");
  const had = new Set(h.state.vehicles.keys()); h.test({ car: ["buggy", park.x + 3, park.y, park.z, 0, 80] }); await until(() => h.state.vehicles.size > had.size);
  const car = [...h.state.vehicles.keys()].find((k: any) => !had.has(k)) as string;
  await sleep(500); h.use("ride", car); await until(() => h.me.ride === car, 3000, "to get in");
  await until(() => pal().ride === car, 30000, "the bot to get in"); expect(pal().seat).not.toBe(0);
  h.use("ride"); await until(() => !pal().ride, 3000, "the bot to get out");
  await h.room.leave();
}, 280000);

it("every place to start and every zone can be reached on foot in every arena", async () => {
  for (const id of ARENA_IDS) {
    const w = getWorld(id, "A"), n = new Paths(w); await n.build(() => false);
    const way = (a: any, b: any) => { const t = n.walk(a, b); while (!t.done) n.work(50); return t.there; };
    const all = [...w.map.spawns!, ...w.map.holds!.map(([x, y, z]) => ({ x, y, z }))], hub = all.at(-1)!;
    for (const p of all) { if (p !== hub) { expect(way(p, hub), `${id} from ${p.x} ${p.z}`).toBeTruthy(); expect(way(hub, p), `${id} to ${p.x} ${p.z}`).toBeTruthy(); } }
  }
}, 20000);
