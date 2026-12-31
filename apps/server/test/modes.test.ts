import type { ChildProcess } from "node:child_process";
import { afterAll, beforeAll, expect, it } from "vitest";
import { LADDER, RESPAWN_S, WEAPONS, mapsOf, type MatchSettings, type WeaponId } from "@dropzone/shared";
import { Bot, sleep, startServer, until } from "./harness";

const REAL = "http://localhost:2604", FAST = "http://localhost:2605";
let real: ChildProcess, fast: ChildProcess;
beforeAll(async () => { [real, fast] = await Promise.all([startServer(2604, { DROPZONE_TEST: "1", DROPZONE_WAIT_SCALE: "0.001" }), startServer(2605, { DROPZONE_TIME_SCALE: "0.03" })]); }, 20000);
afterAll(() => { real.kill(); fast.kill(); });

const LIMIT = 170000;
async function start(n: number, o: Partial<MatchSettings>, url = REAL) {
  const host = await new Bot(url, "P0").create({ ...o });
  const all = [host, ...(await Promise.all(Array.from({ length: n - 1 }, (_, i) => new Bot(url, `P${i + 1}`).join(host.state.code))))];
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => host.others.length === n - 1 && host.others.every((p) => p.ready));
  host.room.send("start");
  await until(() => all.every((b) => b.state.phase === "playing" && b.inv && b.ack), 9000, "playing");
  return all;
}
async function fight(all: Bot[], watch: () => void = () => {}, ms = LIMIT) {
  const loop = setInterval(() => { all.forEach((b) => b.think([0, 0])); watch(); }, 33);
  try { await until(() => all.every((b) => b.results.length), ms, "a result"); } finally { clearInterval(loop); }
  const r = all[0].results[0];
  for (const b of all) expect(b.results).toEqual([r]);
  // the scoreboard agrees with the kill messages everyone saw
  for (const row of r.rows) {
    expect(row.kills).toBe(all[0].kills.filter((k) => !k.down && k.killerId === row.id).length);
    expect(row.deaths).toBe(all[0].kills.filter((k) => !k.down && k.victimId === row.id).length);
  }
  return r;
}
const leave = (all: Bot[]) => Promise.all(all.map((b) => b.room.leave()));

it.concurrent("only the host changes settings, and only to valid values", async () => {
  const host = await new Bot(REAL, "Host").create({ mode: "survival" }), guest = await new Bot(REAL, "Guest").join(host.state.code);
  const now = () => { const { map, size, mode, duration, target, squad, zombies, recall, bots, skill } = guest.state; return { map, size, mode, duration, target, squad, zombies, recall, bots, skill }; };
  expect(now()).toEqual({ map: "depot", size: "A", mode: "survival", duration: 10, target: 0, squad: 1, zombies: false, recall: true, bots: 0, skill: 1 });
  guest.room.send("settings", { duration: 30 });
  host.room.send("settings", { duration: 7, target: -1, squad: 9, map: "island", size: "L", mode: "constructor" });
  await sleep(200);
  expect(now()).toEqual({ map: "depot", size: "A", mode: "survival", duration: 10, target: 0, squad: 1, zombies: false, recall: true, bots: 0, skill: 1 });
  host.room.send("settings", { duration: 15, target: 30, map: "library" });
  await until(() => guest.state.duration === 15);
  expect(now()).toMatchObject({ target: 30, map: "library" });
  // it needs some way to end
  host.room.send("settings", { target: 0 }); host.room.send("settings", { duration: 0 });
  await until(() => guest.state.target !== 0 || guest.state.duration !== 15); expect(guest.state.duration + guest.state.target).toBeGreaterThan(0);
  // A royale has no use for an arena, and an arena none for an island.
  host.room.send("settings", { mode: "classic", squad: 2 }); await until(() => guest.state.mode === "classic");
  expect(now()).toMatchObject({ map: "island", size: "XL", duration: 30, squad: 2 });
  await leave([host, guest]);
}, 15000);

