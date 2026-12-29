import {
  BTN, FIRST_LOADOUT, LOOKS, MAIN_GUNS, MAX_HP, MODE, SIDEARMS, SLASH_MS, STAB_REACH, STEP_HEIGHT, THROW_SPEED, WEAPONS, Z, buttonOf, dayOf, getWorld, hasNight, heightOf, isAmmo, isWeapon, sees, shotOrigin, spareOf,
  type FireMsg, type GameMode, type InputTuple, type MapId, type MapSize, type ThrowMsg, type UseMsg, type WeaponDef, type World,
} from "@dropzone/shared";
import type { RoomState } from "../schemas/state";
import { wants as worth } from "../systems/loot";
import type { Combatant } from "../systems/player";
import type { Vehicle } from "../systems/vehicles";
import type { Cloud, Zombie } from "../systems/zombies";
import { drop, take, type Leg, type Paths, type Spot, type Ticket } from "./nav";

/** What a bot can do in a room. It is the same a player can ask for, and the room checks it the same way. */
export interface Room {
  state: RoomState;
  now(): number;
  world(): World;
  mode(): GameMode;
  foes(c: Combatant): Combatant[];
  mates(c: Combatant): Combatant[];
  clouds(): Cloud[];
  fire(c: Combatant, m: FireMsg): void;
  toss(c: Combatant, m: ThrowMsg): void;
  use(c: Combatant, m: UseMsg): void;
  swap(c: Combatant, slot: number): void;
  heal(c: Combatant): void;
  jump(c: Combatant): void;
  zombies(): readonly Zombie[];
  /** dead team mates that a tower could bring back */
  fallen(c: Combatant): Combatant[];
  vehicles(): Iterable<Vehicle>;
  /** what an air drop brought, which nobody picks up by walking over it */
  crated: ReadonlySet<string>;
}

/** Somebody a bot can shoot at: another player, or one of the dead. */
interface Foe { move: { x: number; y: number; z: number; vx: number; vz: number; stance: number; down?: boolean }; state: { alive: boolean; safe: boolean }; shotAt: number; dead?: Zombie }
class Walker implements Foe {
  shotAt = 0; move; state;
  constructor(public dead: Zombie) {
    this.move = { get x() { return dead.x; }, get y() { return dead.y; }, get z() { return dead.z; }, vx: 0, vz: 0, stance: 0 };
    this.state = { get alive() { return dead.s !== Z.DEAD; }, safe: false };
  }
}

const deg = Math.PI / 180;
/**
 * How good a bot is: milliseconds until it reacts, how far off it aims at first and once it has settled, how fast it turns (radians per
 * second), how far it sees, the pause between bursts, how often it throws a grenade, and how often it goes for the head.
 */
const SKILL = [
  { react: 850, wild: 9 * deg, calm: 3 * deg, turn: 3, far: 45, rest: 650, nade: 0.1, head: 0 },
  { react: 480, wild: 6 * deg, calm: 1.5 * deg, turn: 5, far: 70, rest: 380, nade: 0.35, head: 0.08 },
  { react: 260, wild: 3.5 * deg, calm: 0.75 * deg, turn: 8, far: 110, rest: 200, nade: 0.6, head: 0.25 },
];
/** Half of what a bot can see to the sides, and the distances at which it hears shots and running. */
const VIEW = 62 * deg, HEAR_SHOT = 45, HEAR_FAR = 90, HEAR_RUN = 11;
/** On an island: how near an item has to be to be noticed, the longest way searched step by step, and metres per second it counts on. */
const NOTICE = 45, STROLL = 28, PACE = 3.6;
/** Decisions per bot: one every so many milliseconds. Moving and aiming happen on every tick. */
const THINK_MS = 110;
const NAMES = ["Ash", "Birch", "Cobalt", "Dune", "Ember", "Flint", "Gale", "Hazel", "Iron", "Jade", "Kestrel", "Lark", "Moss", "Onyx", "Pike", "Quartz", "Rook", "Slate", "Tarn", "Wren"];

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const within = (v: number, m: number) => Math.max(-m, Math.min(m, v));
const pick = <T>(l: readonly T[]) => l[Math.floor(Math.random() * l.length)];
/** Metres a gun is good for, from where its owner stops walking closer to where they back off. */
const reach = (w: WeaponDef): [number, number] => (w.cls === "shotgun" ? [7, 2] : w.cls === "smg" ? [16, 5] : w.cls === "pistol" ? [16, 6] : w.cls === "sniper" || w.cls === "dmr" ? [70, 14] : w.cls === "melee" ? [1.4, 0] : [28, 7]);

/** Which gun of two is the better one to walk around with. */
const RANK: Record<string, number> = { smg: 4, shotgun: 3, dmr: 3, sniper: 2, pistol: 1 };

