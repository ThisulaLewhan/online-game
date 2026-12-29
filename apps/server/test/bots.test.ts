import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { ARENA_IDS, getWorld, type MatchSettings } from "@dropzone/shared";
import { Nav } from "../src/bots/nav";
import { Bot, poll, sleep, startServer, until } from "./harness";

const URL = "http://localhost:2606";
let server: ChildProcess;
beforeAll(async () => { server = await startServer(2606, { DROPZONE_TEST: "1", DROPZONE_WAIT_SCALE: "0.02" }); }, 20000);
afterAll(() => { server.kill(); });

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
  h.room.send("settings", { mode: "classic" }); await until(() => robots(h).length === 0); expect(h.state.bots).toBe(0);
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
  await until(() => h.damage.some((d) => d.src === "gun"), 90000, "being shot");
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

it("every place to start and every zone can be reached on foot in every arena", async () => {
  for (const id of ARENA_IDS) {
    const w = getWorld(id, "A"), n = new Nav(w); await n.build(() => false);
    const all = [...w.map.spawns!, ...w.map.holds!.map(([x, y, z]) => ({ x, y, z }))], hub = all.at(-1)!;
    for (const p of all) { if (p !== hub) { expect(n.way(p, hub), `${id} from ${p.x} ${p.z}`).toBeTruthy(); expect(n.way(hub, p), `${id} to ${p.x} ${p.z}`).toBeTruthy(); } }
  }
}, 20000);
