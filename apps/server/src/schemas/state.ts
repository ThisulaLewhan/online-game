import { MAX_HP } from "@dropzone/shared";
import { schema, t, type SchemaType } from "@colyseus/schema";

/** Everything here is visible to every client in the room. Ammo and inventory are sent privately instead. */
export const PlayerState = schema({
  id: t.string(),
  name: t.string(),
  /** played by the computer */
  bot: t.boolean().default(false),
  slot: t.uint8(),
  /** plays as the woman of their outfit instead of the man */
  woman: t.boolean().default(false),
  /** which of the LOOKS they picked: clothes, skin and hair */
  look: t.uint8().default(0),
  ready: t.boolean().default(false),
  /** their browser has finished building the chosen map */
  loaded: t.boolean().default(false),
  connected: t.boolean().default(true),
  /** took part in the current match */
  inMatch: t.boolean().default(false),
  /** left the running match for the lobby of the same room, and may go back in */
  out: t.boolean().default(false),
  /** jumps from the plane together with this player: the id of whoever leads, which can be their own, or "" */
  lead: t.string().default(""),
  /** in the air beside that leader, who does the flying for both */
  tow: t.boolean().default(false),
  alive: t.boolean().default(false),
  x: t.float32().default(0),
  y: t.float32().default(0),
  z: t.float32().default(0),
  yaw: t.float32().default(0),
  pitch: t.float32().default(0),
  hp: t.uint8().default(MAX_HP),
  armor: t.uint8().default(0),
  helmet: t.uint8().default(0),
  /** which vest and helmet is worn: 0 none, 1 light, 2 heavy */
  vest: t.uint8().default(0),
  lid: t.uint8().default(0),
  /** wearing a ghillie suit */
  suit: t.boolean().default(false),
  /** head lamp on, or the headlights while driving */
  lamp: t.boolean().default(false),
  /** vehicle and seat, or "" on foot */
  ride: t.string().default(""),
  seat: t.uint8().default(0),
  /** room time (ms) at which a team mate finishes reviving this player, 0 when nobody is */
  help: t.float64().default(0),
  weapon: t.string().default("fists"),
  /** a grenade, stone or flare gun in hand instead of the weapon, or "", and whether the arm is back to throw it */
  held: t.string().default(""),
  cook: t.boolean().default(false),
  flags: t.uint16().default(0),
  kills: t.uint8().default(0),
  deaths: t.uint8().default(0),
  /** what the mode ranks by: kills, or guns completed in gun game */
  score: t.uint8().default(0),
  team: t.uint8().default(0),
  /** zombie nights: 2 while a zombie is on to them, 1 while they only search */
  hunt: t.uint8().default(0),
  /** zombie waves: points to spend, the dead put down so far, and which machines were used (see PERKS) */
  points: t.uint32().default(0),
  slain: t.uint16().default(0),
  perks: t.uint8().default(0),
  /** room time (ms) of the next respawn, 0 when none is due */
  backAt: t.float64().default(0),
  /** room time of the last elimination */
  fell: t.float64().default(0),
  /** just respawned and cannot be hurt yet */
  safe: t.boolean().default(false),
}, "PlayerState");
export type PlayerState = SchemaType<typeof PlayerState>;

export const LootState = schema({
  kind: t.string(),
  n: t.uint16(),
  x: t.float32(),
  y: t.float32(),
  z: t.float32(),
}, "LootState");
export type LootState = SchemaType<typeof LootState>;

export const VehicleState = schema({
  kind: t.string(),
  x: t.float32(), y: t.float32(), z: t.float32(),
  yaw: t.float32().default(0), pitch: t.float32().default(0), roll: t.float32().default(0),
  steer: t.float32().default(0),
  /** metres per second forwards */
  speed: t.float32().default(0),
  hp: t.uint16().default(0),
  /** percent */
  fuel: t.uint8().default(100),
  wreck: t.boolean().default(false),
  /** room time until which its alarm goes, or 0 */
  alarm: t.float64().default(0),
  /** who sits where; the first seat drives */
  s0: t.string().default(""), s1: t.string().default(""), s2: t.string().default(""), s3: t.string().default(""),
}, "VehicleState");
export type VehicleState = SchemaType<typeof VehicleState>;

export const SmokeState = schema({ x: t.float32(), y: t.float32(), z: t.float32(), /** room time it went off */ at: t.float64() }, "SmokeState");
export type SmokeState = SchemaType<typeof SmokeState>;

export const ZoneState = schema({
  x: t.float32().default(0),
  z: t.float32().default(0),
  r: t.float32().default(999),
  nx: t.float32().default(0),
  nz: t.float32().default(0),
  nr: t.float32().default(999),
  stage: t.uint8().default(0),
  shrinking: t.boolean().default(false),
  /** room time (ms) when the current wait or shrink ends */
  until: t.float64().default(0),
}, "ZoneState");