class Mind {
  seq = 0; shot = 0; owed = 0; nextThink = Math.random() * THINK_MS; alive = false;
  /** who it fights, since when it has seen them, and when it last did */
  foe: Foe | null = null; since = 0; seen = 0; clear = false;
  /** where somebody was last seen or heard */
  hint: (Spot & { t: number }) | null = null;
  way: Spot[] | null = null; step = 0; goal: Spot | null = null; wants = false; ask = 0;
  /** the rough course over an island and how far along it is, and a search that is not finished: what for */
  legs: Leg[] | null = null; leg = 0; ticket: (Ticket & { for: "walk" | "far" | "hop" | "end" }) | null = null; fails = 0;
  /** where it lands, what it wants to pick up, what it cannot get to, and the rooms it has been in */
  land: Spot | null = null; loot = ""; ban = new Set<string>(); been = new Set<number>(); scan = 0;
  /** it runs from the zone, or after somebody, or stumbles on in some direction to get free */
  run = false; tail = false; push = 0; pushUntil = 0; nextCut = 0;
  /** where it was a moment ago while it wanted to get on */
  mark = { x: 0, z: 0, t: 0 };
  /** way of walking while fighting, and where its aim is off to at the moment */
  side = 0; sideUntil = 0; ex = 0; ey = 0; tx = 0; ty = 0; drift = 0; head = false; burst = 0; restUntil = 0;
  stuck = 0; hop = 0; low = false; wait = 0;
  /** standing guard: which way it looks, and until when */
  gaze = 0; gazeUntil = 0;
  /** a grenade in the hand: where it is meant to land and when it flies */
  nade: (Spot & { at: number }) | null = null; nextNade = 0;
}

/**
 * The bots of one room. This file is only loaded once a host asks for bots, so rooms without them carry none of its weight.
 * A bot is a player without a browser: it hands the room the same buttons, shots and throws, and knows only what it saw or heard.
 */
export class Crew {
  private minds = new Map<Combatant, Mind>();
  private paths: Paths | null = null; private base: World | null = null;
  private walkers = new WeakMap<Zombie, Walker>();
  /** where each team jumps to, for the flight that began at `flown` */
  private drops = new Map<string, Spot>(); private flown = 0;
  /** share of its sight that is left in the dark */
  private sight = 1;

  constructor(private room: Room) {}

  /** Has the ways of the chosen map ready before the match starts. */
  prepare() {
    const s = this.room.state, w = getWorld(s.map as MapId, s.size as MapSize);
    if (w === this.base) return;
    this.close(); this.base = w; this.paths = take(w);
  }
  close() { if (this.base) drop(this.base); this.base = this.paths = null; this.minds.clear(); }

  /** A name nobody here has. It always says that this is a bot. */
  name(used: Set<string>) { return pick(NAMES.map((n) => `Bot ${n}`).filter((n) => !used.has(n))); }
  looks() { return { look: Math.floor(Math.random() * LOOKS), woman: Math.random() < 0.5 }; }
  /** Weapons for the modes that let players choose. */
  arm(c: Combatant) { c.kit = [pick(MAIN_GUNS.filter((g) => WEAPONS[g].cls !== "sniper" && WEAPONS[g].cls !== "dmr")) ?? FIRST_LOADOUT[0], pick(SIDEARMS)]; }

  /** Somebody fired: whoever is near enough knows roughly where. */
  heard(by: Combatant) {
    const now = this.room.now(), friends = this.room.mates(by);
    for (const [c, m] of this.minds) {
      if (c === by || !c.state.alive || m.clear || friends.includes(c)) continue;
      const d = Math.hypot(c.move.x - by.move.x, c.move.z - by.move.z);
      if (d < (this.room.mode().royale ? HEAR_FAR : HEAR_SHOT)) this.hint(m, by, now, d * 0.12);
    }
  }
  /** A bot was hit, and turns to where it came from. */
  felt(c: Combatant, by: Combatant) { const m = this.minds.get(c); if (m && !m.clear) { this.hint(m, by, this.room.now(), 2); if (!m.run) this.halt(m); } }
  private halt(m: Mind) { m.goal = m.way = m.legs = m.ticket = null; m.wants = false; }
  private hint(m: Mind, at: Foe, now: number, off: number) { m.hint = { x: at.move.x + (Math.random() - 0.5) * off * 2, y: at.move.y, z: at.move.z + (Math.random() - 0.5) * off * 2, t: now }; }

  /** Before the players of this tick are moved. */
  tick(bots: Combatant[], ms: number) {
    const now = this.room.now(), world = this.room.world(), skill = SKILL[this.room.state.skill] ?? SKILL[1];
    const s = this.room.state; this.sight = hasNight(s as any) ? 1 - 0.5 * dayOf(s, now).night : 1;
    this.paths?.work(2.5);
    if (this.minds.size > bots.length) for (const c of this.minds.keys()) if (!bots.includes(c)) this.minds.delete(c);
    for (const c of bots) {
      let m = this.minds.get(c); if (!m) this.minds.set(c, (m = new Mind()));
      if (!c.state.alive) { m.alive = false; continue; }
      if (!m.alive) { const seq = c.lastSeq; m = new Mind(); m.alive = true; m.seq = seq; m.nextNade = now + 2500 + Math.random() * 6000; m.nextThink = now + Math.random() * THINK_MS; this.minds.set(c, m); }
      if (now >= m.nextThink) { m.nextThink = now + THINK_MS; this.think(c, m, world, skill, now); }
      this.act(c, m, world, skill, now, ms);
    }
  }