it.concurrent("survival: everyone for themselves, back after four seconds until someone reaches the target, then replays", async () => {
  const all = await start(3, { mode: "survival", target: 5 }), guns = new Set<string>(); all[1].room.send("kit", ["ak", "magnum"]);
  // Nothing is left to chance: everybody has the guns they chose, and none lie around except where somebody fell.
  expect([...all[0].state.loot.values()].some((l: any) => l.kind in WEAPONS)).toBe(false);
  const r = await fight(all, () => { for (const b of all) if (b.inv?.slots[0] && b.me.alive) guns.add(b.inv.slots[0].w); });
  expect(r).toMatchObject({ mode: "survival", why: "score", goal: 5 });
  expect(r.rows[0]).toMatchObject({ id: r.winnerId, score: 5, kills: 5, place: 1 });
  expect(all.reduce((a, b) => a + b.spawns.length, 0)).toBeGreaterThan(0); expect([...guns].sort()).toEqual(["ak", "rifle"]);
  expect(all[0].kills.every((k) => k.back === RESPAWN_S * 1000)).toBe(true);
  await until(() => all[0].state.phase === "lobby", 12000, "reset");
  all.slice(1).forEach((b) => b.room.send("ready", true));
  await until(() => all[0].others.every((p) => p.ready));
  all[0].room.send("start");
  await until(() => all.every((b) => b.state.phase === "countdown" && b.me.score === 0 && b.me.kills === 0 && b.me.alive));
  await leave(all);
}, 200000);

it.concurrent("gun game: each kill hands over the next weapon and the list decides the winner", async () => {
  const all = await start(3, { mode: "gungame" }), wrong: string[] = [], check = () => { for (const p of all[0].state.players.values()) if (p.alive && p.score < 4 && p.weapon !== "fists" && p.weapon !== LADDER[p.score]) wrong.push(`${p.score}:${p.weapon}`); };
  const loop = setInterval(() => { all.forEach((b) => b.think([0, 0])); check(); }, 33);
  try { await until(() => all.some((b) => b.me.score >= 3), LIMIT, "three kills"); } finally { clearInterval(loop); }
  expect(wrong).toEqual([]);
  for (const b of all) expect(all[0].kills.filter((k) => k.killerId === b.room.sessionId).map((k) => k.weapon)).toEqual(LADDER.slice(0, b.me.score));
  // Everyone skips ahead to the last gun. Whoever is waiting to come back is asked again.
  await until(() => { for (const b of all) if (b.me.score < LADDER.length - 1) b.test({ state: { score: LADDER.length - 1 }, inv: { slots: [{ w: LADDER.at(-1), mag: 5 }, null], active: 0 } }); return all.every((b) => b.me.score === LADDER.length - 1); }, 9000);
  const r = await fight(all);
  expect(r).toMatchObject({ mode: "gungame", why: "score", goal: LADDER.length }); expect(r.rows[0]).toMatchObject({ id: r.winnerId, score: LADDER.length });
  await leave(all);
}, 380000);

it.concurrent("team deathmatch: balanced teams, no friendly kills, team score wins", async () => {
  const all = await start(4, { mode: "tdm", target: 5 });
  const team = new Map([...all[0].state.players.values()].map((p: any) => [p.id, p.team]));
  expect([...team.values()].filter((t) => t === 0)).toHaveLength(2);
  const r = await fight(all);
  expect(Math.max(...r.teamScores)).toBe(5);
  expect(r.teamScores[r.team]).toBe(5);
  expect(r.rows.slice(0, 2).every((x) => x.team === r.team)).toBe(true);
  for (const k of all[0].kills) if (k.killerId) expect(team.get(k.killerId)).not.toBe(team.get(k.victimId));
  await leave(all);
}, 200000);

it.concurrent("every arena can be played solo and in small teams", async () => {
  const modes = ["tdm", "hold", "gungame", "sniper", "survival"] as const;
  await Promise.all(modes.flatMap((mode) => ([1, 2] as const).map(async (squad) => {
    const all = await start(4, { mode, squad }), [a] = all, s = a.state, players = [...s.players.values()] as any[];
    try {
      expect(s.squad, mode).toBe(squad);
      // Nobody starts on top of somebody else, and nobody in one team can hurt another.
      for (const p of players) for (const q of players) if (p !== q) expect(Math.hypot(p.x - q.x, p.z - q.z), `${mode} ${squad}`).toBeGreaterThan(0.5);
      const sizes = new Map<number, number>(); for (const p of players) sizes.set(p.team, (sizes.get(p.team) ?? 0) + 1);
      if (squad === 2) expect([...sizes.values()]).toEqual([2, 2]);
    } finally { await leave(all); }
  })));
}, 60000);

it.concurrent("deathmatch: solo players count for themselves, and the best one wins", async () => {
  const all = await start(3, { mode: "tdm", squad: 1, target: 5 }), r = await fight(all);
  expect(r).toMatchObject({ mode: "tdm", squad: 1, team: -1, why: "score" }); expect(r.rows[0]).toMatchObject({ id: r.winnerId, score: 5, kills: 5 });
  // without teams nobody is knocked down first
  expect(all[0].kills.some((k) => k.down)).toBe(false);
  await leave(all);
}, 200000);

