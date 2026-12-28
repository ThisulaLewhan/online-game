import {
  ARMOR_VALUE, BOARDS, BOARDS_PAID, BOON_IDS, BOON_LASTS_MS, BOON_LIES_MS, BOON_REACH, BOONS_A_WAVE, BOSS_BREAK_S, BREAK_S, carryMax, CRATE_GUNS, CRATE_HOLD_MS, CRATE_ROLL_MS, CRATE_USES, DOOR, FIRST_BREAK_S, FURY_MS, Flow,
  MAX_FRAGS, MAX_MEDKITS, MAX_SMOKES, PAY, PERKS, SCREAM_MS, SPIT_FAR, STATION_REACH, TEAR_MS, TUNED, WEAPONS, Z, ZK, atStation, bossHp, hasPerk, isBossWave, isWeapon, offerAt, openAreas, sees, waveBite, waveCrowd, waveHp, waveKind, waveRunners, waveSize, wrapAngle,
  type BoonId, type GunId, type PerkId, type Rng, type Wallet, type WaveSite, type World,
} from "@dropzone/shared";
import { BoonState, WaveState } from "../schemas/state";
import type { Combatant } from "./player";
import { GATHER, SPIT_MS, SPIT_NEAR, Zombies, type Hunt, type Zombie, type ZombieHost } from "./zombies";

/** One in so many of the dead leaves something behind. */
const LUCK = 1 / 34;
/** Metres a second: those that shuffle, those that run, how much faster with the waves, and the warden. */
const SHUFFLE = 1.25, RUNNER = 2.95, WARDEN = 2.1;
/** They come out of soft ground this far from everybody, and one in so many does. */
const GRAVE_FROM = 7, FROM_GRAVE = 0.22;
/** Held up for so long without getting to anybody, one comes in again somewhere else. */
const LOST_MS = 14000;

export interface WaveHost {
  world: World; rng: Rng; state: WaveState;
  now(): number;
  /** everybody in the match who is not out of it */
  crew(): Combatant[];
  zombies: Omit<ZombieHost, "hunt">;
  openGate(door: number): void;
  power(): void;
  tell(text: string): void;
  /** a wave is over: whoever is out comes back, and nobody stays down */
  rest(): void;
  /** the last wave that had to be survived is over */
  won(): void;
}

/** Zombie waves: when they come and how many, what the players earn, and everything they can spend it on. */
export class Waves implements Hunt {
  readonly dead: Zombies; readonly site: WaveSite;
  private flow: Flow; private aimed = 0; private people: Combatant[] = [];
  /** those of the wave still to come, and when the next one does */
  private due = 0; private dueAt = 0; private boons = 0; private boonId = 0;
  private boss: Zombie | null = null; private bossMost = 1;
  private tears = new Map<number, number>(); private seen = new Map<Zombie, { x: number; z: number; at: number }>();
  private given = 0;

  constructor(private host: WaveHost, private goal: number) {
    const s = host.state; this.site = host.world.map.waves!;
    this.flow = new Flow(host.world); this.dead = new Zombies({ ...host.zombies, hunt: this });
    s.n = 1; s.left = 0; s.at = host.now() + FIRST_BREAK_S * 1000; s.boss = 0; s.power = false; s.by = s.gun = ""; s.out = s.double = s.onehit = 0; s.boons.clear();
    // Anywhere but in the court, so that there is something to look for.
    s.crate = 1 + Math.floor(host.rng.next() * 3);
    s.boards.clear(); for (let i = 0; i < this.site.breaches.length; i++) s.boards.push(BOARDS);
  }
  /** The first wave waits until the countdown is over. */
  begin(at: number) { this.host.state.at = at + FIRST_BREAK_S * 1000; }