  private think(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number) {
    const s = c.state, p = c.move, room = this.room, royale = room.mode().royale;
    if (p.mode !== MODE.GROUND) return;
    if (s.ride) { this.sit(c, m); return; }
    if (p.down) { m.foe = null; m.clear = false; m.nade = null; if (Math.random() < 0.03) room.use(c, { k: "help", id: "" }); return; }
    this.look(c, m, world, skill, now);
    const slot = c.inv.slots[c.inv.active], w = c.weapon, spare = w.ammo ? (slot?.own ?? c.inv.ammo[w.ammo]) : 0;
    // The other gun is out faster than a new magazine is in.
    if (w.ammo && !slot?.mag && (m.clear || !spare)) { const o = c.inv.slots[1 - c.inv.active]; if (o?.mag) room.swap(c, 1 - c.inv.active); }
    else if (royale) { if (!m.clear && !c.reloadUntil && this.rank(c, 1 - c.inv.active) > this.rank(c, c.inv.active)) room.swap(c, 1 - c.inv.active); }
    else if (!m.clear && c.inv.active === 1 && !c.reloadUntil && c.inv.slots[0] && (c.inv.slots[0].mag || c.inv.ammo[WEAPONS[c.inv.slots[0].w].ammo!])) room.swap(c, 0);
    if (w.ammo && slot && spare && (slot.mag === 0 || (!m.clear && now - m.seen > 1200 && slot.mag < w.mag * 0.6))) c.startReload(now);
    if (!m.clear && s.hp < MAX_HP * 0.6 && now - m.seen > 1500 && now - c.hurtAt > 1000 && c.inv.medkits) room.heal(c);

    // A team mate on the ground comes first, as long as nobody is shooting.
    const armed = !royale || this.rank(c, 0) > 0 || this.rank(c, 1) > 0, fights = m.clear && !!m.foe && armed;
    const down = fights ? undefined : room.mates(c).filter((q) => q.move.down && !q.state.help && this.far(c, q.move) < (royale ? 60 : 30)).sort((a, b) => this.far(c, a.move) - this.far(c, b.move))[0];
    if (c.busy) { this.halt(m); return; }
    if (down) {
      if (this.far(c, down.move) < 1.5) { this.halt(m); room.use(c, { k: "revive", id: down.state.id }); if (c.busy) return; }
      this.goTo(m, down.move, 1.5);
    } else if (fights) this.fight(c, m, now);
    else if (royale) this.roam(c, m, now, armed);
    else this.travel(c, m, now);
    this.route(c, m, now);
    if (!m.clear && !m.nade && m.hint && now >= m.nextNade && c.inv.frags) this.wind(c, m, world, skill, now);
  }

  /** Who is in sight, in front, not behind smoke and not low in the grass. */
  private look(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number) {
    const p = c.move, ey = p.y + heightOf(p.stance) - 0.2, clouds = this.room.clouds();
    let best: Foe | null = null, top = Infinity;
    const far = skill.far * this.sight, all: Foe[] = this.room.foes(c).filter((q) => q.move.mode === MODE.GROUND);
    for (const z of this.room.zombies()) if (z.s !== Z.DEAD && Math.hypot(z.x - p.x, z.z - p.z) < (z.target === c ? 40 : 16)) { let w = this.walkers.get(z); if (!w) this.walkers.set(z, (w = new Walker(z))); all.push(w); }
    for (const q of all) {
      const o = q.move, dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      if (q.state.safe || d > far) continue;
      const known = q === m.foe && now - m.seen < 1500;
      if (d > 3 && Math.abs(wrap(Math.atan2(-dx, -dz) - c.state.yaw)) > (known ? 2 : VIEW)) {
        // Behind it, but running this close is loud.
        if (d < HEAR_RUN && !m.clear && Math.hypot(o.vx, o.vz) > 5) this.hint(m, q, now, 1.5);
        continue;
      }
      if (d > (known ? 25 : 9) && !q.dead && now - q.shotAt > 700 && world.hidden(o, o.stance)) continue;
      const score = d * (known ? 0.6 : 1) + (o.down ? 60 : 0); if (score >= top) continue;
      const ty = o.y + heightOf(o.stance) * 0.62;
      if (clouds.some((k) => offLine(p.x, ey, p.z, o.x, ty, o.z, k) < k.r * 0.85)) continue;
      if (!sees(world, p.x, ey, p.z, o.x, ty, o.z, 0.35) && !sees(world, p.x, ey, p.z, o.x, o.y + heightOf(o.stance) - 0.15, o.z, 0.35)) continue;
      top = score; best = q;
    }
    m.clear = !!best;
    if (!best) { if (m.foe && now - m.seen > 6000) m.foe = null; return; }
    // Somebody new, or somebody lost for a while, has to be noticed first.
    if (best !== m.foe || now - m.seen > 1500) {
      m.since = now + skill.react * (0.8 + Math.random() * 0.5); m.head = Math.random() < skill.head;
      const a = Math.random() * Math.PI * 2; m.ex = Math.cos(a) * skill.wild; m.ey = Math.sin(a) * skill.wild * 0.5;
    }
    m.foe = best; m.seen = now; m.hint = { x: best.move.x, y: best.move.y, z: best.move.z, t: now };
  }

  private far(c: Combatant, b: { x: number; y: number; z: number }) { return Math.hypot(b.x - c.move.x, b.z - c.move.z) + Math.abs(b.y - c.move.y) * 2; }
  /** A new place to go to. The old way stays until there is a new one. */
  private goTo(m: Mind, to: Spot, slack: number) { if (m.goal && Math.hypot(m.goal.x - to.x, m.goal.z - to.z) < slack && Math.abs(m.goal.y - to.y) < 1.5) return; m.goal = { x: to.x, y: to.y, z: to.z }; m.wants = true; }

