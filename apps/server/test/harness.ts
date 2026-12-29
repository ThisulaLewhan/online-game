import { spawn, type ChildProcess } from "node:child_process";
import { fileURLToPath } from "node:url";
import { Client, type Room } from "@colyseus/sdk";
import {
  BTN, rulesOf, ROOM_NAME, getWorld, mapKey, shotOrigin,
  type AckMsg, type InputTuple, type InvMsg, type KillMsg, type ResultMsg, type ShotMsg,
} from "@dropzone/shared";

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export async function until(fn: () => unknown, ms = 5000, what: string | (() => string) = "condition") {
  const end = Date.now() + ms;
  while (!fn()) { if (Date.now() > end) throw new Error(`timed out waiting for ${typeof what === "string" ? what : what()}`); await sleep(15); }
}

/** The same for something that has to be asked for. */
export async function poll(fn: () => Promise<unknown>, ms: number, what: string) {
  const end = Date.now() + ms;
  while (!(await fn())) { if (Date.now() > end) throw new Error(`timed out waiting for ${what}`); await sleep(150); }
}

export async function startServer(port: number, env: Record<string, string> = {}): Promise<ChildProcess> {
  const p = spawn(process.execPath, ["--import", "tsx", "src/index.ts"], {
    cwd: fileURLToPath(new URL("..", import.meta.url)), env: { ...process.env, PORT: String(port), ...env }, stdio: ["ignore", "pipe", "inherit"],
  });
  await new Promise<void>((ok, bad) => {
    p.stdout!.on("data", (d) => String(d).includes("listening") && ok());
    p.on("exit", (c) => bad(new Error(`server exited ${c}`)));
  });
  return p;
}