  /** Only for tests: what was still to come of a wave does not. */
  skip() { this.due = 0; this.boss = null; }
  // --- the waves ---------------------------------------------------------------------------------------------------
  tick(now: number, ms: number) {
    const { state: s } = this.host, crew = this.host.crew(), up = crew.filter((c) => c.state.alive && !c.move.down);
    if (s.at && now >= s.at && up.length) this.start(now, crew.length);
    if (now >= this.aimed) { this.aimed = now + 260; 
      // Nobody finds the way to somebody in smoke. With everybody in there, the way leads to where they were.
      const seen = up.filter((c) => !this.dead.inSmoke(c)); if (seen.length || !up.length) { this.people = seen; this.flow.aim(seen.map((c) => c.move)); }
    }
    if (!s.at) this.feed(now, crew.length, up);
    this.dead.tick(now, ms, false, false, crew);
    if (!s.at) {
      const alive = this.alive().length;
      s.left = this.due + alive;
      if (this.boss) s.boss = this.boss.s === Z.DEAD ? 0 : Math.max(1, Math.ceil((this.boss.hp / this.bossMost) * 100));
      if (!s.left) this.end(now);
    }
    this.runCrate(now); this.runBoons(now, up);
  }
  private alive() { return this.dead.all.filter((q) => q.s !== Z.DEAD); }
  private start(now: number, players: number) {
    const s = this.host.state; s.at = 0; this.due = waveSize(s.n, players); this.dueAt = now; this.boons = 0; this.boss = null; s.boss = 0;
    for (const c of this.host.crew()) c.nailed = 0;
    if (isBossWave(s.n)) this.callWarden(now, players);
    s.left = this.due + this.alive().length;
  }
  private end(now: number) {
    const s = this.host.state; this.boss = null; s.boss = 0; this.seen.clear(); this.tears.clear();
    if (this.goal && s.n >= this.goal) { this.host.won(); return; }
    const long = isBossWave(s.n) ? BOSS_BREAK_S : BREAK_S;
    s.n++; s.at = now + long * 1000;
    this.host.rest();
  }
  /** Lets the next ones in, as long as there is room for more. */
  private feed(now: number, players: number, up: Combatant[]) {
    if (this.due <= 0 || now < this.dueAt || !up.length) return;
    const n = this.host.state.n; if (this.alive().length >= waveCrowd(n, players)) { this.dueAt = now + 300; return; }
    this.dueAt = now + Math.max(260, 1500 - n * 90) * (0.6 + this.host.rng.next() * 0.8);
    if (this.enter(now, waveKind(n, this.host.rng.next()), up)) this.due--;
  }
  private enter(now: number, k: number, up: Combatant[], hp = waveHp(this.host.state.n, k)) {
    const { rng, state: s, world } = this.host, areas = this.areas(), { breaches, graves } = this.site;
    const inside = (b: { x: number; z: number; nx: number; nz: number }) => this.flow.far(b.x + b.nx * 1.1, b.z + b.nz * 1.1);
    const holes = rng.next() < FROM_GRAVE ? graves.filter(([x, , z, r]) => areas.has(r) && this.flow.far(x, z) < 45 && !up.some((c) => Math.hypot(c.move.x - x, c.move.z - z) < GRAVE_FROM)) : [];
    let q: Zombie;
    if (holes.length) { const [x, y, z] = holes[Math.floor(rng.next() * holes.length)]; q = this.dead.rise(x, z, now, undefined, false, k); q.y = y; }
    else {
      const near = breaches.map((b, i) => ({ b, i, d: inside(b) })).filter((o) => areas.has(o.b.region) && Number.isFinite(o.d)).sort((a, b) => a.d - b.d).slice(0, 4);
      if (!near.length) return false;
      const { b, i } = near[Math.floor(rng.next() * near.length)], out = 3.4 + rng.next() * 2.4, side = (rng.next() - 0.5) * 3.4;
      q = this.dead.rise(b.x - b.nx * out + b.nz * side, b.z - b.nz * out + b.nx * side, now, undefined, false, k); q.pen = i;
    }
    const runs = rng.next() < waveRunners(s.n);
    q.y = q.pen < 0 ? q.y : world.map.height(q.x, q.z); q.hp = hp; q.rush = (runs ? RUNNER + Math.min(0.45, s.n * 0.018) : SHUFFLE + Math.min(0.9, s.n * 0.1)) * (k === ZK.CLIMBER ? 1.12 : 1) * q.pace;
    q.next = now + 2500 + rng.next() * 3000;
    return true;
  }
  /** It comes up out of the open ground, away from everybody. */
  private callWarden(now: number, players: number) {
    const { rng, world } = this.host, areas = this.areas(), up = this.people; let spot: [number, number] | null = null, room = -1;
    for (let i = 0; i < 60; i++) {
      const [x0, z0, x1, z1] = this.site.areas[[...areas][Math.floor(rng.next() * areas.size)]], x = x0 + 3 + rng.next() * (x1 - x0 - 6), z = z0 + 3 + rng.next() * (z1 - z0 - 6), y = world.map.height(x, z);
      if (!world.clear(x, z, 1.1, y + 0.3, y + 2.8) || world.raycast(x, y + 1, z, 0, 1, 0, 9, false) < 9) continue;
      const d = this.flow.far(x, z); if (!Number.isFinite(d)) continue;
      const near = Math.min(30, ...up.map((c) => Math.hypot(c.move.x - x, c.move.z - z))), score = Math.min(near, 14) - Math.max(0, d - 30) * 0.3;
      if (score > room) { room = score; spot = [x, z]; }
    }
    if (!spot) return;
    const q = this.dead.rise(spot[0], spot[1], now, undefined, false, ZK.WARDEN);
    q.hp = this.bossMost = bossHp(this.host.state.n, players); q.rush = WARDEN; this.boss = q; this.host.state.boss = 100;
  }
  private areas() { const w = this.host.world; return openAreas(this.site, (d) => w.doors[d] === DOOR.GONE); }