  private fight(c: Combatant, m: Mind, now: number) {
    const d = this.far(c, m.foe!.move), [most] = reach(c.weapon), h = this.room.state.hold;
    if (now >= m.sideUntil) { m.side = Math.random() < 0.25 ? 0 : Math.random() < 0.5 ? -1 : 1; m.sideUntil = now + 450 + Math.random() * 900; m.low = this.room.state.skill > 0 && d > 14 && Math.random() < 0.25; }
    // Points come from standing in the zone, so nobody leaves it for a fight.
    if (this.room.state.mode === "hold" && Math.hypot(c.move.x - h.x, c.move.z - h.z) > h.r * 0.8 && d > 12) { this.travel(c, m, now); return; }
    // Out of the zone comes before everything else.
    if (this.room.mode().royale && this.hurry(c, now)) { this.flee(c, m); return; }
    m.run = false;
    if (d > most && !m.foe!.dead) this.goTo(m, m.foe!.move, 3);
    else this.halt(m);
  }

  /** Nobody in sight: where to next. */
  private travel(c: Combatant, m: Mind, now: number) {
    const s = this.room.state, map = this.room.world().map, h = s.hold; m.low = false;
    if (s.mode === "hold") {
      const inside = Math.hypot(c.move.x - h.x, c.move.z - h.z) < h.r * 0.75;
      if (m.goal && Math.hypot(m.goal.x - h.x, m.goal.z - h.z) < h.r && !this.arrived(c, m)) return;
      // Inside it stands guard for a while, then takes another corner.
      if (inside && now < m.wait) return;
      const a = Math.random() * Math.PI * 2, r = Math.random() * h.r * 0.7;
      m.wait = now + 2000 + Math.random() * 4000; this.goTo(m, { x: h.x + Math.cos(a) * r, y: h.y, z: h.z + Math.sin(a) * r }, 0.5);
      return;
    }
    // Where only med kits heal, a wounded bot looks for one nearby.
    if (c.state.hp < MAX_HP * 0.55 && !c.inv.medkits && s.mode === "sniper") {
      let kit: Spot | null = null, near = 35; s.loot.forEach((l) => { if (l.kind === "medkit") { const d = this.far(c, l); if (d < near) { near = d; kit = l; } } });
      if (kit) { this.goTo(m, kit, 0.5); return; }
    }
    if (m.hint && now - m.hint.t < 9000) { if (this.far(c, m.hint) > 2.5) { this.goTo(m, m.hint, 4); return; } m.hint = null; }
    if (m.goal && !this.arrived(c, m)) return;
    // Otherwise it patrols. Most ways lead past the middle, where people meet.
    const spots: Spot[] = Math.random() < 0.6 ? (map.holds ?? []).map(([x, y, z]) => ({ x, y, z })) : (map.spawns ?? []);
    const list = spots.filter((q) => this.far(c, q) > 10); if (list.length) this.goTo(m, pick(list), 0.5);
  }
  private arrived(c: Combatant, m: Mind) { return !m.goal || Math.hypot(m.goal.x - c.move.x, m.goal.z - c.move.z) < 1.4; }

  /** Asks for the way to the goal and takes what a search has found. Over an island that is a rough course, with a way on foot at both ends. */
  private route(c: Combatant, m: Mind, now: number) {
    const paths = this.paths, t = m.ticket; if (!paths?.ready) return;
    const ask = (what: "walk" | "hop" | "end", to: Spot) => { m.ticket = Object.assign(paths.walk(c.move, to), { for: what }); };
    const course = () => { m.ticket = Object.assign(paths.travel(c.move, m.goal!, c.move.swim), { for: "far" as const }); };
    if (t) {
      if (!t.done) return;
      m.ticket = null;
      if (t.for === "far") {
        if (!t.legs) { this.fail(m, now); return; }
        m.legs = t.legs; m.leg = Math.min(1, t.legs.length - 1); m.way = null;
        if (!c.move.swim && this.far(c, t.legs[m.leg]) > 1.2) ask("hop", t.legs[m.leg]);
      } else if (t.way && t.there) { m.way = t.way; m.step = Math.min(1, t.way.length - 1); if (t.for !== "hop") m.legs = null; }
      else if (t.for === "walk" && paths.far && m.goal) course();
      else if (t.for !== "hop") this.fail(m, now);
      return;
    }
    if (m.wants && m.goal && now >= m.ask) {
      m.ask = now + 350 + Math.random() * 250; m.wants = false;
      if (paths.far && this.far(c, m.goal) > STROLL) course(); else ask("walk", m.goal);
    } else if (m.legs && m.leg >= m.legs.length && !m.way) { m.legs = null; if (m.goal && !this.arrived(c, m)) ask("end", m.goal); }
  }
  /** There is no way there. After a few of those it walks off in any direction, in case it stands on something. */
  private fail(m: Mind, now: number) {
    if (m.loot) m.ban.add(m.loot);
    this.halt(m); m.loot = ""; m.hint = null;
    if (++m.fails >= 3) { m.fails = 0; m.push = Math.random() * Math.PI * 2; m.pushUntil = now + 1800; }
  }

  // The royale