/** A real network client. It only knows what the server sends it. */
export class Bot {
  room!: Room<any, any>;
  ack: AckMsg | null = null;
  inv: InvMsg | null = null;
  results: ResultMsg[] = [];
  kills: KillMsg[] = [];
  shots: ShotMsg[] = [];
  hits: any[] = [];
  damage: any[] = [];
  notices: string[] = [];
  picked: any[] = [];
  spawns: any[] = [];
  nades: any[] = [];
  booms: any[] = [];
  emotes: [string, number][] = [];
  left: number | null = null;
  seq = 0;
  private shot = 0;
  /** takes the weapons it has as soon as it may choose, so nobody waits for it */
  quick = true;
  private held = 0;
  private near = Infinity;
  private detour = { until: 0, turn: 0 };
  constructor(public url: string, public name: string) {}
  private bind(r: Room<any, any>) {
    this.room = r;
    r.onMessage("ack", (m: AckMsg) => (this.ack = m));
    r.onMessage("inv", (m: InvMsg) => (this.inv = m));
    r.onMessage("result", (m: ResultMsg) => this.results.push(m));
    r.onMessage("kill", (m: KillMsg) => this.kills.push(m));
    r.onMessage("shot", (m: ShotMsg) => this.shots.push(m));
    r.onMessage("hit", (m) => this.hits.push(m));
    r.onMessage("damage", (m) => this.damage.push(m));
    r.onMessage("notice", (m) => this.notices.push(m));
    r.onMessage("picked", (m) => this.picked.push(m));
    r.onMessage("recalled", (m) => this.notices.push(m));
    r.onMessage("spawn", (m) => this.spawns.push(m));
    r.onMessage("nade", (m) => this.nades.push(m));
    r.onMessage("boom", (m) => this.booms.push(m));
    r.onMessage("emote", (m) => this.emotes.push(m));
    r.onMessage("help", () => {});
    r.onMessage("pong", () => {});
    r.onStateChange((s: any) => { if (s.phase === "countdown" && this.quick && rulesOf(s).loadout && this.me?.inMatch && !this.me.ready) r.send("kitReady"); });
    r.onLeave((c) => (this.left = c));
    return this;
  }
  async create(o: object = {}) { this.bind(await new Client(this.url).create(ROOM_NAME, { nickname: this.name, ...o })); await until(() => this.me); this.loaded(); return this; }
  async join(code: string) { this.bind(await new Client(this.url).joinById(code, { nickname: this.name })); await until(() => this.me); this.loaded(); return this; }
  /** Tells the server this client has the chosen map ready, as the page does. */
  loaded() { this.room.send("loaded", mapKey(this.state.map, this.state.size)); }
  /** The map with the doors as this room has them: the leaf of an open one stops shots. Rooms on the same map share it. */
  get world() {
    const w = getWorld(this.state.map, this.state.size);
    w.map.doors.forEach((_, i) => w.setDoor(i, this.state.doors?.get(String(i)) ?? 0));
    return w;
  }
  get state() { return this.room.state; }
  get me() { return this.state?.players?.get(this.room.sessionId); }
  get others(): any[] { return [...this.state.players.values()].filter((p: any) => p.id !== this.room.sessionId); }
  test(m: object) { this.room.send("test", m); }
  use(k: string, id: unknown = "") { this.room.send("use", { k, id: String(id) }); }
  input(buttons: number, yaw: number, pitch = 0, n = 2) {
    const list: InputTuple[] = [];
    for (let i = 0; i < n; i++) list.push([++this.seq, buttons, yaw, pitch]);
    this.room.send("input", list);
  }
  shootAt(x: number, y: number, z: number) {
    const a = this.ack!, yaw = Math.atan2(-(x - a.x), -(z - a.z));
    const o = shotOrigin({ x: a.x, y: a.y, z: a.z, stance: a.c }, yaw);
    const d = [x - o[0], y - o[1], z - o[2]], l = Math.hypot(...(d as [number, number, number]));
    this.room.send("fire", { s: ++this.shot, yaw, pitch: 0, d: d.map((v) => v / l), t: this.state.time });
  }
  /** One 30 Hz decision: glide together, hunt the nearest player, shoot with a clear line. */
  think(meet: [number, number]) {
    const a = this.ack, me = this.me;
    if (!a || !me?.alive) return;
    // Out of the plane where it passes closest to the meeting point, or a glide away from it.
    if (a.m === 3) { const gap = Math.hypot(meet[0] - a.x, meet[1] - a.z); if (gap < 150 || gap > this.near + 0.5) this.room.send("jump"); this.near = Math.min(this.near, gap); return; }
    // Doors in the way get opened, as a person would.
    if (a.m === 0 && Math.random() < 0.15) this.world.map.doors.forEach((d, i) => { if (Math.hypot(d.x - a.x, d.z - a.z) < 1.6 && Math.abs(d.y - a.y) < 1 && !this.state.doors.has(String(i))) this.use("door", i); });
    const foes = this.others.filter((p) => p.alive && !(rulesOf(this.state).teams && p.team === me.team));
    if (a.m !== 0 || !foes.length) { this.input(Math.hypot(meet[0] - a.x, meet[1] - a.z) > 3 ? BTN.FWD : 0, Math.atan2(-(meet[0] - a.x), -(meet[1] - a.z))); return; }
    const f = foes.sort((p, q) => Math.hypot(p.x - a.x, p.z - a.z) - Math.hypot(q.x - a.x, q.z - a.z))[0];
    const yaw = Math.atan2(-(f.x - a.x), -(f.z - a.z)), dist = Math.hypot(f.x - a.x, f.z - a.z);
    const o = shotOrigin({ x: a.x, y: a.y, z: a.z, stance: 0 }, yaw), ty = f.y + 1.1;
    const d = [f.x - o[0], ty - o[1], f.z - o[2]], l = Math.hypot(d[0], d[1], d[2]);
    const clear = this.world.raycast(o[0], o[1], o[2], d[0] / l, d[1] / l, d[2] / l, l) >= l - 0.4;
    const slot = this.inv?.slots[this.inv.active];
    if (slot && slot.mag === 0 && !this.inv!.reload) this.room.send("reload");
    if (clear && dist < (slot ? 45 : 1.8)) { this.input(BTN.AIM, yaw); this.shootAt(f.x, ty, f.z); }
    else this.walk(yaw);
  }
  /** Runs that way. Held up by a wall for half a second, it follows the wall for a while, then tries again. */
  walk(yaw: number) {
    const a = this.ack!, now = Date.now(), stuck = Math.hypot(a.vx, a.vz) < 0.8;
    this.held = stuck ? this.held + 1 : Math.max(0, this.held - 0.5);
    if (this.held > 15 && now > this.detour.until) { this.held = 0; this.detour = { until: now + 900 + Math.random() * 2600, turn: (Math.random() < 0.5 ? -1 : 1) * (1.3 + Math.random() * 0.7) }; }
    this.input(BTN.FWD | BTN.SPRINT | (stuck ? BTN.JUMP : 0), yaw + (now < this.detour.until ? this.detour.turn : 0));
  }
}