  // --- how the dead move -------------------------------------------------------------------------------------------
  think(q: Zombie, now: number, people: Combatant[]) {
    const { world, rng } = this.host, on = people.filter((c) => !c.move.down), up = on.filter((c) => !this.dead.fogged(q, c)); q.door = -1;
    const near = (list: Combatant[]) => list.reduce<Combatant | null>((a, c) => (!a || Math.hypot(c.move.x - q.x, c.move.z - q.z) < Math.hypot(a.move.x - q.x, a.move.z - q.z) ? c : a), null);
    if (q.pen >= 0) { q.target = near(on); this.window(q, now); return; }
    const who = this.flow.whom(q.x, q.z), lead = who >= 0 ? this.people[who] : null, c = lead && up.includes(lead) ? lead : near(up);
    q.target = c; q.seen = now; q.way = null;
    if (!c) {
      // Nobody is on their feet, or smoke hides them: they shuffle about until somebody is seen.
      this.seen.delete(q);
      q.s = Z.WALK; q.speed = rng.next() < 0.5 ? 0 : 0.9; if (rng.next() < 0.3) { const a = rng.next() * 6.3; q.wx = q.x + Math.cos(a) * 4; q.wz = q.z + Math.sin(a) * 4; }
      return;
    }
    const m = c.move, d = Math.hypot(m.x - q.x, m.z - q.z), clear = d < 32 && sees(world, q.x, q.y + 1.5, q.z, m.x, m.y + (m.stance > 1.5 ? 0.3 : 0.9), m.z, 0.3);
    q.speed = q.rush * (now < q.fury ? 1.35 : 1); q.s = q.s === Z.BITE ? Z.BITE : Z.RUN;
    if (q.k === ZK.SCREAMER && clear && now >= q.next) { q.next = now + 16000; q.act = now + SCREAM_MS; q.did = false; q.s = Z.SCREAM; q.speed = 0; return; }
    if (q.k === ZK.SPITTER && clear && d < SPIT_FAR * 0.8 && d > SPIT_NEAR && q.s !== Z.BITE && now >= q.next) { q.next = now + SPIT_MS * 1.5; q.act = now + GATHER + 350; q.did = false; q.s = Z.SPIT; q.speed = 0; q.wx = m.x; q.wz = m.z; return; }
    // The warden charges now and then.
    if (q.k === ZK.WARDEN && now >= q.next) { q.next = now + 9000; q.fury = now + 3500; }
    q.wx = m.x; q.wz = m.z;
    if (!(d < 14 && this.dead.open(q, m.x, m.y, m.z, 0.4) && this.level(q, m.x, m.z))) {
      const way = this.flow.way(q.x, q.z, 9);
      if (way.length) { let k = Math.min(1, way.length - 1); for (const j of [8, 5, 3]) if (way[j] && this.dead.open(q, way[j].x, way[j].y, way[j].z, 0.1) && this.level(q, way[j].x, way[j].z)) { k = j; break; } q.wx = way[k].x; q.wz = way[k].z; }
    }
    this.watch(q, now, d);
  }
  /** Nothing knee-high on the straight way there, which eyes would miss. */
  private level(q: Zombie, x: number, z: number) {
    const d = Math.hypot(x - q.x, z - q.z), n = Math.ceil(d / 0.5);
    for (let i = 1; i < n; i++) { const [a, b] = [q.x + ((x - q.x) * i) / n, q.z + ((z - q.z) * i) / n], c = this.flow.cell(a, b); if (c < 0) return false; const [cx, cz] = this.flow.place(c); if (Math.hypot(cx - a, cz - b) > 0.45) return false; }
    return true;
  }
  /** Whoever gets nowhere for a long time comes in anew. */
  private watch(q: Zombie, now: number, d: number) {
    const w = this.seen.get(q);
    if (!w || Math.hypot(w.x - q.x, w.z - q.z) > 1.6 || d < 2.6 || q.k === ZK.WARDEN) { this.seen.set(q, { x: q.x, z: q.z, at: now }); return; }
    // It may only be wedged against a corner.
    if (now - w.at > 1500 && now >= q.turnUntil) { q.turn = (this.host.rng.next() < 0.5 ? -1 : 1) * (0.9 + this.host.rng.next()); q.turnUntil = now + 500; }
    if (now - w.at < LOST_MS || this.people.some((c) => sees(this.host.world, q.x, q.y + 1.5, q.z, c.move.x, c.move.y + 1.5, c.move.z))) return;
    this.seen.delete(q); this.dead.all.splice(this.dead.all.indexOf(q), 1); this.enter(now, q.k, this.people, q.hp) || this.due++;
  }
  /** To its window, through the boards, and in. */
  private window(q: Zombie, now: number) {
    const b = this.site.breaches[q.pen], s = this.host.state, d = (q.x - b.x) * b.nx + (q.z - b.z) * b.nz, side = (q.x - b.x) * b.nz + (q.z - b.z) * b.nx;
    q.s = Z.RUN; q.speed = Math.max(1.6, q.rush); q.wx = b.x - b.nx * 0.95; q.wz = b.z - b.nz * 0.95;
    if (d < -1.45 || Math.abs(side) > 0.6) {
      // Those behind wait for their turn, and one that cannot get there comes in anew.
      const w = this.seen.get(q); if (!w || Math.hypot(w.x - q.x, w.z - q.z) > 1.2) this.seen.set(q, { x: q.x, z: q.z, at: now }); else if (now - w.at > 9000) { q.pen = this.other(q.pen); this.seen.delete(q); const o = this.site.breaches[q.pen]; q.x = o.x - o.nx * 3.5; q.z = o.z - o.nz * 3.5; q.y = this.host.world.map.height(q.x, q.z); q.s = Z.RISE; q.at = now + 1200; }
      return;
    }
    q.speed = 0; q.yaw = Math.atan2(-b.nx, -b.nz);
    if (s.boards[q.pen] > 0) {
      q.s = Z.POUND;
      if (now >= (this.tears.get(q.pen) ?? 0)) { if (this.tears.has(q.pen)) s.boards[q.pen]--; this.tears.set(q.pen, now + TEAR_MS * (0.8 + this.host.rng.next() * 0.4)); }
      return;
    }
    this.tears.delete(q.pen);
    // One at a time.
    if (!this.dead.all.some((o) => o !== q && o.pen === q.pen && o.s === Z.CLIMB)) q.s = Z.CLIMB;
  }
  private other(i: number) { const areas = this.areas(), list = this.site.breaches.map((b, k) => ({ b, k })).filter(({ b, k }) => k !== i && areas.has(b.region)); return list.length ? list[Math.floor(this.host.rng.next() * list.length)].k : i; }
  /** Over the sill and down on the other side. */
  climb(q: Zombie, now: number, dt: number) {
    const b = this.site.breaches[q.pen], v = Math.min(2.4, Math.max(1.2, q.rush)) * (now < q.slow ? 0.5 : 1), d = (q.x - b.x) * b.nx + (q.z - b.z) * b.nz, floor = this.host.world.map.height(b.x + b.nx, b.z + b.nz);
    q.yaw += wrapAngle(Math.atan2(-b.nx, -b.nz) - q.yaw) * Math.min(1, 9 * dt); q.speed = 0;
    // Up the wall first, then across, then down.
    if (d < -0.55 || q.y >= b.y - 0.05 || d > 0.3) { q.x += b.nx * v * dt * 0.7; q.z += b.nz * v * dt * 0.7; }
    q.x += (b.x + b.nx * d - q.x) * Math.abs(b.nz) * Math.min(1, 6 * dt); q.z += (b.z + b.nz * d - q.z) * Math.abs(b.nx) * Math.min(1, 6 * dt);
    q.y = d < 0.35 ? Math.min(b.y, q.y + 1.5 * dt) : Math.max(floor, q.y - 3.4 * dt);
    if (d > 0.95) { q.pen = -1; q.s = Z.RUN; q.y = Math.max(floor, q.y); q.nextThink = now; this.seen.delete(q); }
  }
  scream(q: Zombie, now: number) { for (const o of this.dead.all) if (o !== q && o.s !== Z.DEAD && Math.hypot(o.x - q.x, o.z - q.z) < 30) o.fury = now + FURY_MS; }
  bite(q: Zombie) { return waveBite(this.host.state.n) * (q.k === ZK.WARDEN ? 2 : 1); }

