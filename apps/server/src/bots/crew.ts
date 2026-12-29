import {
  BTN, FIRST_LOADOUT, FLAG, LOOKS, MAIN_GUNS, MAX_HP, MODE, SIDEARMS, SLASH_MS, STAB_REACH, STEP_HEIGHT, THROW_SPEED, WEAPONS, Z, buttonOf, dayOf, getWorld, hasNight, heightOf, isAmmo, isWeapon, recoilOf, sees, shotOrigin, spareOf,
  type FireMsg, type GameMode, type InputTuple, type MapId, type MapSize, type ThrowMsg, type UseMsg, type WeaponDef, type World,
} from "@dropzone/shared";
import type { RoomState } from "../schemas/state";
import { wants as worth } from "../systems/loot";
import type { Combatant } from "../systems/player";
import type { Vehicle } from "../systems/vehicles";
import type { Cloud, Zombie } from "../systems/zombies";
import { Aim } from "./aim";
import { drop, take, type Leg, type Paths, type Rung, type Spot, type Stop, type Ticket } from "./nav";
import { Manner, Track, type Guess } from "./sense";
import { choose, type Place, type Threat } from "./spots";
import { view } from "./leaves";
import { suits, watch, worthIt, type Post } from "./tactics";

/** What a bot can do in a room. It is the same a player can ask for, and the room checks it the same way. */
export interface Room {
  state: RoomState;
  now(): number;
  world(): World;
  mode(): GameMode;
  all(): Iterable<Combatant>;
  clouds(): Cloud[];
  fire(c: Combatant, m: FireMsg): void;
  toss(c: Combatant, m: ThrowMsg): void;
  use(c: Combatant, m: UseMsg): void;
  swap(c: Combatant, slot: number): void;
  trade(c: Combatant, id: string, slot: 0 | 1): boolean;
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
 * How good a bot is: milliseconds until it reacts, how fast it turns at most (radians per second), what its
 * hand is like (see `Hand`), how far it sees, the pause between bursts, how often it throws a grenade, how often it goes for the head, and how far off its
 * judgement of a place is. `wit` is how much it makes of what experienced players do: keep watch from a good place, wait for the better shot,
 * throw smoke, use the fights of others, and leave for the next circle in time.
 */
export const SKILL = [
  { react: 850, calm: 1.7 * deg, turn: 3, far: 45, lag: 290, lead: 0.6, miss: 0.2, slow: 1.5, hold: 0.35, rest: 650, nade: 0.1, head: 0, blur: 0.9, wit: 0.15 },
  { react: 480, calm: 1 * deg, turn: 5, far: 70, lag: 225, lead: 0.78, miss: 0.14, slow: 1.2, hold: 0.55, rest: 380, nade: 0.35, head: 0.05, blur: 0.4, wit: 0.6 },
  { react: 260, calm: 0.6 * deg, turn: 8, far: 110, lag: 175, lead: 0.9, miss: 0.1, slow: 1, hold: 0.75, rest: 200, nade: 0.6, head: 0.14, blur: 0.15, wit: 1 },
];
/** Half of what a bot can see to the sides, and the distances at which it hears shots, running and walking. Nobody hears a crouched step. */
const VIEW = 62 * deg, HEAR_SHOT = 45, HEAR_FAR = 90, HEAR_RUN = 18, HEAR_WALK = 7;
/** On an island: how near an item has to be to be noticed, the longest way searched step by step, and metres per second it counts on. */
const NOTICE = 45, STROLL = 28, PACE = 3.6;
/** Decisions per bot: one every so many milliseconds. Moving and aiming happen on every tick. */
const THINK_MS = 110;
const NAMES = ["Ash", "Birch", "Cobalt", "Dune", "Ember", "Flint", "Gale", "Hazel", "Iron", "Jade", "Kestrel", "Lark", "Moss", "Onyx", "Pike", "Quartz", "Rook", "Slate", "Tarn", "Wren",
  "Alder", "Basalt", "Cedar", "Delta", "Echo", "Falcon", "Granite", "Heron", "Indigo", "Juniper", "Krill", "Lynx", "Marlin", "Nettle", "Ochre", "Pine", "Quill", "Raven", "Sable", "Thorn",
  "Umber", "Viper", "Willow", "Yarrow", "Zephyr", "Badger", "Copper", "Drift", "Elm", "Finch", "Gravel", "Hawk", "Ivy", "Kite", "Lichen", "Maple", "Nova", "Otter", "Puma", "Reed"];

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
  /** its nature: how bold it is, and for how long it keeps looking for somebody */
  brave = Math.random(); patience = 25000 + Math.random() * 35000;
  /** how much it likes to wait for others to come, and how many seconds before it has to it leaves for the next circle */
  guile = Math.random(); early = Math.random() * 90;
  /** where it keeps watch and until when, the best place found so far while it looks for one, and how many more it looks at */
  post: Post | null = null; postUntil = 0; scout: Post | null = null; scouts = 0; nextPost = 0;
  /** it has somebody in its sights who does not know, since when, and whether it holds its fire for a better moment */
  aimed = 0; hold = false; range = 0;
  /** the ladder it is on or walks up to, and since when */
  rung: Rung | null = null; rungAt = 0;
  /** since when it climbs through a window or over a wall */
  leapAt = 0;
  /** what it is after, and since when */
  after = ""; afterAt = 0;
  /** until when it takes care of somebody who shoots at it from out of sight, who that is, and when it has understood that */
  pinned = 0; by: Combatant | null = null; duckAt = 0;
  /** shots from the place it is in, and how well it sees whom it fights */
  fired = 0; clean = 1;
  /** the opponent out of sight it thinks about, the guess it is on the way to, and one it no longer cares for since that sign of them */
  track: Track | null = null; peer: Guess | null = null; bored: Track | null = null; boredOf = 0;
  /** the place it holds, until when that is good enough, and whether it is up to shoot there or down */
  nest: Place | null = null; nestUntil = 0; up = true; upUntil = 0; nestAt = 0;
  /** needs a moment without being shot at (0..1), and runs for it without looking back */
  need = 0; dash = false;
  /** goes along with a person who does not want to be noticed: how much, and whether it holds its fire */
  sly = 0; mute = false;
  /** 0 may run, 1 walks, 2 creeps */
  quiet = 0; face: number | null = null;
  way: Stop[] | null = null; step = 0; goal: Spot | null = null; wants = false; ask = 0;
  /** the rough course over an island and how far along it is, and a search that is not finished: what for */
  legs: Leg[] | null = null; leg = 0; ticket: (Ticket & { for: "walk" | "far" | "hop" | "end" }) | null = null; fails = 0;
  /** where it lands, what it wants to pick up, what it cannot get to, and the rooms it has been in */
  land: Spot | null = null; loot = ""; ban = new Set<string>(); been = new Set<number>(); scan = 0;
  /** it runs from the zone, or after somebody, or stumbles on in some direction to get free */
  run = false; tail = false; push = 0; pushUntil = 0; nextCut = 0;
  /** where it was a moment ago while it wanted to get on */
  mark = { x: 0, z: 0, t: 0 };
  /** way of walking while fighting, and where its aim is off to at the moment */
  side = 0; sideUntil = 0; aim = new Aim(); felt = 0; head = false; over = false; burst = 0; restUntil = 0;
  stuck = 0; hop = 0; low = false; wait = 0;
  /** standing guard: which way it looks, and until when */
  gaze = 0; gazeUntil = 0;
  /** a grenade in the hand: where it is meant to land and when it flies */
  nade: (Spot & { at: number; k: "frag" | "smoke" }) | null = null; nextNade = 0; nextSmoke = 0;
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
  /** what each side knows about its opponents, and how the people with bots in their team are moving */
  private sides = new Map<string, Map<Combatant, Track>>(); private manners = new Map<Combatant, Manner>(); private nextDrift = 0;
  /** one bot weighs places per tick at most */
  private weighed = false;

  /** everybody who is alive, sorted once per tick instead of once per question */
  private living: Combatant[] = []; private teams = new Map<number, Combatant[]>();

  constructor(private room: Room) {}

  private count() {
    this.living.length = 0; this.teams.clear();
    for (const c of this.room.all()) if (c.state.alive) { this.living.push(c); const l = this.teams.get(c.state.team); if (l) l.push(c); else this.teams.set(c.state.team, [c]); }
  }
  private mates(c: Combatant) { return this.room.mode().teams ? (this.teams.get(c.state.team) ?? []).filter((q) => q !== c && q.state.alive) : []; }
  private foes(c: Combatant) { const t = this.room.mode().teams; return this.living.filter((q) => q !== c && q.state.alive && !(t && q.state.team === c.state.team)); }
  private get wit() { return (SKILL[this.room.state.skill] ?? SKILL[1]).wit; }

  /** Has the ways of the chosen map ready before the match starts. */
  prepare() {
    const s = this.room.state, w = getWorld(s.map as MapId, s.size as MapSize);
    if (w === this.base) return;
    this.close(); this.base = w; this.paths = take(w);
  }
  close() { if (this.base) drop(this.base); this.base = this.paths = null; this.minds.clear(); this.sides.clear(); this.manners.clear(); }

  /** A name nobody here has. It always says that this is a bot. */
  name(used: Set<string>) { return pick(NAMES.map((n) => `Bot ${n}`).filter((n) => !used.has(n))); }
  looks() { return { look: Math.floor(Math.random() * LOOKS), woman: Math.random() < 0.5 }; }
  /** Weapons for the modes that let players choose. */
  arm(c: Combatant) { c.kit = [pick(MAIN_GUNS.filter((g) => WEAPONS[g].cls !== "sniper" && WEAPONS[g].cls !== "dmr")) ?? FIRST_LOADOUT[0], pick(SIDEARMS)]; }