  /** How good the gun in a slot is, 0 for none and for one without rounds. */
  private rank(c: Combatant, i: number) { const s = c.inv.slots[i]; return s && s.mag + spareOf(c.inv, i) > 0 ? RANK[WEAPONS[s.w].cls] ?? 5 : 0; }
  /** Whether a place is inside the next circle. */
  private inNext(p: { x: number; z: number }) { const z = this.room.state.zone; return Math.hypot(p.x - z.nx, p.z - z.nz) <= z.nr; }
  /** Whether it is time to leave for the next circle. */
  private hurry(c: Combatant, now: number) {
    const z = this.room.state.zone, p = c.move, out = Math.hypot(p.x - z.nx, p.z - z.nz) - z.nr * 0.92;
    return Math.hypot(p.x - z.x, p.z - z.z) > z.r - 3 || (out > 0 && (z.shrinking || (z.until - now) / 1000 < out / PACE + 25));
  }
  private flee(c: Combatant, m: Mind) {
    const z = this.room.state.zone; m.run = true; m.loot = "";
    if (m.goal && this.inNext(m.goal) && !this.arrived(c, m)) return;
    const to = this.paths?.far?.spot(z.nx, z.nz, z.nr * 0.6); if (to) this.goTo(m, to, 0.5);
  }

  /** Nobody to shoot at on an island: out of the zone, to whoever needs help, after the team, and otherwise through houses for equipment. */
  private roam(c: Combatant, m: Mind, now: number, armed: boolean) {
    const s = this.room.state, map = this.room.world().map, inv = c.inv, mates = this.room.mates(c), far = this.paths?.far;
    m.low = false;
    if (this.hurry(c, now)) { this.flee(c, m); return; }
    if (m.run) { m.run = false; this.halt(m); }
    // The first bot of a team goes to a tower for whoever is dead.
    const first = !mates.some((q) => q.state.bot && !q.move.down && q.state.id < c.state.id);
    if (armed && first && s.towers.size && this.room.fallen(c).length) {
      let best = "", near = 500;
      s.towers.forEach((t, id) => { const d = Math.hypot(t.x - c.move.x, t.z - c.move.z); if (!t.until && d < near && this.inNext(t) && !m.ban.has(`t${id}`)) { near = d; best = id; } });
      if (best) {
        const b = buttonOf(s.towers.get(best)!), to = { x: b.x, y: b.y - 1.2, z: b.z + 0.7 };
        m.loot = `t${best}`; if (this.far(c, to) < 1.9) { this.room.use(c, { k: "recall", id: best }); this.halt(m); } else this.goTo(m, to, 0.5);
        return;
      }
    }
    // People lead. A team of bots stays around its first one.
    const people = mates.filter((q) => !q.state.bot && q.move.mode === MODE.GROUND).sort((a, b) => this.far(c, a.move) - this.far(c, b.move));
    const boss = people[0] ?? (first ? undefined : mates.filter((q) => q.state.bot && q.move.mode === MODE.GROUND).sort((a, b) => (a.state.id < b.state.id ? -1 : 1))[0]);
    if (boss) {
      const d = this.far(c, boss.move), leash = (people.length && armed ? 15 : armed ? 28 : 95) + c.state.slot * 1.5;
      if (boss.state.ride && people.length) {
        for (const v of this.room.vehicles()) if (v.id === boss.state.ride && v.seats().includes("") && Math.hypot(v.drive.vx, v.drive.vz) < 4 && d < 60) {
          if (d < 5.5) this.room.use(c, { k: "ride", id: v.id });
          if (c.state.ride) this.halt(m); else { m.loot = ""; this.goTo(m, boss.move, 1.5); }
          return;
        }
      }
      if (d > (m.tail ? leash * 0.6 : leash)) { m.tail = true; m.loot = ""; const a = c.state.slot * 2.4; this.goTo(m, { x: boss.move.x + Math.cos(a) * 3, y: boss.move.y, z: boss.move.z + Math.sin(a) * 3 }, 6); return; }
      if (m.tail) { m.tail = false; this.halt(m); }
    }
    if (armed && m.hint && now - m.hint.t < 9000) { if (this.far(c, m.hint) > 4) { m.loot = ""; this.goTo(m, m.hint, 5); return; } m.hint = null; }

    if (m.goal && !this.arrived(c, m) && (!m.loot || s.loot.has(m.loot))) return;
    // Standing on it did not help, so it lies behind something.
    if (m.loot && s.loot.has(m.loot)) m.ban.add(m.loot);
    if (m.loot) { m.loot = ""; this.halt(m); }
    // What a team mate is on the way to is left to them.
    const theirs = mates.flatMap((q) => { const o = this.minds.get(q); return o?.goal ? [o] : []; });
    if (now >= m.scan) {
      m.scan = now + 500; let id = "", near = NOTICE, at: Spot | null = null;
      s.loot.forEach((l, key) => {
        if (Math.abs(l.x - c.move.x) > NOTICE || Math.abs(l.z - c.move.z) > NOTICE || m.ban.has(key) || c.shun.has(key) || this.room.crated.has(key) || theirs.some((o) => o.loot === key)) return;
        const d = this.far(c, l) * (isWeapon(l.kind) ? (armed ? 0.8 : 0.3) : isAmmo(l.kind) ? 0.6 : l.kind === "medkit" || l.kind.startsWith("vest") || l.kind.startsWith("helmet") ? 0.7 : 1.3);
        // What lies beside a person of the team is theirs.
        if (d >= near || !worth(s.mode, c, l, s.zombies) || !this.inNext(l) || people.some((q) => Math.hypot(q.move.x - l.x, q.move.z - l.z) < 7)) return;
        near = d; id = key; at = { x: l.x, y: l.y, z: l.z };
      });
      if (at) { m.loot = id; this.goTo(m, at, 0.2); return; }
    } else if (!m.goal && now < m.scan) return;
    const gun = inv.slots.some((g, i) => g && spareOf(inv, i) + g.mag > 70), full = gun && inv.medkits > 1 && c.state.armor > 0 && c.state.helmet > 0;
    if (!full && s.zone.stage < 3) {
      let best = -1, near = boss && armed ? 40 : boss ? 110 : 260;
      map.lootSpots.forEach((q, i) => { const d = this.far(c, q); if (d < 6) m.been.add(i); if (d < near && !m.been.has(i) && this.inNext(q) && !theirs.some((o) => Math.hypot(o.goal!.x - q.x, o.goal!.z - q.z) < 7)) { near = d; best = i; } });
      if (best >= 0) { m.been.add(best); this.goTo(m, map.lootSpots[best], 0.2); return; }
    }
    // Well equipped, it waits a little, listens, and moves on.
    if (now < m.wait) return;
    m.wait = now + 5000 + Math.random() * 9000;
    const z = s.zone, to = boss ? far?.spot(boss.move.x, boss.move.z, 14) : z.nr < 160 ? far?.spot(z.nx, z.nz, z.nr * 0.75) : far?.spot(c.move.x, c.move.z, 130);
    if (to && this.inNext(to)) this.goTo(m, to, 0.5);
  }