it.concurrent("three teams of two: only the team that scores moves ahead, and it wins", async () => {
  const all = await start(6, { mode: "survival", squad: 2, target: 5 }), team = new Map([...all[0].state.players.values()].map((p: any) => [p.id, p.team]));
  expect(new Set(team.values()).size).toBe(3);
  const r = await fight(all); expect(all[0].kills.some((k) => k.down)).toBe(false); expect(r.teamScores).toHaveLength(5); expect(r.teamScores[r.team]).toBe(5); expect(r.teamScores.filter((n) => n >= 5)).toHaveLength(1);
  for (const t of [0, 1, 2]) expect(r.teamScores[t]).toBe(r.rows.filter((x) => x.team === t).reduce((n, x) => n + x.score, 0));
  for (const k of all[0].kills) if (k.killerId) expect(team.get(k.killerId)).not.toBe(team.get(k.victimId));
  await leave(all);
}, 200000);

it.concurrent("hold the zone, solo: the one who stands in it alone wins points and the others lose them", async () => {
  const all = await start(3, { mode: "hold", squad: 1, target: 50 }), [a, b] = all, h = () => a.state.hold, slot = a.me.slot;
  const put = (p: Bot, x: number, z: number) => p.test({ at: [x, h().y + 0.2, z], state: { hp: 250 } });
  b.test({ state: { score: 9 } }); await until(() => b.me.score === 9);
  const stay = setInterval(() => { put(a, h().x, h().z); all.forEach((q) => q.input(0, 0)); }, 100);
  try {
    await until(() => h().team === slot, 4000, "held by one player"); await until(() => a.me.score >= 3, 6000, "points");
    expect(b.me.score).toBeLessThanOrEqual(7);
    a.test({ state: { score: 49 } }); await until(() => a.results.length, 6000, "the win");
  } finally { clearInterval(stay); }
  expect(a.results[0]).toMatchObject({ mode: "hold", team: -1, winner: "P0", why: "score", goal: 50 });
  await leave(all);
}, 40000);

it.concurrent("gun game in teams: the first player to finish the list wins for the team", async () => {
  const all = await start(4, { mode: "gungame", squad: 2 }), last = LADDER.length - 1;
  await until(() => { for (const b of all) if (b.me.score < last) b.test({ state: { score: last }, inv: { slots: [{ w: LADDER.at(-1), mag: 5 }, null], active: 0 } }); return all.every((b) => b.me.score === last); }, 9000);
  const r = await fight(all); expect(r.rows.find((x) => x.score === LADDER.length)!.team).toBe(r.team); expect(r.teamScores[r.team]).toBe(LADDER.length);
  await leave(all);
}, 200000);