  /** Somebody fired along `dir`, for `len` metres: whoever is near enough knows roughly where, and so does whoever the bullet goes past. */
  heard(by: Combatant, from: readonly number[], dir: readonly number[], len: number) {
    const now = this.room.now(), friends = this.mates(by), cls = by.weapon.cls, loud = this.room.mode().royale ? (cls === "sniper" ? 230 : cls === "dmr" ? 150 : HEAR_FAR) : HEAR_SHOT;
    for (const [c, m] of this.minds) {
      if (c === by || !c.state.alive || friends.includes(c)) continue;
      const p = c.move, d = Math.hypot(p.x - by.move.x, p.z - by.move.z);
      if (d < loud) this.knows(c, by).sign(by.move, d * 0.12, now);
      // The crack of a bullet close by says that it was meant for them, and from which side it came.
      const x = p.x - from[0], y = p.y + 1 - from[1], z = p.z - from[2], t = Math.min(len, x * dir[0] + y * dir[1] + z * dir[2]);
      if (d > 14 && t > 0 && Math.hypot(x - dir[0] * t, y - dir[1] * t, z - dir[2] * t) < 4.5) this.struck(c, m, by, now);
    }
  }
  /** Under fire from somebody. If it cannot see them it looks for shelter before anything else, and team mates close by do too. */
  private struck(c: Combatant, m: Mind, by: Combatant, now: number) {
    if (m.clear && m.foe === by) return;
    // The direction of a crack is easy to tell, how far away it was is not.
    const skill = SKILL[this.room.state.skill] ?? SKILL[1], k = 1 + (Math.random() - 0.5) * 0.24, b = by.move;
    this.knows(c, by).sign({ x: c.move.x + (b.x - c.move.x) * k, y: b.y, z: c.move.z + (b.z - c.move.z) * k }, 1 + this.far(c, b) * (0.045 - 0.025 * skill.wit), now);
    const fresh = now >= m.pinned, d = this.far(c, by.move);
    m.pinned = now + 5000 + 6000 * skill.wit; m.by = by;
    if (!fresh) return;
    m.duckAt = now + skill.react * 0.6; m.nestUntil = 0; if (!m.run && !m.nest) this.halt(m);
    if (d > 40) for (const q of this.mates(c)) { const o = this.minds.get(q); if (o && !o.clear && now >= o.pinned && this.far(c, q.move) < 30 && Math.random() < skill.wit) { o.pinned = now + 3000 + 4000 * skill.wit; o.by = by; o.duckAt = now + skill.react * 1.5; o.nestUntil = 0; } }
  }
  /** A bot was hit, and turns to where it came from. */
  felt(c: Combatant, by: Combatant) {
    const m = this.minds.get(c), now = this.room.now(); if (!m) return;
    this.struck(c, m, by, now);
    // What it stands behind does not help, or it was up for too long.
    if (m.nest) { if (m.nest.cover) { m.up = false; m.upUntil = now + 700 + Math.random() * 900; } else m.nestUntil = 0; } else m.nestUntil = 0;
  }
  /** What the side of a bot knows about somebody. */
  private knows(c: Combatant, who: Combatant) { const l = this.side(c); let t = l.get(who); if (!t) l.set(who, (t = new Track(who))); return t; }
  private side(c: Combatant) { const k = this.room.mode().teams ? `t${c.state.team}` : c.state.id; let l = this.sides.get(k); if (!l) this.sides.set(k, (l = new Map())); return l; }
  private halt(m: Mind) { m.goal = m.way = m.legs = m.ticket = null; m.wants = false; }

  /** Before the players of this tick are moved. */
  tick(bots: Combatant[], ms: number) {
    const now = this.room.now(), world = this.room.world(), skill = SKILL[this.room.state.skill] ?? SKILL[1];
    const s = this.room.state; this.sight = hasNight(s as any) ? 1 - 0.5 * dayOf(s, now).night : 1;
    this.paths?.work(2.5); this.weighed = false; this.count();
    this.remember(bots, now, ms);
    if (this.minds.size > bots.length) for (const c of this.minds.keys()) if (!bots.includes(c)) this.minds.delete(c);
    for (const c of bots) {
      let m = this.minds.get(c); if (!m) this.minds.set(c, (m = new Mind()));
      if (!c.state.alive) { m.alive = false; continue; }
      if (!m.alive) { const seq = c.lastSeq; m = new Mind(); m.alive = true; m.seq = seq; m.nextNade = now + 2500 + Math.random() * 6000; m.nextThink = now + Math.random() * THINK_MS; this.minds.set(c, m); }
      if (now >= m.nextThink) { m.nextThink = now + THINK_MS; this.think(c, m, world, skill, now); }
      this.act(c, m, world, skill, now, ms);
    }
  }

  /** Moves on what every side knows, and reads how the people in teams with bots behave. */
  private remember(bots: Combatant[], now: number, ms: number) {
    const w = this.paths?.nav.w, dt = now - this.nextDrift + 200, due = now >= this.nextDrift; if (due) this.nextDrift = now + 200;
    for (const [k, l] of this.sides) { for (const [who, t] of l) { if (due && w) t.drift(w, now, Math.min(0.4, dt / 1000)); if (!who.state.alive || t.over) l.delete(who); } if (!l.size) this.sides.delete(k); }
    if (!this.room.mode().teams) return;
    const world = this.room.world();
    for (const c of bots) if (c.state.alive) for (const q of this.mates(c)) if (!q.state.bot && !this.manners.has(q)) this.manners.set(q, new Manner());
    for (const [q, m] of this.manners) if (q.state.alive && q.move.mode === MODE.GROUND) m.read(q, world, ms); else this.manners.delete(q);
  }

  private think(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number) {
    const s = c.state, p = c.move, room = this.room, royale = room.mode().royale;
    if (p.mode !== MODE.GROUND) return;
    if (s.ride) { this.sit(c, m); return; }
    if (p.down) { m.foe = null; m.clear = false; m.nade = null; if (Math.random() < 0.03) room.use(c, { k: "help", id: "" }); return; }
    this.look(c, m, world, skill, now);
    const slot = c.inv.slots[c.inv.active], w = c.weapon, spare = w.ammo ? (slot?.own ?? c.inv.ammo[w.ammo]) : 0;
    // One thing after the other: a med kit, a new magazine and another gun each put an end to what the hands were doing.
    const healing = c.healUntil > now && !m.clear;
    // The other gun is out faster than a new magazine is in.
    if (healing) { /* it finishes that first */ }
    else if (w.ammo && !slot?.mag && (m.clear || !spare)) { const o = c.inv.slots[1 - c.inv.active]; if (o?.mag) room.swap(c, 1 - c.inv.active); }
    else if (royale) { if (!m.clear && !c.reloadUntil && this.rank(c, 1 - c.inv.active) > this.rank(c, c.inv.active)) room.swap(c, 1 - c.inv.active); }
    else if (!m.clear && c.inv.active === 1 && !c.reloadUntil && c.inv.slots[0] && (c.inv.slots[0].mag || c.inv.ammo[WEAPONS[c.inv.slots[0].w].ammo!])) room.swap(c, 0);
    if (!healing && w.ammo && slot && spare && (slot.mag === 0 || (!m.clear && now - m.seen > 1200 && slot.mag < w.mag * 0.6))) c.startReload(now);
    // Behind something solid there is time for it sooner.
    const sheltered = !!m.nest?.cover && this.at(c, m.nest);
    // Whoever has kits to spare goes into the next fight in good health.
    if (!m.clear && !c.reloadUntil && s.hp < MAX_HP * (c.inv.medkits > 1 && now - m.seen > 8000 ? 0.8 : 0.6) && now - m.seen > (sheltered ? 500 : 1500) && now - c.hurtAt > 1000 && c.inv.medkits) room.heal(c);
    m.need = this.needs(c, m, now); m.dash = false; m.hold = false; m.quiet = 0; m.face = null; m.sly = 0; m.mute = false;

    // A team mate on the ground comes first, as long as nobody is shooting.
    const armed = !royale || this.rank(c, 0) > 0 || this.rank(c, 1) > 0, boss = this.leader(c), sly = boss ? this.manners.get(boss)!.sly(boss, now) : 0;
    if (boss && armed && sly > 0.4) { m.sly = sly; m.mute = !this.alarm(c, m, boss, now); }
    const fights = m.clear && !!m.foe && armed && !m.mute;
    const down = fights ? undefined : this.mates(c).filter((q) => q.move.down && !q.state.help && this.far(c, q.move) < (royale ? 60 : 30)).sort((a, b) => this.far(c, a.move) - this.far(c, b.move))[0];
    if (c.busy) { this.halt(m); return; }
    if (!fights && !m.sly && now - m.seen > 12000 && !m.track) m.nest = null;
    // The better gun for the distance, as long as nobody is that close already.
    if (fights && !m.foe!.dead && slot?.mag && !c.reloadUntil && this.room.state.mode !== "gungame") { const o = c.inv.slots[1 - c.inv.active], d = this.far(c, m.foe!.move); if (o?.mag && suits(WEAPONS[o.w], d) > suits(w, d) + 0.35 && d > 6) room.swap(c, 1 - c.inv.active); }
    if (fights) m.hold = this.bides(c, m, skill, now); else m.aimed = 0;
    if (!m.nade && !m.mute && now >= m.nextSmoke && c.inv.smokes) this.fog(c, m, world, down, now);
    if (!fights && !m.sly && armed && m.by?.state.alive && now >= m.duckAt && now < m.pinned && this.shelter(c, m, now)) { /* out of the line of fire first */ }
    else if (down) {
      m.nest = m.post = null;
      if (this.far(c, down.move) < 1.5) { this.halt(m); room.use(c, { k: "revive", id: down.state.id }); if (c.busy) return; }
      this.goTo(m, down.move, 1.5);
    } else if (fights) this.fight(c, m, now);
    else if (m.sly && !(royale && this.hurry(c, now)) && this.along(c, m, boss!, now)) { /* does as they do */ }
    else if (royale) this.roam(c, m, now, armed);
    else this.travel(c, m, now);
    this.route(c, m, now);
    if (!m.clear && !m.nade && !m.mute && now >= m.nextNade && c.inv.frags) this.wind(c, m, world, skill, now);
  }