  /** In a vehicle. A bot only rides along, and gets out when nobody it knows is at the wheel. */
  private sit(c: Combatant, m: Mind) {
    this.halt(m); m.clear = false;
    for (const v of this.room.vehicles()) if (v.id === c.state.ride) { const by = v.seats()[0]; if (c.state.seat !== 0 && this.room.mates(c).some((q) => q.state.id === by && !q.state.bot)) return; }
    this.room.use(c, { k: "ride", id: "" });
  }

  /** In the plane. Bots of a person's team leave right after them, and every other team has a place of its own to land at. */
  private board(c: Combatant, m: Mind) {
    const f = this.room.state.flight, now = this.room.now(), far = this.paths?.far;
    if (c.state.lead && c.state.lead !== c.state.id) return;
    const boss = this.room.mates(c).find((q) => !q.state.bot && q.state.connected);
    if (boss) { if (boss.move.mode !== MODE.PLANE) this.room.jump(c); return; }
    if (this.flown !== f.from) { this.flown = f.from; this.drops.clear(); }
    const map = this.room.world().map, dx = f.bx - f.ax, dz = f.bz - f.az, l = Math.hypot(dx, dz), along = (q: { x: number; z: number }) => ((q.x - f.ax) * dx + (q.z - f.az) * dz) / l;
    const key = this.room.mode().teams ? `t${c.state.team}` : c.state.id; let to = this.drops.get(key);
    if (!to) {
      const wide = map.radius > 600 ? 220 : 130, off = (q: { x: number; z: number }) => Math.abs((q.x - f.ax) * dz - (q.z - f.az) * dx) / l;
      const all = [...map.pois, ...map.sites].filter((q) => off(q) < wide && along(q) > 60 && along(q) < l - 20), free = all.filter((q) => [...this.drops.values()].every((o) => Math.hypot(o.x - q.x, o.z - q.z) > 70)), q = pick(free.length ? free : all) ?? { x: (f.ax + f.bx) / 2, z: (f.az + f.bz) / 2 };
      to = { x: q.x, y: 0, z: q.z }; this.drops.set(key, to);
    }
    if (!m.land && far && this.paths!.ready) m.land = far.spot(to.x, to.z, 22);
    if (((now - f.from) / f.ms) * l < along(to) - (map.radius > 600 ? 110 : 60)) return;
    m.land ??= to; this.room.jump(c);
  }
  /** Under way to the ground: towards the place to land, or whoever leads. */
  private glide(c: Combatant, m: Mind, dt: number) {
    const p = c.move, s = c.state, boss = this.room.mates(c).find((q) => !q.state.bot && q.move.mode !== MODE.PLANE) ?? (m.land ? undefined : this.room.mates(c).find((q) => q.move.mode === MODE.GROUND)), a = s.slot * 2.4;
    const to = boss ? { x: boss.move.x + Math.cos(a) * 9, z: boss.move.z + Math.sin(a) * 9 } : m.land;
    if (!to) { this.send(c, m, 0, s.yaw, 0, dt * 1000); return; }
    const yaw = wrap(s.yaw + within(wrap(Math.atan2(-(to.x - p.x), -(to.z - p.z)) - s.yaw), 4 * dt));
    this.send(c, m, Math.hypot(to.x - p.x, to.z - p.z) > 2.5 ? BTN.FWD : 0, yaw, -0.4, dt * 1000);
  }
  /** Whether there is level ground one step further. */
  private open(p: Spot, to: Spot, world: World) {
    if (!this.paths?.far) return !!this.paths?.ready && this.paths.nav.straight(p, to);
    const g = world.groundAt(to.x, to.z, p.y + STEP_HEIGHT, 0.12); return Math.abs(g - p.y) < 0.6 && world.clear(to.x, to.z, 0.36, g + STEP_HEIGHT + 0.01, g + 1.6);
  }