  // --- points ------------------------------------------------------------------------------------------------------
  pay(c: Combatant, n: number) { c.state.points = Math.min(4e9, c.state.points + n * (this.host.now() < this.host.state.double ? 2 : 1)); }
  /** How much a hit takes that would take `n` without machines and workbench. */
  power(c: Combatant | null, q: Zombie, n: number, gun: boolean) {
    const s = c?.inv.slots[c.inv.active];
    if (gun && c) n *= TUNED[Math.min(TUNED.length - 1, s?.up ?? 0)] * (hasPerk(c.state.perks, "hard") ? 1.5 : 1);
    return this.host.now() < this.host.state.onehit ? (q.k === ZK.WARDEN ? n * 3 : Math.max(n, q.hp)) : n;
  }
  /** Somebody hit one of them. */
  scored(c: Combatant, q: Zombie, killed: boolean, how: "body" | "head" | "knife") {
    this.pay(c, killed ? (how === "head" ? PAY.head : how === "knife" ? PAY.knife : PAY.kill) : PAY.hit);
    if (killed) { c.state.slain = Math.min(65535, c.state.slain + 1); this.left(q); }
  }
  /** What lies there after one of them was killed. */
  private left(q: Zombie) {
    if (q.k === ZK.WARDEN) { for (const c of this.host.crew()) this.pay(c, PAY.warden); this.drop("ammo", q.x, q.y, q.z); return; }
    if (q.pen >= 0 || this.boons >= BOONS_A_WAVE || this.host.rng.next() > LUCK) return;
    this.boons++;
    const gone = this.host.state.boards.some((n) => n < 2), list = BOON_IDS.filter((k) => k !== "boards" || gone);
    this.drop(list[Math.floor(this.host.rng.next() * list.length)], q.x, q.y, q.z);
  }
  drop(k: BoonId, x: number, y: number, z: number) { const b = new BoonState(); Object.assign(b, { k, x, y, z, until: this.host.now() + BOON_LIES_MS }); this.host.state.boons.set(String(++this.boonId), b); }
  private runBoons(now: number, up: Combatant[]) {
    const s = this.host.state;
    s.boons.forEach((b, id) => {
      if (now >= b.until) { s.boons.delete(id); return; }
      if (!up.some((c) => Math.hypot(c.move.x - b.x, c.move.z - b.z) < BOON_REACH && Math.abs(c.move.y - b.y) < 2)) return;
      s.boons.delete(id); this.grant(b.k as BoonId, now);
    });
  }
  private grant(k: BoonId, now: number) {
    const s = this.host.state;
    if (k === "double") s.double = now + BOON_LASTS_MS;
    else if (k === "onehit") s.onehit = now + BOON_LASTS_MS;
    else if (k === "boards") { for (let i = 0; i < s.boards.length; i++) if (s.boards[i] !== BOARDS) s.boards[i] = BOARDS; for (const c of this.host.crew()) this.pay(c, 200); }
    else if (k === "ammo") { for (const c of this.host.crew()) for (const q of c.inv.slots) if (q && isWeapon(q.w)) this.fill(c, q.w); }
    else for (const q of [...this.dead.all]) { if (q.s === Z.DEAD) continue; if (q.k === ZK.WARDEN) this.dead.hurt(q, q.hp * 0.25, null, now); else this.dead.hurt(q, q.hp + 1, null, now); }
    if (k === "blast") for (const c of this.host.crew()) this.pay(c, 400);
    this.host.tell(k);
  }