  /**
   * Shot at by somebody it cannot see. It gets something solid between them, watches where the shots came from, and looks out now and then to
   * find them. With a gun that does not reach that far it stays down and later goes on another way.
   */
  private shelter(c: Combatant, m: Mind, now: number) {
    const t = this.side(c).get(m.by!); if (!t || t.over) return false;
    const z = this.room.state.zone, p = c.move; if (this.room.mode().royale && Math.hypot(p.x - z.x, p.z - z.z) > z.r - 3) return false;
    const at = t.at, d = this.far(c, at), safe = !!m.nest && (m.nest.cover || m.nest.hid) && this.at(c, m.nest, 1.2), late = now > m.pinned - 4500;
    m.track = t; m.peer = null; m.loot = ""; m.run = m.tail = false;
    // Down at first. Once it has caught its breath it looks out, if it could do something about them.
    const answers = suits(c.weapon, d) > 0.6 && d < c.weapon.range * 0.6; m.need = Math.max(m.need, late && answers && m.brave > 0.25 ? 0.25 : 0.7);
    m.dash = !safe; if (!safe && m.nest && !m.goal && !this.at(c, m.nest, 1.2)) this.goTo(m, m.nest, 0.4);
    if (!safe || now - c.hurtAt < 300) this.settle(c, m, now, [{ x: at.x, y: at.y, z: at.z, off: Math.min(5, d * 0.025) }], 0.15);
    // Nothing to hide behind yet: anywhere is better than where it stands.
    if (!m.nest && !m.goal && !m.way) { const a = Math.atan2(p.z - at.z, p.x - at.x) + (Math.random() < 0.5 ? 1 : -1) * (0.6 + Math.random() * 0.8), to = { x: p.x + Math.cos(a) * 12, y: 0, z: p.z + Math.sin(a) * 12 }; to.y = this.room.world().groundAt(to.x, to.z, p.y + 3, 0.12); this.goTo(m, to, 1); }
    return true;
  }

  /** How badly somebody needs a moment for themselves, from 0 to 1. */
  private needs(c: Combatant, m: Mind, now: number) {
    const s = c.state, royale = this.room.mode().royale, w = c.weapon, slot = c.inv.slots[c.inv.active], hurt = 1 - s.hp / MAX_HP;
    // Wounds only count while something can be done about them: a med kit, or the rest that heals in most arenas.
    const heals = c.inv.medkits > 0 || (!royale && this.room.state.mode !== "sniper"), fresh = now - c.hurtAt < 4000;
    const dry = w.ammo && (!slot?.mag || c.reloadUntil > now) && !c.inv.slots[1 - c.inv.active]?.mag ? 0.45 : 0;
    // Shot at by somebody it cannot see: first of all out of their sight.
    const blind = !m.clear && now - c.hurtAt < 2500 ? 0.4 * (0.4 + 0.6 * this.wit) : 0;
    return Math.min(1, blind + Math.max(0, hurt - 0.25) * (heals ? 1.15 : fresh ? 0.7 : 0) + dry + (c.healUntil > now ? 0.4 : 0));
  }
  /** How the chances look, from 0 to 1: health, company, and how many are against it. */
  private press(c: Combatant, m: Mind, now: number) {
    const mates = this.mates(c).filter((q) => !q.move.down && this.far(c, q.move) < 40).length; let foes = 0;
    for (const t of this.side(c).values()) { const d = this.far(c, t); if (now - t.seen < 9000 && !t.who.move.down && d < 80) foes += d < 30 ? 1 : 0.5; }
    const me = (c.state.hp + c.state.armor) / MAX_HP + mates * 0.6, w = c.weapon.ammo ? 0 : -0.5;
    return Math.max(0, Math.min(1, 0.55 + (me - Math.max(1, foes) * 0.9) * 0.4 + (m.brave - 0.5) * 0.5 + (this.room.mode().royale ? 0 : 0.3) + w));
  }
  /** The person a bot goes along with. */
  private leader(c: Combatant) {
    if (!this.room.mode().teams || !this.manners.size) return undefined;
    return this.mates(c).filter((q) => this.manners.has(q) && !q.move.down && !q.state.ride).sort((a, b) => this.far(c, a.move) - this.far(c, b.move))[0];
  }
  /** Whether keeping quiet has no point any more: somebody shoots, or the opponent has noticed one of them. */
  private alarm(c: Combatant, m: Mind, boss: Combatant, now: number) {
    if (now - boss.shotAt < 5000 || now - boss.hurtAt < 4000 || now - c.hurtAt < 5000) return true;
    const f = m.clear ? m.foe : null; if (!f) return false;
    if (f.dead) return (f.dead.target === c || f.dead.target === boss) && this.far(c, f.move) < 14;
    const o = f as Combatant, looks = (q: Combatant) => { const dx = q.move.x - o.move.x, dz = q.move.z - o.move.z, d = Math.hypot(dx, dz); return d < 6 || (Math.abs(wrap(Math.atan2(-dx, -dz) - o.state.yaw)) < 0.16 && (!!(o.buttons & BTN.AIM) || d < 22) && !this.room.world().hidden(q.move, q.move.stance)); };
    return looks(c) || looks(boss);
  }
  private at(c: Combatant, p: Spot, slack = 0.9) { return Math.hypot(p.x - c.move.x, p.z - c.move.z) < slack && Math.abs(p.y - c.move.y) < 1.5; }

  /** Looks for the best place around, considering who it is up against and how it is doing, and goes there. */
  private settle(c: Combatant, m: Mind, now: number, threats: Threat[], press: number, by: { x: number; z: number; from: number; to: number } | null = null) {
    if (now < m.nestUntil || this.weighed) return;
    this.weighed = true; m.nestUntil = now + 1400 + Math.random() * 1200;
    // Nobody stays behind the same wall for ever. The longer it lasts, the more another place or a push is worth.
    // Whoever has shot from far away is looked for where the shots came from.
    const itch = m.nest && !by ? Math.min(1, m.fired * (m.range > 35 ? 0.14 : 0.03) * this.wit + (now - m.nestAt) / (3500 + 5000 * (1 - m.brave))) * (1 - m.need) : 0; press = Math.min(1, press + itch * 0.5);
    const z = this.room.state.zone, royale = this.room.mode().royale, [most, least] = reach(c.weapon), old = m.nest;
    const mates = this.mates(c).filter((q) => this.far(c, q.move) < 40).flatMap((q) => { const o = this.minds.get(q); return [o?.nest ?? q.move]; });
    const p = choose(this.room.world(), c.move, threats, {
      press, need: m.need, sly: m.sly, itch, range: most * 0.6 + least * 0.4, blur: (SKILL[this.room.state.skill] ?? SKILL[1]).blur, by, mates,
      bad: (x, y) => royale && Math.hypot(x - z.x, y - z.z) > z.r - 4,
    });
    if (!p) return;
    // Changing places costs something too.
    if (old && this.at(c, old, 1.5) && old.score + 0.25 > p.score && old.cover === p.cover) { old.score -= 0.06 + itch * 0.15; return; }
    m.nest = p; m.up = !m.need; m.upUntil = now + 900 + Math.random() * 900; if (!old || Math.hypot(old.x - p.x, old.z - p.z) > 2.5) { m.nestAt = now; m.fired = 0; }
    if (this.at(c, p, 0.6)) this.halt(m); else this.goTo(m, p, 0.5);
  }

  /** The opponent out of sight that matters most, if one is worth the trouble. */
  private quarry(c: Combatant, m: Mind, now: number) {
    let best: Track | null = null, top = 0;
    for (const t of this.side(c).values()) {
      const age = now - t.t; if (t.who.state.safe || age > m.patience || (m.bored === t && m.boredOf === t.t)) continue;
      // Two who fight each other notice nobody else, and both come out of it weaker.
      const busy = age < 6000 && now - t.who.shotAt < 5000 && now - c.hurtAt > 6000 ? 1 + this.wit * m.brave : 1;
      const v = ((1 - age / m.patience) * (t === m.track ? 1.4 : 1) * busy) / (1 + this.far(c, t) / 35); if (v > top) { top = v; best = t; }
    }
    return best;
  }
  /** Somebody is around but not in sight. Takes care of itself first, lies in wait, or goes and looks for them. */
  private pursue(c: Combatant, m: Mind, now: number, leash = Infinity, by?: Combatant) {
    const t = (m.track = this.quarry(c, m, now)); if (!t) { m.peer = null; return false; }
    const at = t.at, d = this.far(c, at), age = now - t.t, press = this.press(c, m, now);
    if (now - t.seen < 25000 || d < 40) {
      if (m.need > 0.3 && d < 70) { m.dash = m.need > 0.5 && now - c.hurtAt < 2500; m.peer = null; this.settle(c, m, now, [{ x: at.x, y: at.y, z: at.z }], press); return true; }
      // From a good place it waits for them to show up again. How long depends on how the chances look.
      if (m.nest && (m.nest.cover || m.nest.hid) && now - m.seen < 900 + (1 - press) * 6500) { if (!this.at(c, m.nest)) { this.goTo(m, m.nest, 0.5); return true; } return true; }
    }
    // On an island there is only one life. Shots in the distance are left to others until it has what it needs for a fight.
    const royale = this.room.mode().royale, poor = royale && now - t.seen > 15000 ? ((c.state.armor > 0 ? 0 : 0.5) + (c.inv.medkits ? 0 : 0.3) + (this.big(c) ? 0.35 : 0.8)) * Math.min(1, d / 45) * (0.5 + 0.5 * this.wit) : 0;
    if (poor && press < 0.22 + d / 300 + poor && d > 30 && !(t.who === m.by && now < m.pinned + 6000)) { m.bored = t; m.boredOf = t.t; m.track = null; m.nest = null; return false; }
    if (press < 0.22 + Math.min(d, 90) / 300 + poor - (now - t.seen < 15000 ? 0.12 : 0)) {
      // Not worth the risk: watch the place for a while, then leave it.
      if (age > m.patience * 0.45 || (d > 60 && !(t.who === m.by && now < m.pinned + 6000))) { m.bored = t; m.boredOf = t.t; m.track = null; m.nest = null; return false; }
      this.settle(c, m, now, [{ x: at.x, y: at.y, z: at.z }], press); return true;
    }
    m.nest = null;
    if (!t.guesses.length) { if (age > 1200) return false; this.goTo(m, t, 3); return true; }
    if (!m.peer || !t.guesses.includes(m.peer)) m.peer = t.next(c.move, this.mates(c).flatMap((q) => { const o = this.minds.get(q); return o?.peer ? [o.peer] : []; }));
    if (!m.peer || (by && Math.hypot(m.peer.x - by.move.x, m.peer.z - by.move.z) > leash)) { m.peer = null; return false; }
    const near = this.far(c, m.peer); m.loot = "";
    // The surer it is of the place, the more careful it comes near.
    const sure = t.wide < 5; m.quiet = sure && near < 9 && m.brave < 0.6 ? 2 : near < (sure ? 18 : 8) ? 1 : 0; this.goTo(m, m.peer, 2.5);
    return true;
  }