it.concurrent("snipers only: a Kar98k, 30 bullets and light armour each, bullets of the fallen, and one AWM with 20", async () => {
  for (const map of ["range", "town"] as const) {
    const [a, b] = await start(2, { mode: "sniper", map }), loot = (kind: string): any[] => [...a.state.loot.values()].filter((l: any) => l.kind === kind);
    const kit = () => { for (const p of [a, b]) { expect(p.inv!.slots).toEqual([{ w: "scout", mag: 5 }, null]); expect(p.inv!.ammo).toEqual({ ammo556: 0, ammo762: 25, ammo9: 0, ammo50: 0, shells: 0 }); expect([p.me.vest, p.me.lid, p.me.armor, p.me.helmet]).toEqual([1, 1, 60, 40]); } };
    kit();
    const [awm] = loot("sniper"); expect(loot("sniper")).toHaveLength(1); expect(awm.n).toBe(20); expect(Math.hypot(awm.x, awm.z)).toBeLessThan(12);
    // It is taken by walking over it, and its bullets stay apart from the others.
    const at = [awm.x, awm.y, awm.z]; a.test({ at }); await until(() => a.inv!.slots[1]);
    expect(a.inv!.slots[1]).toEqual({ w: "sniper", mag: 5, own: 15 }); expect(a.inv!.ammo.ammo762).toBe(25); await until(() => !loot("sniper").length);
    a.test({ inv: { active: 1, slots: [{ w: "scout", mag: 2 }, { w: "sniper", mag: 1, own: 3 }], ammo: { ...a.inv!.ammo, ammo762: 10 } } }); await until(() => a.inv!.active === 1); a.room.send("reload");
    await until(() => a.inv!.slots[1]!.mag === 4, 6000, "a reload"); expect(a.inv!.slots[1]).toEqual({ w: "sniper", mag: 4, own: 0 }); expect(a.inv!.ammo.ammo762).toBe(10);
    // The guns stay with their owner.
    a.room.send("drop", "slot0"); a.room.send("drop", "slot1"); await sleep(200); expect(a.inv!.slots.every(Boolean)).toBe(true);
    // Bullets on the ground fill up to 30 and not one more.
    a.test({ loot: ["ammo762", 30, ...at] }); await until(() => a.inv!.ammo.ammo762 > 10); expect(a.inv!.ammo.ammo762).toBe(28); await until(() => loot("ammo762")[0]?.n === 12);
    // Its owner falls: the AWM and what was left lie there, and they come back with the first kit.
    const lost = () => loot("ammo762").some((l) => l.n === 30);
    b.test({ at: [at[0], at[1] + 0.05, at[2] + 0.9] }); a.test({ state: { hp: 1, safe: false } }); await sleep(300);
    a.test({ at: [at[0], at[1] + 60, at[2]] }); await until(() => !a.me.alive, 9000, "a fall");
    // b stands beside it and is full, so only the AWM is taken.
    await until(() => b.inv!.slots[1] || loot("sniper").length, 3000, "the AWM"); expect(lost()).toBe(true);
    await until(() => a.me.alive, 7000); await sleep(200); expect(a.inv!.slots).toEqual([{ w: "scout", mag: 5 }, null]); expect(a.inv!.ammo.ammo762).toBe(25); expect(a.me.lid).toBe(1);
    expect(loot("sniper").length + (b.inv!.slots[1] ? 1 : 0)).toBe(1);
    await leave([a, b]);
  }
}, 120000);
it.concurrent("health comes back by itself in an arena, but with snipers only it takes a med kit", async () => {
  const [[a], [b]] = await Promise.all([start(1, { mode: "sniper" }), start(1, { mode: "survival" })]);
  for (const p of [a, b]) p.test({ state: { hp: 100 } });
  await until(() => b.me.hp > 120, 12000, "health in survival"); await sleep(1500); expect(a.me.hp).toBe(100);
  a.test({ inv: { medkits: 1 } }); a.room.send("heal"); await until(() => a.me.hp === 250, 7000, "a med kit");
  await leave([a]); await leave([b]);
}, 60000);
it.concurrent("snipers only: med kits lie inside houses on every map, and come back when they are taken", async () => {
  await Promise.all(mapsOf("sniper").map(async (map) => {
    const [a] = await start(1, { mode: "sniper", map }), w = a.world, kits = () => ([...a.state.loot.entries()] as [string, any][]).filter(([, l]) => l.kind === "medkit"), full = kits().length;
    const inside = () => kits().every(([, l]) => w.raycast(l.x, l.y + 1.3, l.z, 0, 1, 0, 14) < 14);
    expect(full, map).toBeGreaterThanOrEqual(4); expect(inside(), map).toBe(true);
    const [id, first] = kits()[0]; a.test({ at: [first.x, first.y, first.z] }); await until(() => !a.state.loot.has(id), 4000, `a kit on ${map}`); await until(() => a.inv!.medkits > 0, 2000, `the kit in the bag on ${map}`);
    const left = kits().length; a.test({ at: [w.map.spawns![0].x, w.map.spawns![0].y, w.map.spawns![0].z] });
    await until(() => kits().length > left && kits().length >= full, 35000, `new kits on ${map}`); expect(inside(), map).toBe(true);
    await leave([a]);
  }));
}, 90000);
it.concurrent("snipers only: nobody ever holds anything else", async () => {
  const all = await start(3, { mode: "sniper", target: 5 }), seen = new Set<WeaponId>();
  const r = await fight(all, () => { for (const p of all[0].state.players.values()) seen.add(p.weapon); });
  expect([...seen].every((w) => WEAPONS[w].cls === "sniper")).toBe(true);
  expect([...all[0].state.loot.values()].every((l: any) => ["medkit", "smoke", "ammo762", "sniper"].includes(l.kind))).toBe(true);
  expect(r.rows[0].score).toBe(5);
  await leave(all);
}, 200000);

it.concurrent("the timer ends a match, and a kill-less one is a draw", async () => {
  const all = await start(3, { mode: "survival", duration: 5, target: 0 }, FAST);
  const t = Date.now(), length = all[0].state.endAt - all[0].state.startAt;
  expect(length).toBeCloseTo(9000, -1);
  await until(() => all.every((b) => b.results.length), 12000, "timer");
  expect(Date.now() - t).toBeGreaterThan(7500);
  expect(all[2].results[0]).toMatchObject({ why: "time", winnerId: "", winner: "" });
  await leave(all);
}, 30000);