  // --- the shop ----------------------------------------------------------------------------------------------------
  private fill(c: Combatant, g: GunId) { const s = c.inv.slots.find((q) => q?.w === g), w = WEAPONS[g]; if (!s || !w.ammo) return; s.mag = w.mag; c.inv.ammo[w.ammo] = carryMax("waves", c.inv, w.ammo); c.invDirty = true; }
  private hand(c: Combatant, g: GunId) {
    const inv = c.inv, free = inv.slots.findIndex((q) => !q), at = (free >= 0 ? free : inv.active) as 0 | 1;
    c.cancelActions(); inv.slots[at] = { w: g, mag: WEAPONS[g].mag }; inv.active = at; this.fill(c, g);
    c.nextFire = Math.max(c.nextFire, this.host.now() + 300); c.publish();
  }
  private wallet(c: Combatant): Wallet {
    const s = this.host.state; return { points: c.state.points, perks: c.state.perks, power: s.power, inv: c.inv, armor: c.state.armor, helmet: c.state.helmet, id: c.state.id, alone: this.host.crew().length < 2, winds: c.winds, crate: { crate: s.crate, by: s.by, gun: s.gun, at: s.out }, now: this.host.now() };
  }
  buy(c: Combatant, i: number) {
    const st = this.site.stations[i], s = this.host.state, now = this.host.now(); if (!st || !atStation(c.move, st, 0.5)) return;
    const o = offerAt(st, i, this.wallet(c)); if (!o || o.why || c.state.points < o.price) return;
    c.state.points -= o.price; c.invDirty = true;
    if (st.k === "gun" && isWeapon(st.what)) { if (c.inv.slots.some((q) => q?.w === st.what)) this.fill(c, st.what); else this.hand(c, st.what); }
    else if (st.k === "perk") { const id = st.what as PerkId; c.state.perks |= PERKS[id].bit; if (id === "wind") c.winds++; }
    else if (st.k === "power") { s.power = true; this.host.power(); }
    else if (st.k === "bench") { const g = c.inv.slots[c.inv.active]!; c.cancelActions(); g.up = (g.up ?? 0) + 1; if (isWeapon(g.w)) this.fill(c, g.w); }
    else if (st.k === "gear") {
      if (st.what === "medkit") c.inv.medkits = Math.min(MAX_MEDKITS, c.inv.medkits + 1);
      else if (st.what === "frag") c.inv.frags = MAX_FRAGS; else if (st.what === "smoke") c.inv.smokes = MAX_SMOKES;
      else { c.state.vest = c.state.lid = 2; c.state.armor = ARMOR_VALUE.vest2; c.state.helmet = ARMOR_VALUE.helmet2; }
    } else if (s.by) { if (isWeapon(s.gun)) this.hand(c, s.gun); this.shut(); }
    else { s.by = c.state.id; s.gun = this.find(c); s.out = now + CRATE_ROLL_MS; this.given++; }
  }
  private find(c: Combatant): GunId {
    const list = CRATE_GUNS.filter(([g]) => !c.inv.slots.some((q) => q?.w === g)); let r = this.host.rng.next() * list.reduce((a, [, n]) => a + n, 0);
    return (list.find(([, n]) => (r -= n) < 0) ?? list[0])[0];
  }
  /** Closed again. After a few times it is somewhere else. */
  private shut() {
    const s = this.host.state; s.by = s.gun = ""; s.out = 0;
    if (this.given >= CRATE_USES && this.host.rng.next() < 0.5) { this.given = 0; s.crate = (s.crate + 1 + Math.floor(this.host.rng.next() * 3)) % 4; this.host.tell("crate"); }
  }
  private runCrate(now: number) { const s = this.host.state; if (s.by && now >= s.out + CRATE_HOLD_MS) this.shut(); }
  gate(c: Combatant, door: number) {
    const k = this.site.gates.findIndex((g) => g.door === door), g = this.site.gates[k], d = this.host.world.map.doors[door];
    if (!g || this.host.world.doors[door] === DOOR.GONE || c.state.points < g.price || Math.hypot(c.move.x - d.x, c.move.z - d.z) > STATION_REACH + 0.5) return;
    c.state.points -= g.price; this.host.openGate(door); this.flow.setOpen(k); this.aimed = 0;
  }
  /** Whether a board can be nailed on by somebody there. */
  loose(c: Combatant, i: number, slack = 0) {
    const b = this.site.breaches[i]; if (!b || !(this.host.state.boards[i] < BOARDS)) return false;
    return Math.hypot(c.move.x - b.x, c.move.z - b.z) < STATION_REACH + slack && (c.move.x - b.x) * b.nx + (c.move.z - b.z) * b.nz > 0;
  }
  nail(c: Combatant, i: number) { this.host.state.boards[i]++; if (c.nailed++ < BOARDS_PAID) this.pay(c, PAY.board); }
}