  /** Goes along with a person who keeps low: stays near and quiet while they move, and finds a hiding place of its own when they wait. */
  private along(c: Combatant, m: Mind, boss: Combatant, now: number) {
    const b = boss.move, d = this.far(c, b), man = this.manners.get(boss)!, rifle = c.weapon.cls === "sniper" || c.weapon.cls === "dmr";
    if (d > (this.room.mode().royale ? 160 : 30)) return false;
    if (this.room.state.mode === "hold" && Math.hypot(b.x - this.room.state.hold.x, b.z - this.room.state.hold.z) > this.room.state.hold.r * 2) return false;
    m.loot = ""; m.peer = null; m.run = m.tail = false;
    const foe = m.clear && m.foe ? m.foe.move : null, t = this.quarry(c, m, now), yaw = boss.state.yaw, watch = foe ?? t?.at ?? { x: b.x - Math.sin(yaw) * 45, y: b.y, z: b.z - Math.cos(yaw) * 45 };
    // Until it is with them it hurries, but not up to the last metre.
    if (d > 28) { m.nest = null; this.goTo(m, b, 4); return true; }
    m.quiet = man.low > 0.4 && (d < 7 || foe || (t && this.far(c, t) < 25)) ? 2 : 1;
    // One looks where they look. The others keep an eye on the sides and the back.
    const turn = [0, 1.3, -1.3, Math.PI][c.state.slot % 4]; m.face = foe || t ? null : yaw + turn;
    if (man.still > 0.55) {
      const to = rifle ? 20 : 12, stays = m.nest && Math.hypot(m.nest.x - b.x, m.nest.z - b.z) < to + 4;
      if (!stays || (!m.nest!.cover && !m.nest!.hid)) { if (!stays) m.nest = null; this.settle(c, m, now, [{ x: watch.x, y: watch.y, z: watch.z }], 0.5, { x: b.x, z: b.z, from: 2.5, to }); }
      else if (!this.at(c, m.nest!)) this.goTo(m, m.nest!, 0.5);
      m.track = t; return true;
    }
    m.nest = null;
    // A few steps behind them and to one side, never in their line of fire.
    const v = Math.hypot(b.vx, b.vz), a = v > 0.5 ? Math.atan2(b.vz, b.vx) : Math.atan2(-Math.cos(yaw), -Math.sin(yaw)), k = a + Math.PI + (c.state.slot % 2 ? 0.7 : -0.7) * (1 + (c.state.slot >> 1) * 0.5);
    if (d > 3.2) this.goTo(m, { x: b.x + Math.cos(k) * 3, y: b.y, z: b.z + Math.sin(k) * 3 }, 1.2); else this.halt(m);
    return true;
  }

  /** Strikes out every guess of where somebody could be that turns out to be empty. */
  private check(c: Combatant, world: World, ey: number, far: number, clouds: Cloud[]) {
    const p = c.move; let rays = 7;
    for (const t of this.side(c).values()) t.rule((g) => {
      const dx = g.x - p.x, dz = g.z - p.z, d = Math.hypot(dx, dz);
      if (d < 1.2 && Math.abs(g.y - p.y) < 1.5) return true;
      if (rays <= 0 || d > far || (d > 3 && Math.abs(wrap(Math.atan2(-dx, -dz) - c.state.yaw)) > VIEW)) return false;
      // Somebody lying in the grass there would not be noticed from here either.
      if (d > 9 && world.hidden(g, 2)) return false;
      if (clouds.some((k) => offLine(p.x, ey, p.z, g.x, g.y + 0.6, g.z, k) < k.r * 0.85)) return false;
      rays--; return view(world, p.x, ey, p.z, g.x, g.y + 0.6, g.z) > 0;
    });
  }

  /** Who is in sight, in front, not behind leaves or smoke and not low in the grass. */
  private look(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number) {
    const p = c.move, ey = p.y + heightOf(p.stance) - 0.2, clouds = this.room.clouds();
    let best: Foe | null = null, top = Infinity, over = false, clean = 1;
    const theirs = this.mates(c).map((q) => this.minds.get(q)).filter((o) => o?.clear).map((o) => o!.foe);
    const far = skill.far * this.sight, all: Foe[] = this.foes(c).filter((q) => q.move.mode === MODE.GROUND);
    for (const z of this.room.zombies()) if (z.s !== Z.DEAD && Math.hypot(z.x - p.x, z.z - p.z) < (z.target === c ? 40 : 16)) { let w = this.walkers.get(z); if (!w) this.walkers.set(z, (w = new Walker(z))); all.push(w); }
    for (const q of all) {
      const o = q.move, dx = o.x - p.x, dz = o.z - p.z, d = Math.hypot(dx, dz);
      const known = q === m.foe && now - m.seen < 1500;
      // Whoever has just fired shows by the flash, further than a person can be made out by itself.
      if (q.state.safe || d > far * (q.shotAt && now - q.shotAt < 900 ? 2.2 : known && d > far ? 1.6 : 1)) continue;
      if (d > 3 && Math.abs(wrap(Math.atan2(-dx, -dz) - c.state.yaw)) > (known ? 2 : VIEW)) {
        this.hears(c, q, d, now); continue;
      }
      if (d > (known ? 25 : 9) && !q.dead && now - q.shotAt > 700 && world.hidden(o, o.stance)) continue;
      // Two on one is over sooner.
      const score = d * (known ? 0.6 : 1) * (theirs.includes(q) ? 0.8 : 1) + (o.down ? 60 : 0); if (score >= top) continue;
      const ty = o.y + heightOf(o.stance) * 0.62;
      if (clouds.some((k) => offLine(p.x, ey, p.z, o.x, ty, o.z, k) < k.r * 0.85)) continue;
      const body = view(world, p.x, ey, p.z, o.x, ty, o.z), head = body ? 0 : view(world, p.x, ey, p.z, o.x, o.y + heightOf(o.stance) - 0.15, o.z);
      if (!body && !head) { this.hears(c, q, d, now); continue; }
      top = score; best = q; over = !body; clean = body || head;
    }
    m.clear = !!best; m.over = over; m.clean = clean;
    if (this.sides.size) this.check(c, world, ey, far, clouds);
    if (!best) { if (m.foe && now - m.seen > 6000) m.foe = null; return; }
    // Somebody new, or somebody lost for a while, has to be noticed first.
    if (best !== m.foe || now - m.seen > 1500) {
      m.since = now + skill.react * (0.8 + Math.random() * 0.5) * (2 - clean); m.aimed = 0; m.head = Math.random() < skill.head;

    }
    m.foe = best; m.seen = now;
    if (!best.dead) this.knows(c, best as Combatant).sight(now);
  }
  /** Steps that are not quiet give somebody away through a wall and from behind. */
  private hears(c: Combatant, q: Foe, d: number, now: number) {
    if (q.dead || d > HEAR_RUN || q.move.stance > 0.5) return;
    const v = Math.hypot(q.move.vx, q.move.vz); if (v > 5 || (v > 2.5 && d < HEAR_WALK)) this.knows(c, q as Combatant).sign(q.move, 0.8 + d * 0.15, now);
  }

  private far(c: Combatant, b: { x: number; y: number; z: number }) { return Math.hypot(b.x - c.move.x, b.z - c.move.z) + Math.abs(b.y - c.move.y) * 2; }
  /** A new place to go to. The old way stays until there is a new one. */
  private goTo(m: Mind, to: Spot, slack: number) { if (m.goal && (m.way || m.legs || m.ticket || m.wants) && Math.hypot(m.goal.x - to.x, m.goal.z - to.z) < slack && Math.abs(m.goal.y - to.y) < 1.5) return; m.goal = { x: to.x, y: to.y, z: to.z }; m.wants = true; }

  private fight(c: Combatant, m: Mind, now: number) {
    const d = this.far(c, m.foe!.move), [most] = reach(c.weapon), h = this.room.state.hold;
    if (now >= m.sideUntil) { m.side = Math.random() < 0.25 ? 0 : Math.random() < 0.5 ? -1 : 1; m.sideUntil = now + 450 + Math.random() * 900; m.low = this.room.state.skill > 0 && d > 14 && Math.random() < 0.25; }
    // Points come from standing in the zone, so nobody leaves it for a fight.
    if (this.room.state.mode === "hold" && Math.hypot(c.move.x - h.x, c.move.z - h.z) > h.r * 0.8 && d > 12) { this.travel(c, m, now); return; }
    // Out of the zone comes before everything else.
    if (this.room.mode().royale && this.hurry(c, now)) { this.flee(c, m); return; }
    m.run = false; m.track = null; m.peer = null; m.range = d;
    // Nobody who has not been noticed gives that away by running about.
    if (m.hold) { this.halt(m); return; }
    if (!m.foe!.dead) {
      const press = this.press(c, m, now), others = [...this.side(c).values()].filter((t) => t.who !== m.foe && now - t.t < 6000 && this.far(c, t) < 60).slice(0, 1), o = m.foe!.move;
      // A gun that does not reach them is no answer: out of sight, and then nearer or away.
      const weak = d > c.weapon.range * 0.6 || suits(c.weapon, d) < 0.45; if (weak && d > 25) { m.need = Math.max(m.need, 0.5 + 0.2 * this.wit); if (m.nest && !m.nest.cover) m.nestUntil = Math.min(m.nestUntil, now); }
      m.dash = m.need > 0.55 && d > 6;
      this.settle(c, m, now, [{ x: o.x, y: o.y, z: o.z, eye: heightOf(o.stance) - 0.2 }, ...others], press);
      if (m.nest && (m.nest.cover || m.nest.hid)) { if (!this.at(c, m.nest) && !m.goal) this.goTo(m, m.nest, 0.5); return; }
      m.dash = false;
      if (m.nest && d <= most) { if (this.at(c, m.nest)) m.nest = null; return; }
      m.nest = null;
    }
    if (d > most && !m.foe!.dead) this.goTo(m, m.foe!.move, 3);
    else this.halt(m);
  }