it.concurrent("the match ends when only one player is left", async () => {
  const all = await start(3, { mode: "survival" });
  await all[1].room.leave();
  await sleep(300);
  expect(all[0].state.phase).toBe("playing");
  await all[2].room.leave();
  await until(() => all[0].results.length, 3000, "forfeit");
  expect(all[0].results[0]).toMatchObject({ why: "left", winner: "P0" });
  expect(all[0].results[0].rows).toHaveLength(3);
  await all[0].room.leave();
}, 30000);

it.concurrent("team deathmatch: everyone picks two guns before the start and may change them for the next life", async () => {
  const host = new Bot(REAL, "P0"), b = new Bot(REAL, "P1"); host.quick = b.quick = false;
  await host.create({ mode: "tdm", kit: ["ak", "magnum"] } as object); await b.join(host.state.code);
  b.room.send("ready", true); await until(() => host.others[0]?.ready); host.room.send("start");
  const guns = (p: Bot) => p.inv?.slots.map((s) => s?.w);
  await until(() => host.state.phase === "countdown" && guns(host) && guns(b), 5000, "the choice");
  expect(guns(host)).toEqual(["ak", "magnum"]); expect(guns(b)).toEqual(["rifle", "pistol"]);
  // there is time to choose, and nonsense changes nothing
  expect(host.state.startAt - host.state.time).toBeGreaterThan(15000); expect(host.me.ready).toBe(false);
  for (const bad of ["ak", ["pistol", "ak"], ["ak"], ["fists", "pistol"], [1, 2], null, { 0: "ak", 1: "pistol", length: 2 }]) b.room.send("kit", bad);
  b.room.send("kit", ["scout", "magnum"]); await until(() => guns(b)![0] === "scout", 3000, "new weapons before the start");
  expect(guns(b)).toEqual(["scout", "magnum"]); await until(() => host.others[0].weapon === "scout", 2000, "seen by the other");
  // one player ready does not hurry the other
  host.room.send("kitReady"); await until(() => host.me.ready); await sleep(300);
  expect(host.state.startAt - host.state.time).toBeGreaterThan(8000);
  const length = host.state.endAt - host.state.startAt;
  b.room.send("kitReady"); await until(() => host.state.startAt - host.state.time < 3200, 2000, "a quick start");
  expect(host.state.endAt - host.state.startAt).toBeCloseTo(length, -2);
  await until(() => host.state.phase === "playing", 5000, "playing");
  // while alive the guns stay; the new ones come with the next life
  b.room.send("kit", ["lmg", "pistol"]); await sleep(400); expect(guns(b)).toEqual(["scout", "magnum"]);
  await sleep(3000); await until(() => b.ack, 2000); b.test({ state: { hp: 1 } }); b.test({ at: [b.ack!.x, b.ack!.y + 25, b.ack!.z] });
  const fall = setInterval(() => b.input(0, 0), 33); await until(() => !b.me.alive, 6000, "the fall"); clearInterval(fall); await until(() => b.me.alive && guns(b)![0] === "lmg", 8000, "the next life");
  expect(guns(b)).toEqual(["lmg", "pistol"]);
  await leave([host, b]);
}, 60000);

it("plays with a team of eight against two, and turns the ninth away from it", async () => {
  const lead = await new Bot(REAL, "Lead").create({ mode: "tdm", squad: 8 }), rest = await Promise.all(Array.from({ length: 9 }, (_, i) => new Bot(REAL, `M${i}`).join(lead.state.code))), all = [lead, ...rest];
  const count = (t: number) => [...lead.state.players.values()].filter((p: any) => p.team === t).length;
  await until(() => lead.state.players.size === 10); expect([lead.state.squad, count(0), count(1)]).toEqual([8, 5, 5]);
  const over = all.filter((b) => b.me.team === 1); for (const b of over.slice(0, 3)) b.room.send("team", 0); await until(() => count(0) === 8);
  over[3].room.send("team", 0); await until(() => over[3].notices.includes("That team is full")); expect(count(0)).toBe(8);
  rest.forEach((b) => b.room.send("ready", true)); await until(() => rest.every((b) => b.me.ready)); lead.room.send("start"); await until(() => all.every((b) => b.state.phase === "playing"), 12000, "playing");
  // Both sides start from their own base.
  const spots = lead.world.map.spawns!, base = (p: any) => spots.slice().sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0].team;
  expect([...lead.state.players.values()].filter((p: any) => base(p) === p.team).length).toBeGreaterThan(7);
  await Promise.all(all.map((b) => b.room.leave()));
}, 40000);