  /** Takes a grenade out for somebody who is behind something, and turns towards them. */
  private wind(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number) {
    const h = m.hint!, d = Math.hypot(h.x - c.move.x, h.z - c.move.z);
    if (d < 13 || d > 28 || now - h.t < 600 || now - h.t > 5000) return;
    m.nextNade = now + 4000 + Math.random() * 6000;
    if (Math.random() > skill.nade) return;
    if (this.room.mates(c).some((q) => Math.hypot(q.move.x - h.x, q.move.z - h.z) < 9)) return;
    const y = c.move.y + 1.5, l = Math.hypot(d, d), open = world.raycast(c.move.x, y, c.move.z, (h.x - c.move.x) / l, d / l, (h.z - c.move.z) / l, 7);
    if (open < 7) return;
    m.nade = { x: h.x, y: h.y, z: h.z, at: now + 750 }; c.cancelActions(); c.state.held = "frag"; c.state.cook = true;
  }

  /** The hands and feet, on every tick. */
  private act(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number, ms: number) {
    const p = c.move, s = c.state, dt = ms / 1000;
    let bt = 0, go: number | null = null, yaw = s.yaw, pitch = s.pitch, turn = skill.turn, want = s.yaw, tilt = 0;
    if (p.mode === MODE.PLANE) { this.board(c, m); return; }
    if (s.tow || s.ride) return;
    if (p.mode !== MODE.GROUND) { this.glide(c, m, dt); return; }
    const still = p.down || !!c.busy;
    // Along the way: to the furthest of the next places it can walk to straight.
    if (!still && m.way) {
      while (m.step < m.way.length - 1 && Math.hypot(m.way[m.step].x - p.x, m.way[m.step].z - p.z) < 0.45) m.step++;
      for (let k = Math.min(m.way.length - 1, m.step + 7); k > m.step; k--) if (this.paths!.nav.straight(p, m.way[k])) { m.step = k; break; }
      const t = m.way[m.step];
      if (m.step >= m.way.length - 1 && Math.hypot(t.x - p.x, t.z - p.z) < 0.5) m.way = null; else go = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    } else if (!still && m.legs && m.ticket?.for !== "hop") {
      while (m.leg < m.legs.length && Math.hypot(m.legs[m.leg].x - p.x, m.legs[m.leg].z - p.z) < (m.legs[m.leg].wet ? 2.5 : 1.1)) m.leg++;
      const t = m.legs[m.leg]; if (t) go = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    }
    if (!still && now < m.pushUntil) go = m.push;
    const foe = m.foe && m.foe.state.alive && m.clear && !still && !p.swim ? m.foe : null;
    // The dead that come too close get the knife.
    if (foe?.dead && now >= m.nextCut && (!c.weapon.ammo || !c.inv.slots[c.inv.active]?.mag || c.reloadUntil) && Math.hypot(foe.move.x - p.x, foe.move.z - p.z) < STAB_REACH + 0.3) { m.nextCut = now + SLASH_MS + 40; this.room.use(c, { k: "slash", id: String(foe.dead.id) }); }
    if (m.nade && !still) {
      want = Math.atan2(-(m.nade.x - p.x), -(m.nade.z - p.z)); tilt = 0.55; turn = Math.max(turn, 5); go = null;
      if (now >= m.nade.at) {
        // At this angle the distance alone decides how hard it has to be thrown.
        const d = Math.hypot(m.nade.x - p.x, m.nade.z - p.z), v = Math.sqrt((Math.max(6, d - 2) * 14) / Math.sin(2 * (tilt + 0.2)));
        this.room.toss(c, { k: "frag", yaw: want, pitch: tilt, p: (v - THROW_SPEED[0]) / (THROW_SPEED[1] - THROW_SPEED[0]) });
        s.held = ""; s.cook = false; m.nade = null; m.goal = null;
      }
    } else if (foe && now >= m.since - skill.react * 0.5) {
      const w = c.weapon, o = foe.move, tall = heightOf(o.stance), ty = o.y + (m.head ? tall - 0.16 : tall * (o.stance > 1.5 ? 0.5 : 0.66)), from = shotOrigin(p, yaw);
      const dx = o.x - from[0], dy = ty - from[1], dz = o.z - from[2], flat = Math.hypot(dx, dz) || 0.01;
      // The aim settles while the opponent stays in sight, and is never perfectly still.
      const calm = skill.calm * (1 + Math.min(1.2, Math.hypot(o.vx, o.vz) * 0.16)), k = Math.min(1, dt * 2.6);
      if (now >= m.drift) { m.drift = now + 260 + Math.random() * 300; const a = Math.random() * Math.PI * 2; m.tx = Math.cos(a) * calm; m.ty = Math.sin(a) * calm * 0.6; }
      m.ex += (m.tx - m.ex) * k; m.ey += (m.ty - m.ey) * k;
      const ax = Math.atan2(-dx, -dz), ay = Math.atan2(dy, flat);
      want = ax + m.ex; tilt = ay + m.ey; turn *= 1.6;
      if (flat > 7 && w.ammo) bt |= BTN.AIM;
      if (m.low) bt |= BTN.CROUCH;
      if (go === null) {
        const a = flat < reach(w)[1] ? ax + Math.PI + m.side * 0.7 : m.side ? ax - (Math.PI / 2) * m.side : null;
        // Never over an edge or into a wall.
        if (a !== null && !m.low) { const to = { x: p.x - Math.sin(a) * 1.1, y: p.y, z: p.z - Math.cos(a) * 1.1 }; if (this.open(p, to, world)) go = a; else m.sideUntil = 0; }
      }
      const off = Math.hypot(wrap(ax - yaw) * Math.cos(ay), ay - pitch), near = flat < (w.ammo ? w.range * 0.6 : 1.9), slot = c.inv.slots[c.inv.active];
      if (now >= m.since && near && off < Math.max(0.09, 0.8 / flat) && now >= m.restUntil && (!w.ammo || slot?.mag) && now >= c.nextFire) {
        const f = Math.cos(pitch);
        this.room.fire(c, { s: ++m.shot, yaw, pitch, d: [-Math.sin(yaw) * f, Math.sin(pitch), -Math.cos(yaw) * f], t: now });
        // Short bursts at a distance, and single shots with a pause for the finger.
        if (!w.auto) m.restUntil = now + w.interval + 60 + Math.random() * skill.rest * 0.5;
        else if (++m.burst >= (flat < 9 ? 14 : 5 + Math.random() * 4)) { m.burst = 0; m.restUntil = now + skill.rest * (0.6 + Math.random() * 0.8); }
      }
    } else if (!still) {
      if (m.hint && now - m.hint.t < 2500) { want = Math.atan2(-(m.hint.x - p.x), -(m.hint.z - p.z)); tilt = 0; }
      else if (go !== null) want = go;
      // Standing guard, it looks around.
      else { if (now >= m.gazeUntil) { m.gazeUntil = now + 900 + Math.random() * 1500; m.gaze = s.yaw + (Math.random() - 0.5) * 3.5; } want = m.gaze; turn *= 0.35; }
    }
    // The view turns no faster than an arm does.
    yaw = wrap(yaw + within(wrap(want - yaw), turn * dt)); pitch += within(tilt - pitch, turn * 0.7 * dt);

    if (go !== null) {
      // One of the eight ways the keys go that comes closest.
      const e = Math.round(wrap(go - yaw) / (Math.PI / 4));
      bt |= [BTN.BACK, BTN.BACK | BTN.RIGHT, BTN.RIGHT, BTN.FWD | BTN.RIGHT, BTN.FWD, BTN.FWD | BTN.LEFT, BTN.LEFT, BTN.BACK | BTN.LEFT, BTN.BACK][e + 4];
      if (!foe && !c.healUntil && bt & BTN.FWD) bt |= BTN.SPRINT;
      // Held up: a hop gets it over most things, and after a while it looks for another way.
      m.stuck = Math.hypot(p.vx, p.vz) < 0.7 && !p.vault ? m.stuck + ms : Math.max(0, m.stuck - ms * 2);
      if (m.stuck > 350 && now >= m.hop) { m.hop = now + 500; bt |= BTN.JUMP; }
      // Hopping on the spot is no progress either.
      if (this.paths?.far && now - m.mark.t > 2000) {
        const got = Math.hypot(p.x - m.mark.x, p.z - m.mark.z); if (now - m.mark.t < 2600 && got < 1.2 && !foe && !c.healUntil) m.stuck = 9999; else if (got > 6) m.fails = 0;
        m.mark = { x: p.x, z: p.z, t: now };
      }
      if (m.stuck > 1400) {
        m.stuck = 0; m.pushUntil = 0;
        // On an island it first tries another way to the same place.
        if (this.paths?.far) { const t = m.way?.[m.step]; if (t) this.paths.nav.avoid(t); else this.paths.far.avoid(m.legs?.[m.leg] ?? p); if (m.goal && m.fails < 2) { m.fails++; m.way = m.legs = m.ticket = null; m.wants = true; } else this.fail(m, now); }
        else { this.halt(m); m.hint = null; }
      }
    } else m.stuck = 0;

    // A bank is climbed with a jump.
    if (p.swim && m.legs && !m.legs[m.leg]?.wet) bt |= BTN.JUMP;
    this.send(c, m, bt, yaw, pitch, ms);
  }

  /** The buttons of this tick, as a browser would send them. */
  private send(c: Combatant, m: Mind, bt: number, yaw: number, pitch: number, ms: number) {
    m.owed = Math.min(12, m.owed + (ms * 60) / 1000);
    const list: InputTuple[] = [];
    for (; m.owed >= 1; m.owed--) list.push([++m.seq, bt, yaw, pitch]);
    if (list.length) c.enqueue(list);
  }
}

/** How near the line between two points passes to the middle of a cloud. */
function offLine(ax: number, ay: number, az: number, bx: number, by: number, bz: number, k: Cloud) {
  const dx = bx - ax, dy = by - ay, dz = bz - az, t = Math.max(0, Math.min(1, ((k.x - ax) * dx + (k.y - ay) * dy + (k.z - az) * dz) / (dx * dx + dy * dy + dz * dz || 1)));
  return Math.hypot(ax + dx * t - k.x, ay + dy * t - k.y, az + dz * t - k.z);
}