/** The spot everybody fights over in Hold the zone. */
export const HoldState = schema({
  x: t.float32().default(0), y: t.float32().default(0), z: t.float32().default(0),
  /** 0 when the mode has none */
  r: t.float32().default(0),
  /** side that holds it, see `sideOf`, or -1 */
  team: t.int8().default(-1),
  /** more than one side is on it, so nobody scores */
  fight: t.boolean().default(false),
  /** points it still gives before the next spot opens */
  left: t.uint8().default(0),
}, "HoldState");

/** Line of the plane that drops everyone in a royale. */
export const FlightState = schema({
  ax: t.float32().default(0), az: t.float32().default(0), bx: t.float32().default(0), bz: t.float32().default(0), y: t.float32().default(0),
  from: t.float64().default(0),
  /** 0 when there is no plane */
  ms: t.float32().default(0),
}, "FlightState");

/** A crate from the air; see AirDrop in the shared package. */
export const DropState = schema({ x: t.float32(), y: t.float32(), z: t.float32(), top: t.float32(), yaw: t.float32(), at: t.float64(), land: t.float64(), lit: t.float64().default(0) }, "DropState");
export type DropState = SchemaType<typeof DropState>;

/** A recall tower; see RecallTower in the shared package. */
export const TowerState = schema({ x: t.float32(), y: t.float32(), z: t.float32(), until: t.float64().default(0) }, "TowerState");
export type TowerState = SchemaType<typeof TowerState>;

/** A flare in the sky; see Flare in the shared package. */
export const FlareState = schema({ x: t.float32(), y: t.float32(), z: t.float32(), at: t.float64() }, "FlareState");
export type FlareState = SchemaType<typeof FlareState>;

/** Something a zombie left behind; see BOONS in the shared package. */
export const BoonState = schema({ k: t.string(), x: t.float32(), y: t.float32(), z: t.float32(), /** room time it is gone */ until: t.float64() }, "BoonState");
export type BoonState = SchemaType<typeof BoonState>;

/** Zombie waves. */
export const WaveState = schema({
  /** the wave that is on or comes next, 0 in other modes, and how many of it are left */
  n: t.uint16().default(0), left: t.uint16().default(0),
  /** room time at which it begins, 0 while it is on */
  at: t.float64().default(0),
  /** health of the warden in percent, 0 without one */
  boss: t.uint8().default(0),
  power: t.boolean().default(false),
  /** boards left on every window */
  boards: t.array("uint8"),
  /** the supply crate: where it stands, who paid, what it found and since when it is held out */
  crate: t.uint8().default(0), by: t.string().default(""), gun: t.string().default(""), out: t.float64().default(0),
  /** room time until which points count twice, and until which one hit is enough */
  double: t.float64().default(0), onehit: t.float64().default(0),
  boons: t.map(BoonState),
}, "WaveState");
export type WaveState = SchemaType<typeof WaveState>;

export const RoomState = schema({
  code: t.string(),
  phase: t.string().default("lobby"),
  map: t.string().default("island"),
  size: t.string().default("L"),
  mode: t.string().default("classic"),
  duration: t.uint8().default(25),
  target: t.uint8().default(0),
  squad: t.uint8().default(4),
  zombies: t.boolean().default(false),
  recall: t.boolean().default(true),
  bots: t.uint8().default(0),
  skill: t.uint8().default(1),
  hostId: t.string().default(""),
  /** ms since the room opened; clients timestamp snapshots with it */
  time: t.float64().default(0),
  /** room time when the match starts or started */
  startAt: t.float64().default(0),
  /** room time when the timer runs out, 0 without one */
  endAt: t.float64().default(0),
  /** points of every team */
  scores: t.array("uint16"),
  alive: t.uint8().default(0),
  zone: ZoneState,
  hold: HoldState,
  flight: FlightState,
  players: t.map(PlayerState),
  loot: t.map(LootState),
  /** doors that are open (1) or gone (2), by index; every other one is shut */
  doors: t.map("uint8"),
  /** light wooden things that a vehicle or a blast has broken, by number */
  broken: t.map("uint8"),
  /** lamps that were shot out, by number */
  dark: t.map("uint8"),
  /** zombies that were killed, by number. They lie there until the match is over */
  bodies: t.map("string"),
  vehicles: t.map(VehicleState),
  smokes: t.map(SmokeState),
  drops: t.map(DropState),
  flares: t.map(FlareState),
  /** recall towers of this match, by number */
  towers: t.map(TowerState),
  wave: WaveState,
}, "RoomState");
export type RoomState = SchemaType<typeof RoomState>;