  /** Nobody in sight: where to next. */
  private travel(c: Combatant, m: Mind, now: number) {
    const s = this.room.state, map = this.room.world().map, h = s.hold; m.low = false;
    if (s.mode === "hold") {
      const inside = Math.hypot(c.move.x - h.x, c.move.z - h.z) < h.r * 0.75;
      m.nest = null; m.track = this.quarry(c, m, now); if (m.track && Math.hypot(m.track.at.x - h.x, m.track.at.z - h.z) < h.r + 6 && this.pursue(c, m, now)) return;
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
    if (this.pursue(c, m, now)) return;
    m.nest = null;
    if (m.goal && !this.arrived(c, m)) return;
    // Otherwise it patrols. Most ways lead past the middle, where people meet.
    const spots: Spot[] = Math.random() < 0.6 ? (map.holds ?? []).map(([x, y, z]) => ({ x, y, z })) : (map.spawns ?? []);
    const list = spots.filter((q) => this.far(c, q) > 10); if (list.length) this.goTo(m, pick(list), 0.5);
  }
  private arrived(c: Combatant, m: Mind) { return !m.goal || (Math.hypot(m.goal.x - c.move.x, m.goal.z - c.move.z) < 1.4 && Math.abs(m.goal.y - c.move.y) < 2.5); }

  /** Asks for the way to the goal and takes what a search has found. Over an island that is a rough course, with a way on foot at both ends. */
  private route(c: Combatant, m: Mind, now: number) {
    const paths = this.paths, t = m.ticket; if (!paths?.ready || m.rung || c.move.climb) return;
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
    // Nobody can be where there is no way to.
    const g = m.peer; if (g && m.track) m.track.rule((o) => Math.hypot(o.x - g.x, o.z - g.z) < 2.5);
    this.halt(m); m.loot = ""; m.peer = null; m.nest = m.post = null; m.nestUntil = 0;
    if (++m.fails >= 3) { m.fails = 0; m.push = Math.random() * Math.PI * 2; m.pushUntil = now + 1800; }
  }

  // The royale

  /** How good the gun in a slot is, 0 for none and for one without rounds. */
  private rank(c: Combatant, i: number) { const s = c.inv.slots[i]; return s && s.mag + spareOf(c.inv, i) > 0 ? RANK[WEAPONS[s.w].cls] ?? 5 : 0; }
  /** Whether it has more than a pistol, with rounds for it. */
  private big(c: Combatant) { return this.rank(c, 0) > RANK.pistol || this.rank(c, 1) > RANK.pistol; }
  /** The slot to give away for a gun on the ground, or -1. A pistol is only for the first minutes, and a gun without rounds is no better. */
  private swaps(c: Combatant, l: { kind: string; n: number }) {
    if (!isWeapon(l.kind) || !c.inv.slots.every(Boolean) || c.inv.slots.some((s) => s!.w === l.kind)) return -1;
    const w = WEAPONS[l.kind]; if (w.cls === "pistol" || !w.ammo || l.n + c.inv.ammo[w.ammo] < 1) return -1;
    const [a, b] = [this.rank(c, 0), this.rank(c, 1)], small = [0, 1].map((i) => WEAPONS[c.inv.slots[i]!.w].cls === "pistol");
    if (small[0] || small[1]) return small[0] && (!small[1] || a <= b) ? 0 : 1;
    return a === 0 && b === 0 && l.n > 0 ? c.inv.active : -1;
  }
  /** Whether a place is inside the next circle. */
  private inNext(p: { x: number; z: number }) { const z = this.room.state.zone; return Math.hypot(p.x - z.nx, p.z - z.nz) <= z.nr; }
  /** Whether it is time to leave for the next circle. */
  private hurry(c: Combatant, now: number) {
    const z = this.room.state.zone, p = c.move, m = this.minds.get(c), early = m && m.post === null && c.inv.medkits && c.state.armor ? m.early * this.wit : 0, out = Math.hypot(p.x - z.nx, p.z - z.nz) - z.nr * 0.92;
    return Math.hypot(p.x - z.x, p.z - z.z) > z.r - 3 || (out > 0 && (z.shrinking || (z.until - now) / 1000 < out / PACE + 25 + early));
  }
  private flee(c: Combatant, m: Mind) {
    const z = this.room.state.zone; m.run = true; m.loot = ""; m.nest = m.post = null; m.scouts = 0; m.peer = null; m.track = this.quarry(c, m, this.room.now());
    if (m.goal && this.inNext(m.goal) && !this.arrived(c, m)) return;
    const far = this.paths?.far; if (!far) return;
    // Houses are worth more than a field, and a place somebody was seen near is worth less.
    const spots = this.room.world().map.lootSpots, tracks = [...this.side(c).values()]; let best: Spot | null = null, top = -Infinity;
    for (let i = 0; i < 9; i++) {
      const q = i % 3 ? pick(spots) : far.spot(z.nx, z.nz, z.nr * 0.75); if (!q || Math.hypot(q.x - z.nx, q.z - z.nz) > z.nr * 0.85) continue;
      const v = (i % 3 ? 0.5 * this.wit : 0) - Math.hypot(q.x - c.move.x, q.z - c.move.z) / (z.nr + 60) - tracks.filter((t) => Math.hypot(t.x - q.x, t.z - q.z) < 45).length * 0.5 * this.wit + Math.random() * 0.3;
      if (v > top) { top = v; best = q; }
    }
    if (best) this.goTo(m, best, 0.5);
  }

  /** Nobody to shoot at on an island: out of the zone, to whoever needs help, after the team, and otherwise through houses for equipment. */
  private roam(c: Combatant, m: Mind, now: number, armed: boolean) {
    const s = this.room.state, map = this.room.world().map, inv = c.inv, mates = this.mates(c), far = this.paths?.far;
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
      const d = this.far(c, boss.move), leash = (people.length && armed ? 15 : armed ? 28 : 95) + (c.state.slot % 6) * 1.5;
      if (boss.state.ride && people.length) {
        for (const v of this.room.vehicles()) if (v.id === boss.state.ride && v.seats().includes("") && Math.hypot(v.drive.vx, v.drive.vz) < 4 && d < 60) {
          if (d < 5.5) this.room.use(c, { k: "ride", id: v.id });
          if (c.state.ride) this.halt(m); else { m.loot = ""; this.goTo(m, boss.move, 1.5); }
          return;
        }
      }
      if (d > (m.tail ? leash * 0.6 : leash)) { m.tail = true; m.loot = ""; m.nest = null; const a = c.state.slot * 2.4, k = boss.move.y - map.height(boss.move.x, boss.move.z) > 2.5 ? 1.2 : 3; this.goTo(m, { x: boss.move.x + Math.cos(a) * k, y: boss.move.y, z: boss.move.z + Math.sin(a) * k }, 6); return; }
      if (m.tail) { m.tail = false; this.halt(m); }
    }
    // From a good place, somebody further off is awaited, not chased.
    if (m.post && this.at(c, m.post, 1.5)) { const t = this.quarry(c, m, now); if (t && now - c.hurtAt > 5000 && this.far(c, t) > 25 + 30 * m.guile * this.wit && now < m.postUntil) { m.track = t; m.peer = null; m.nest = null; this.halt(m); return; } }
    // Half a minute for one thing is enough. It lies where nobody gets to.
    if (m.after !== m.loot) { m.after = m.loot; m.afterAt = now; } else if (m.loot && !m.loot.startsWith("t") && now - m.afterAt > 30000) { this.fail(m, now); return; }
    // A better gun than the pistol it has: there it takes one for the other.
    const big = this.big(c), found = m.loot ? s.loot.get(m.loot) : undefined, give = found && this.far(c, found) < 1.6 ? this.swaps(c, found) : -1;
    if (give >= 0 && this.room.trade(c, m.loot, give as 0 | 1)) { m.loot = ""; this.halt(m); return; }
    // With a pistol nobody goes hunting. They look for something better first.
    if (armed && (big || now - m.seen < 4000 || now - c.hurtAt < 6000) && this.pursue(c, m, now, people.length ? 45 : 90, boss)) { if (m.peer) m.post = null; return; }
    m.nest = null;
    if (armed && big && this.lurk(c, m, now, people[0])) return;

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
        const d = this.far(c, l) * (isWeapon(l.kind) ? (big ? 0.8 : armed && WEAPONS[l.kind].cls === "pistol" ? 1.2 : 0.3) : isAmmo(l.kind) ? 0.6 : l.kind === "medkit" || l.kind.startsWith("vest") || l.kind.startsWith("helmet") ? 0.7 : 1.3);
        // What lies beside a person of the team is theirs.
        if (d >= near || (!worth(s.mode, c, l, s.zombies) && this.swaps(c, l) < 0) || !this.inNext(l) || people.some((q) => Math.hypot(q.move.x - l.x, q.move.z - l.z) < 7)) return;
        near = d; id = key; at = { x: l.x, y: l.y, z: l.z };
      });
      if (at) { m.loot = id; this.goTo(m, at, 0.2); return; }
    } else if (!m.goal && now < m.scan) return;
    const gun = big && inv.slots.some((g, i) => g && WEAPONS[g.w].cls !== "pistol" && spareOf(inv, i) + g.mag > 70), full = gun && inv.medkits > 1 && c.state.armor > 0 && c.state.helmet > 0;
    if (!full && s.zone.stage < (big ? 3 : 5)) {
      let best = -1, near = boss && armed ? (big ? 40 : 70) : boss ? 110 : 260;
      map.lootSpots.forEach((q, i) => { const d = this.far(c, q); if (d < 6) m.been.add(i); if (d < near && !m.been.has(i) && this.inNext(q) && !theirs.some((o) => Math.hypot(o.goal!.x - q.x, o.goal!.z - q.z) < 7)) { near = d; best = i; } });
      if (best >= 0) { m.been.add(best); this.goTo(m, map.lootSpots[best], 0.2); return; }
    }
    // Nothing left to look for: a place to keep watch from, if it can think of one.
    if (armed && !m.scouts && now >= m.nextPost) { this.lookOut(c, m, now); return; }
    // Otherwise it waits a little, listens, and moves on.
    if (now < m.wait) return;
    m.wait = now + 5000 + Math.random() * 9000;
    const z = s.zone, to = boss ? far?.spot(boss.move.x, boss.move.z, 14) : z.nr < 160 ? far?.spot(z.nx, z.nz, z.nr * 0.75) : far?.spot(c.move.x, c.move.z, 130);
    if (to && this.inNext(to)) this.goTo(m, to, 0.5);
  }

  /** In a vehicle. A bot only rides along, and gets out when nobody it knows is at the wheel. */
  private sit(c: Combatant, m: Mind) {
    this.halt(m); m.clear = false;
    for (const v of this.room.vehicles()) if (v.id === c.state.ride) { const by = v.seats()[0]; if (c.state.seat !== 0 && this.mates(c).some((q) => q.state.id === by && !q.state.bot)) return; }
    this.room.use(c, { k: "ride", id: "" });
  }

  /** In the plane. Bots of a person's team leave right after them, and every other team has a place of its own to land at. */
  private board(c: Combatant, m: Mind) {
    const s = this.room.state, f = s.flight, now = this.room.now(), far = this.paths?.far;
    if (c.state.lead && c.state.lead !== c.state.id) return;
    const boss = this.mates(c).find((q) => !q.state.bot && q.state.connected);
    if (boss) { if (boss.move.mode !== MODE.PLANE) this.room.jump(c); return; }
    if (this.flown !== f.from) { this.flown = f.from; this.drops.clear(); }
    const map = this.room.world().map, dx = f.bx - f.ax, dz = f.bz - f.az, l = Math.hypot(dx, dz), along = (q: { x: number; z: number }) => ((q.x - f.ax) * dx + (q.z - f.az) * dz) / l;
    const key = this.room.mode().teams ? `t${c.state.team}` : c.state.id; let to = this.drops.get(key);
    if (!to) {
      const wide = (map.radius > 600 ? 220 : 130) * (s.players.size > 12 ? 1.7 : 1), off = (q: { x: number; z: number }) => Math.abs((q.x - f.ax) * dz - (q.z - f.az) * dx) / l;
      const taken = [...this.drops.values()], by = this.minds.get(c)?.brave ?? 0.5, crowd = s.players.size;
      const reach = (q: { x: number; z: number }) => off(q) < wide && along(q) > 60 && along(q) < l - 20;
      // Besides the places with a name, single houses. With many teams there is not a village for each of them.
      const houses = Array.from({ length: crowd > 12 ? 60 : 0 }, () => pick(map.lootSpots)).filter((q) => q && reach(q)), all: { x: number; z: number; big?: boolean }[] = [...[...map.pois, ...map.sites].filter(reach), ...houses];
      // The bold want the big places where everybody lands, the others somewhere quiet to the side. Nobody likes to land on top of another team.
      const liking = (o: (typeof all)[number]) => (o.big ? 1.2 : 0) * (by - 0.4) + (off(o) / wide) * (0.5 - by) + Math.random() * 0.8 - taken.reduce((n, t) => n + Math.max(0, 1 - Math.hypot(t.x - o.x, t.z - o.z) / (85 - 25 * by)), 0) * 1.3;
      const q = all.map((o) => [liking(o), o] as const).sort((a, b) => b[0] - a[0])[0]?.[1] ?? { x: (f.ax + f.bx) / 2, z: (f.az + f.bz) / 2 };
      to = { x: q.x, y: 0, z: q.z }; this.drops.set(key, to);
    }
    if (!m.land && far && this.paths!.ready) m.land = far.spot(to.x, to.z, 22);
    if (((now - f.from) / f.ms) * l < along(to) - (map.radius > 600 ? 110 : 60)) return;
    m.land ??= to; this.room.jump(c);
  }
  /** Under way to the ground: towards the place to land, or whoever leads. */
  private glide(c: Combatant, m: Mind, dt: number) {
    const p = c.move, s = c.state, boss = this.mates(c).find((q) => !q.state.bot && q.move.mode !== MODE.PLANE) ?? (m.land ? undefined : this.mates(c).find((q) => q.move.mode === MODE.GROUND)), a = s.slot * 2.4;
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
    const t = m.track ?? this.quarry(c, m, now); if (!t || t.seen === -Infinity || t.wide > 4) return;
    const h = t.at, d = Math.hypot(h.x - c.move.x, h.z - c.move.z);
    if (d < 13 || d > 28 || now - t.t < 600 || now - t.t > 9000) return;
    m.nextNade = now + 4000 + Math.random() * 6000;
    if (Math.random() > skill.nade) return;
    if (this.mates(c).some((q) => Math.hypot(q.move.x - h.x, q.move.z - h.z) < 9)) return;
    const y = c.move.y + 1.5, l = Math.hypot(d, d), open = world.raycast(c.move.x, y, c.move.z, (h.x - c.move.x) / l, d / l, (h.z - c.move.z) / l, 7);
    if (open < 7) return;
    m.nade = { x: h.x, y: h.y, z: h.z, at: now + 750, k: "frag" }; c.cancelActions(); c.state.held = "frag"; c.state.cook = true;
  }
  /** Smoke: over a team mate who has to be helped up, or between itself and whoever shoots while there is nothing to stand behind. */
  private fog(c: Combatant, m: Mind, world: World, down: Combatant | undefined, now: number) {
    const p = c.move, t = m.clear && m.foe && !m.foe.dead ? m.foe.move : m.track && now - m.track.t < 8000 ? m.track.at : null; if (!t) return;
    let to: Spot | null = null; const d = Math.hypot(t.x - p.x, t.z - p.z);
    if (down && this.far(c, down.move) < 24 && !(m.nest?.cover)) to = down.move;
    else if (m.need > 0.45 && now - c.hurtAt < 3000 && d > 18 && !(m.nest?.cover && this.at(c, m.nest, 2))) to = { x: p.x + ((t.x - p.x) / d) * 8, y: p.y, z: p.z + ((t.z - p.z) / d) * 8 };
    if (!to) return;
    m.nextSmoke = now + 6000; if (Math.random() > this.wit * 0.85) return;
    const far = Math.hypot(to.x - p.x, to.z - p.z); if (far < 1 || world.raycast(p.x, p.y + 1.5, p.z, (to.x - p.x) / far / Math.SQRT2, Math.SQRT1_2, (to.z - p.z) / far / Math.SQRT2, 5) < 5) return;
    m.nade = { x: to.x, y: to.y, z: to.z, at: now + 500, k: "smoke" }; c.cancelActions(); c.state.held = "smoke"; c.state.cook = true;
  }

  /** Whether an opponent looks straight at somebody, or is so near that it makes no difference. */
  private noticed(o: Combatant, q: Combatant) {
    const dx = q.move.x - o.move.x, dz = q.move.z - o.move.z, d = Math.hypot(dx, dz); if (d < 10) return true;
    const off = Math.abs(wrap(Math.atan2(-dx, -dz) - o.state.yaw)); return off < (o.buttons & BTN.AIM ? 0.14 : 0.3) && d < 90 && !this.room.world().hidden(q.move, q.move.stance);
  }
  /**
   * Whether it is better not to shoot yet. Somebody who has no idea can be left to come nearer, stand still or start a fight with others, or
   * to walk by, if the chances are poor. The longer it waits the less it asks for, since they may be gone the next moment.
   */
  private bides(c: Combatant, m: Mind, skill: (typeof SKILL)[number], now: number) {
    const f = m.foe!; if (f.dead || this.room.state.mode === "hold" || this.room.state.mode === "gungame") return false;
    const o = f as Combatant, d = this.far(c, o.move);
    if (d < 11 || o.move.down || now - c.hurtAt < 5000 || now - c.shotAt < 3500) { m.aimed = 0; return false; }
    for (const q of [c, ...this.mates(c)]) if (now - q.shotAt < 3000 || (this.far(c, q.move) < 60 && this.noticed(o, q))) return false;
    if (!m.aimed) { m.aimed = now; }
    const v = o.move, dx = c.move.x - v.x, dz = c.move.z - v.z, l = Math.hypot(dx, dz) || 1, fl = o.state.flags, late = this.room.mode().royale && this.room.state.alive <= 6;
    const good = worthIt({ d, speed: Math.hypot(v.vx, v.vz), clear: m.clean, busy: !!(fl & (FLAG.RELOAD | FLAG.HEAL | FLAG.BUSY)), fights: now - o.shotAt < 4000, away: Math.cos(Math.atan2(-dx, -dz) - o.state.yaw) < 0, nears: (v.vx * dx + v.vz * dz) / l > 1.5 }, skill.calm);
    const press = this.press(c, m, now), time = 3500 + 9000 * m.guile, asks = (0.3 + 0.45 * m.guile + (late ? 0.1 : 0) + Math.max(0, 0.45 - press)) * skill.wit * (this.room.mode().royale || this.room.state.mode === "sniper" ? 1 : 0.55);
    return good < asks * Math.max(0, 1.15 - (now - m.aimed) / time);
  }

  /** What is worth keeping an eye on: an air drop on the ground, somebody heard, or the side from which people have to come into the circle. */
  private interest(c: Combatant, m: Mind, now: number) {
    const s = this.room.state, z = s.zone, p = c.move; let at: { x: number; z: number } | null = null, near = 170;
    s.drops.forEach((q) => { const d = Math.hypot(q.x - p.x, q.z - p.z); if (d < near && now > q.land) { near = d; at = { x: q.x, z: q.z }; } });
    if (at) return at;
    const t = this.quarry(c, m, now); if (t) return t.at;
    const dx = p.x - z.nx, dz = p.z - z.nz, d = Math.hypot(dx, dz); return z.nr < 900 && d > z.nr * 0.45 ? { x: z.nx + (dx / d) * (z.nr + 60), z: z.nz + (dz / d) * (z.nr + 60) } : null;
  }
  /** Starts to look for a place to keep watch from. */
  private lookOut(c: Combatant, m: Mind, now: number) { m.scout = null; m.scouts = 9; m.nextPost = now + 15000 + Math.random() * 20000 * (1.3 - m.guile); }
  /**
   * Keeps watch instead of walking on. How much that is worth to it follows from its nature, its gun, what it still needs and how far the match
   * has come. It looks at one place at a time, takes the best, stays for a while and then goes somewhere else.
   */
  private lurk(c: Combatant, m: Mind, now: number, boss: Combatant | undefined) {
    const s = this.room.state, far = this.paths?.far, world = this.room.world(), wit = this.wit; if (!far) return false;
    // With a person in the team it only does so while they stay where they are.
    const by = boss && this.manners.get(boss); if (boss && !(by && by.still > 0.75)) { m.post = null; m.scouts = 0; return false; }
    if (m.post) {
      if (now >= m.postUntil || (m.fired > 3 && m.range > 35 && !m.clear && now - m.seen > 2500)) { m.post = null; m.fired = 0; m.nextPost = now + 4000 + Math.random() * 25000 * (1.2 - m.guile); return false; }
      if (!this.at(c, m.post, 1.1)) { if (!m.goal) this.goTo(m, m.post, 0.4); return true; }
      this.halt(m); m.face = m.post.yaw; return true;
    }
    if (!m.scouts) {
      if (now < m.nextPost) return false;
      const w = c.weapon, long = w.cls === "sniper" || w.cls === "dmr", ready = (c.inv.medkits ? 0.12 : 0) + (c.state.armor > 0 ? 0.12 : 0) + (this.rank(c, 0) && this.rank(c, 1) ? 0.08 : 0);
      const worth = wit * (m.guile * 0.55 + (long ? 0.25 : 0) + ready + Math.min(0.3, s.zone.stage * 0.07) + (s.alive <= 8 ? 0.15 : 0) + (boss ? 0.25 : 0));
      m.nextPost = now + 8000; if (worth < 0.35 + Math.random() * 0.45) return false;
      this.lookOut(c, m, now);
    }
    // One look per think, and it goes on with what it was doing until then.
    if (this.weighed) return !!boss;
    this.weighed = true; m.scouts--;
    const base = boss?.move ?? c.move, r = boss ? 14 : 75, spots = world.map.lootSpots; let q: Spot | null | undefined = null;
    if (m.scouts % 3 === 0) { const g = pick(world.hides(base.x, base.z, Math.min(r, 40))); if (g) { const y = world.groundAt(g[0], g[1], base.y + 1.2, 0.12); if (Math.abs(y - base.y) < 6) q = { x: g[0], y, z: g[1] }; } }
    else if (m.scouts % 3 === 1) for (let i = 0; i < 12 && !q; i++) { const o = pick(spots); if (o && Math.hypot(o.x - base.x, o.z - base.z) < r) q = o; }
    // A roof with a ladder, for whoever likes to look down on others.
    else { const l = pick(world.map.ladders); if (l && Math.hypot(l.x - base.x, l.z - base.z) < r && Math.abs(l.y1 - base.y) < 12) { const x = l.x - l.nx * 1.6, z = l.z - l.nz * 1.6; q = { x, y: world.groundAt(x, z, l.y1 + 0.5, 0.12), z }; } }
    q ??= far.spot(base.x, base.z, r);
    if (q && this.inNext(q) && !this.mates(c).some((o) => { const k = this.minds.get(o)?.post; return k && Math.hypot(k.x - q!.x, k.z - q!.z) < 5; })) { const k = watch(world, q, this.interest(c, m, now)); if (k) { k.score -= this.far(c, k) * 0.008; if (!m.scout || k.score > m.scout.score) m.scout = k; } }
    if (!m.scouts && m.scout && m.scout.score > 0.9) { m.post = m.scout; m.fired = 0; m.postUntil = now + (20000 + Math.random() * 70000) * (0.5 + m.guile) * (0.5 + 0.5 * wit); m.loot = ""; this.goTo(m, m.post, 0.4); return true; }
    return !!boss && !m.goal;
  }

  /** The hands and feet, on every tick. */
  private act(c: Combatant, m: Mind, world: World, skill: (typeof SKILL)[number], now: number, ms: number) {
    const p = c.move, s = c.state, dt = ms / 1000;
    let bt = 0, go: number | null = null, yaw = s.yaw, pitch = s.pitch, turn = skill.turn, want = s.yaw, tilt = 0;
    if (p.mode === MODE.PLANE) { this.board(c, m); return; }
    if (s.tow || s.ride) return;
    if (p.mode !== MODE.GROUND) { this.glide(c, m, dt); return; }
    const still = p.down || !!c.busy;
    // On a ladder there is nothing else to do, and whoever has begun goes on to its end.
    const step = m.way?.[m.step]?.rung; if (step && !still && !p.swim && !m.rung && (!m.clear || m.dash) && !m.nade) { m.rung = step; m.rungAt = now; }
    // Stepping off a low roof it can end up on one by chance.
    if (p.climb && !m.rung) { const l = world.map.ladders.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.8 && p.y > q.y0 - 1 && p.y < q.y1 + 1); if (l) { const to = Math.min(m.goal?.y ?? -Infinity, m.way?.[m.step]?.y ?? Infinity); m.rung = { x: l.x, z: l.z, nx: l.nx, nz: l.nz, y0: l.y0, y1: l.y1, up: to > l.y1 - 1 }; m.rungAt = now; } }
    if (m.rung) { if (still || p.swim || now - m.rungAt > 16000) { m.rung = null; m.way = null; m.wants = !!m.goal; } else { this.climb(c, m, m.rung, now, dt, skill.turn, ms); return; } }
    if (m.way?.[m.step]?.leap && !still && !p.swim && ((!m.clear && !m.nade) || m.dash || m.leapAt)) { if (this.leap(c, m, m.way, now, dt, skill.turn, ms)) return; } else m.leapAt = 0;
    // Along the way: to the furthest of the next places it can walk to straight.
    if (!still && m.way) {
      while (m.step < m.way.length - 1 && !m.way[m.step].rung && !m.way[m.step].leap && Math.hypot(m.way[m.step].x - p.x, m.way[m.step].z - p.z) < 0.45) m.step++;
      // Never past a ladder or a window.
      const next = m.way.findIndex((q, k) => k >= m.step && (q.rung || q.leap)), end = next < 0 ? m.way.length - 1 : next - 1;
      for (let k = Math.min(end, m.step + 7); k > m.step; k--) if (this.paths!.nav.straight(p, m.way[k])) { m.step = k; break; }
      const t = m.way[m.step];
      if (m.step >= m.way.length - 1 && Math.hypot(t.x - p.x, t.z - p.z) < 0.5) m.way = null; else go = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    } else if (!still && m.legs && m.ticket?.for !== "hop") {
      while (m.leg < m.legs.length && Math.hypot(m.legs[m.leg].x - p.x, m.legs[m.leg].z - p.z) < (m.legs[m.leg].wet ? 2.5 : 1.1)) m.leg++;
      const t = m.legs[m.leg]; if (t) go = Math.atan2(-(t.x - p.x), -(t.z - p.z));
    }
    if (!still && now < m.pushUntil) go = m.push;
    // In its place it gets up to shoot and down again, or steps out from behind the corner and back.
    const nest = !still && m.nest && !m.way && !m.legs && this.at(c, m.nest, 2) ? m.nest : null, busy = c.reloadUntil > now || c.healUntil > now;
    let duck = m.quiet > 1 && (m.sly > 0 || !m.clear) ? 1 : 0;
    if (nest) {
      if (now >= m.upUntil) {
        m.up = !m.up;
        m.upUntil = now + (m.up ? 1700 + Math.random() * 1900 : 500 + Math.random() * 900 + m.need * 1500 + (m.clear ? 0 : 600));
      }
      const out = m.up && !busy && m.need < 0.45 && !m.mute, t = out && nest.peek ? nest.peek : nest;
      duck = nest.hid ? nest.low : nest.cover && !out ? Math.max(1, nest.low) : 0;
      go = Math.hypot(t.x - p.x, t.z - p.z) > 0.35 ? Math.atan2(-(t.x - p.x), -(t.z - p.z)) : null;
    }
    const post = !still && !nest && m.post && go === null && this.at(c, m.post, 1.5) ? m.post : null;
    if (post) duck = Math.max(duck, post.low);
    // Under fire nobody runs in a straight line.
    if (go !== null && !nest && !m.clear && !p.swim && now - c.hurtAt < 2600 && this.wit > 0.3) { const a = go + (Math.sin(now / 210 + c.state.slot) > 0 ? 0.6 : -0.6); if (this.open(p, { x: p.x - Math.sin(a) * 1.4, y: p.y, z: p.z - Math.cos(a) * 1.4 }, world)) go = a; }
    const foe = m.foe && m.foe.state.alive && m.clear && !still && !p.swim && !(m.dash && m.way) ? m.foe : null;
    // The dead that come too close get the knife.
    if (foe?.dead && now >= m.nextCut && (!c.weapon.ammo || !c.inv.slots[c.inv.active]?.mag || c.reloadUntil) && Math.hypot(foe.move.x - p.x, foe.move.z - p.z) < STAB_REACH + 0.3) { m.nextCut = now + SLASH_MS + 40; this.room.use(c, { k: "slash", id: String(foe.dead.id) }); }
    if (m.nade && !still) {
      want = Math.atan2(-(m.nade.x - p.x), -(m.nade.z - p.z)); tilt = 0.55; turn = Math.max(turn, 5); if (m.nade.k === "frag") go = null;
      if (now >= m.nade.at) {
        // At this angle the distance alone decides how hard it has to be thrown.
        const d = Math.hypot(m.nade.x - p.x, m.nade.z - p.z), v = Math.sqrt((Math.max(m.nade.k === "smoke" ? 3 : 6, d - 2) * 14) / Math.sin(2 * (tilt + 0.2)));
        this.room.toss(c, { k: m.nade.k, yaw: want, pitch: tilt, p: (v - THROW_SPEED[0]) / (THROW_SPEED[1] - THROW_SPEED[0]) });
        s.held = ""; s.cook = false; if (!m.nest && m.nade.k === "frag") m.goal = null; m.nade = null;
      }
    } else if (foe && now >= m.since - skill.react * 0.5) {
      const w = c.weapon, o = foe.move, tall = heightOf(o.stance), ty = o.y + (m.head || m.over ? tall - 0.16 : tall * (o.stance > 1.5 ? 0.5 : 0.58)), from = shotOrigin(p, yaw);
      const dx = o.x - from[0], dy = ty - from[1], dz = o.z - from[2], flat = Math.hypot(dx, dz) || 0.01;
      const ax = Math.atan2(-dx, -dz);
      // The hand does the rest, with what a person knows and as fast as a person can.
      if (c.hurtAt > m.felt) { m.felt = c.hurtAt; const k = (1.6 - 0.8 * this.wit) * deg; yaw += (Math.random() - 0.5) * 2 * k; pitch += Math.random() * k; m.aim.jolt(now); }
      const [side, up] = m.aim.step(m.foe, { x: o.x, y: ty, z: o.z }, { x: from[0], y: from[1], z: from[2] }, p, yaw, pitch, now, dt, skill), most = turn * 1.6 * dt;
      want = yaw + within(side, most); tilt = pitch + within(up, most); turn = Infinity;
      if (flat > 7 && w.ammo) bt |= BTN.AIM;
      if (m.low) duck = Math.max(duck, 1);
      if (go === null && !nest && !m.mute && !m.hold && !(post && flat > 25)) {
        const a = flat < reach(w)[1] ? ax + Math.PI + m.side * 0.7 : m.side ? ax - (Math.PI / 2) * m.side : null;
        // Never over an edge or into a wall.
        if (a !== null && !m.low) { const to = { x: p.x - Math.sin(a) * 1.1, y: p.y, z: p.z - Math.cos(a) * 1.1 }; if (this.open(p, to, world)) go = a; else m.sideUntil = 0; }
      }
      // It shoots when it believes to be on them, which is not the same as being on them.
      const off = m.aim.off, near = flat < (w.ammo ? w.range * 0.6 : 1.9), slot = c.inv.slots[c.inv.active];
      if (now >= m.since && !m.mute && !m.hold && near && off < Math.max(w.auto || !w.ammo ? 0.02 : 0.008, (w.auto ? 0.75 : 0.5) / flat) * (1.5 - 0.5 * this.wit) && now >= m.restUntil && (!w.ammo || slot?.mag) && now >= c.nextFire) {
        const f = Math.cos(pitch);
        m.fired++; this.room.fire(c, { s: ++m.shot, yaw, pitch, d: [-Math.sin(yaw) * f, Math.sin(pitch), -Math.cos(yaw) * f], t: now });
        // The gun kicks as it does for everybody. Some of that is pulled down at once, the rest has to be seen first.
        const [climb, drift] = recoilOf(w, m.burst), ease = (p.stance > 1.5 ? 0.3 : p.stance > 0.5 ? 0.7 : 1) * (1 - skill.hold * (0.7 + Math.random() * 0.5)) * 0.8; tilt += climb * ease; want += drift * ease;
        // Short bursts at a distance, and single shots with a pause for the finger.
        if (!w.auto) m.restUntil = now + w.interval + 60 + Math.random() * skill.rest * 0.5;
        else if (++m.burst >= (flat < 9 ? 14 : 5 + Math.random() * 4)) { m.burst = 0; m.restUntil = now + skill.rest * (0.6 + Math.random() * 0.8); }
      }
    } else if (!still) {
      // It watches the most likely place while it is near, and looks where it goes otherwise.
      const t = m.track, set = nest || post, o = m.dash ? null : m.peer && m.quiet ? m.peer : t && (set || now - t.t < 2500) ? (t.guesses.length && set ? t.at : t) : null;
      if (o && (set || Math.hypot(o.x - p.x, o.z - p.z) > 2)) { want = Math.atan2(-(o.x - p.x), -(o.z - p.z)); tilt = Math.max(-0.7, Math.min(0.7, Math.atan2(o.y - p.y, Math.hypot(o.x - p.x, o.z - p.z)))); }
      else if (go !== null && !nest) want = go;
      else if (m.face !== null) { if (now >= m.gazeUntil) { m.gazeUntil = now + 1500 + Math.random() * 2500; m.gaze = (Math.random() - 0.5) * 0.9; } want = m.face + m.gaze; turn *= 0.35; }
      // Standing guard, it looks around.
      else { if (now >= m.gazeUntil) { m.gazeUntil = now + 900 + Math.random() * 1500; m.gaze = s.yaw + (Math.random() - 0.5) * 3.5; } want = m.gaze; turn *= 0.35; }
    }
    // The view turns no faster than an arm does.
    yaw = wrap(yaw + within(wrap(want - yaw), turn * dt)); pitch = within(pitch + within(tilt - pitch, turn * 0.7 * dt), 1.35);

    if (go !== null) {
      // One of the eight ways the keys go that comes closest.
      // Past a ladder that is not on the way: along the wall and a little off it, or the hands take hold.
      const l = world.map.ladders.find((q) => Math.abs(q.x - p.x) < 1.2 && Math.abs(q.z - p.z) < 1.2 && p.y > q.y0 - 0.6 && p.y < q.y1 - 0.3);
      if (l) {
        const out = (p.x - l.x) * l.nx + (p.z - l.z) * l.nz, side = (p.x - l.x) * l.nz - (p.z - l.z) * l.nx, dx = -Math.sin(go), dz = -Math.cos(go), along = dx * l.nz - dz * l.nx >= 0 ? 1 : -1;
        if (out > -0.35 && out < 1 && Math.abs(side) < 0.65 && dx * l.nx + dz * l.nz < 0.1) go = Math.atan2(-(l.nz * along + l.nx * 0.55), -(-l.nx * along + l.nz * 0.55));
      }
      const e = Math.round(wrap(go - yaw) / (Math.PI / 4));
      bt |= [BTN.BACK, BTN.BACK | BTN.RIGHT, BTN.RIGHT, BTN.FWD | BTN.RIGHT, BTN.FWD, BTN.FWD | BTN.LEFT, BTN.LEFT, BTN.BACK | BTN.LEFT, BTN.BACK][e + 4];
      if (!foe && !c.healUntil && !m.quiet && !duck && !nest && bt & BTN.FWD) bt |= BTN.SPRINT;
      // Held up: a hop gets it over most things, and after a while it looks for another way.
      m.stuck = Math.hypot(p.vx, p.vz) < (duck ? 0.35 : 0.7) && !p.vault ? m.stuck + ms : Math.max(0, m.stuck - ms * 2);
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
        else this.fail(m, now);
      }
    } else m.stuck = 0;

    // A bank is climbed with a jump.
    if (p.swim && m.legs && !m.legs[m.leg]?.wet) bt |= BTN.JUMP;
    // Nobody creeps up a step or over a wall.
    if (duck && !(bt & BTN.JUMP)) bt |= duck > 1 && (nest || go === null) ? BTN.PRONE : BTN.CROUCH;
    this.send(c, m, bt, yaw, pitch, ms);
  }

  /** Through a window or over a wall, with the keys of a person: straight at it, and a jump. False once it is behind. */
  private leap(c: Combatant, m: Mind, way: Stop[], now: number, dt: number, turn: number, ms: number) {
    const p = c.move, s = c.state, from = way[Math.max(0, m.step - 1)], to = way[m.step], l = Math.hypot(to.x - from.x, to.z - from.z) || 1, nx = (to.x - from.x) / l, nz = (to.z - from.z) / l;
    const along = (p.x - from.x) * nx + (p.z - from.z) * nz, side = Math.abs((p.x - from.x) * nz - (p.z - from.z) * nx);
    m.leapAt ||= now;
    if (p.grounded && !p.vault && along > l - 0.55 && Math.abs(p.y - to.y) < 0.8) { m.leapAt = 0; m.stuck = 0; m.mark = { x: p.x, z: p.z, t: now }; if (m.step < way.length - 1) m.step++; else m.way = null; return false; }
    // Down on the other side and off the sill, though not where it meant to: it looks around from there.
    if (p.grounded && !p.vault && along > 0.95 && p.y < Math.max(from.y, to.y) + 0.35 && now - m.leapAt > 300) { m.leapAt = 0; m.stuck = 0; m.mark = { x: p.x, z: p.z, t: now }; m.way = m.legs = m.ticket = null; m.wants = !!m.goal; return false; }
    if (now - m.leapAt > 3500 || (p.grounded && along < -2)) { m.leapAt = 0; this.paths!.nav.avoid(from); m.way = m.legs = m.ticket = null; m.wants = !!m.goal; return false; }
    // First in front of it, then straight over.
    const line = side < 0.2 || along > 0.25 || !p.grounded, go = line ? Math.atan2(-nx, -nz) : Math.atan2(-(from.x - p.x), -(from.z - p.z));
    const yaw = wrap(s.yaw + within(wrap(go - s.yaw), Math.max(turn, 5) * dt)), pitch = s.pitch + within(-s.pitch, turn * dt), faces = Math.abs(wrap(go - yaw)) < 0.25;
    // On the way down it holds back, to land where it looked.
    const far = !p.grounded && !p.vault && p.y > to.y + 0.3 ? along - l : -1;
    this.send(c, m, (faces && far < -0.25 ? BTN.FWD : 0) | (faces && far > 0 ? BTN.BACK : 0) | (faces && line && along < l - 0.6 ? BTN.JUMP : 0), yaw, pitch, ms); return true;
  }

  /** Up or down a ladder, with the same keys as a person: towards the rungs, or away from them. */
  private climb(c: Combatant, m: Mind, r: Rung, now: number, dt: number, turn: number, ms: number) {
    const p = c.move, s = c.state, out = (p.x - r.x) * r.nx + (p.z - r.z) * r.nz, side = Math.abs((p.x - r.x) * r.nz - (p.z - r.z) * r.nx);
    if (!p.climb && !p.vault && p.grounded && (r.up ? p.y > r.y1 - 0.4 : p.y < r.y0 + 0.9 && now - m.rungAt > 400)) {
      m.rung = null; m.stuck = 0; m.mark = { x: p.x, z: p.z, t: now };
      if (m.way?.[m.step]?.rung !== r) { m.way = m.legs = m.ticket = null; m.wants = !!m.goal; } else if (m.step < m.way.length - 1) m.step++; else m.way = null;
      return;
    }
    let go = Math.atan2(r.nx, r.nz), bt = 0; if (!r.up) go = Math.atan2(-r.nx, -r.nz);
    // First in line with it, then straight at it.
    if (!p.climb && !p.vault && side > 0.3) { const k = r.up ? 0.65 : Math.min(-0.7, out); go = Math.atan2(-(r.x + r.nx * k - p.x), -(r.z + r.nz * k - p.z)); }
    const yaw = wrap(s.yaw + within(wrap(go - s.yaw), Math.max(turn, 4) * dt)), pitch = s.pitch + within((p.climb && r.up ? 0.5 : 0) - s.pitch, turn * dt);
    if (Math.abs(wrap(go - yaw)) < 0.5) bt = BTN.FWD;
    // On a slope the lowest rung can hang too high to step on.
    if (r.up && p.grounded && !p.climb && p.y < r.y0 - 0.5 && out < 0.85 && side < 0.45) bt |= BTN.JUMP;
    // It missed it and walked on underneath.
    if (r.up && !p.climb && !p.vault && p.grounded && out < -1 && p.y < r.y1 - 1.5) { m.rung = null; this.paths!.nav.avoid({ x: r.x + r.nx * 0.6, y: r.y0, z: r.z + r.nz * 0.6 }); m.way = m.legs = m.ticket = null; m.wants = !!m.goal; return; }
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
