import * as THREE from "three";
import { FLAG, GRAVITY, clamp, lerp, smoothstep, wrapAngle, type GunId, type SightId, type WeaponId, EMOTE_S, type EmoteId } from "@dropzone/shared";
import type { Held } from "@/lib/throwables";
import { gunMaterial, gunWith, guns, itemGeo } from "../weapons/models";
import { BANDS, bodyGeo, material } from "./parts";
import { B, REST } from "./skin";
import { COVER } from "../world/vegetation";
import { coatOf, shagMaterial, type Shag } from "./ghillie";

/**
 * The rig is flat: every bone is posed directly in model space (facing -z), with two-bone IK for limbs.
 * That keeps feet planted, hands on the weapon, and the whole character in one draw call.
 */
const UA = 0.285, FA = 0.26, TH = 0.42, SH = 0.405;

const V = THREE.Vector3, Q = THREE.Quaternion;
type V3 = THREE.Vector3;

let chuteGeo: THREE.BufferGeometry | null = null;
export function parachute(band: number) {
  if (!chuteGeo) {
    const cells = 14, rows = 6, w = 6.4, d = 2.5, p: number[] = [], c: number[] = [], idx: number[] = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cells * 4; i++) {
      const u = i / (cells * 4) - 0.5, v = j / rows - 0.5, a = u * 1.75, puff = Math.abs(Math.sin(u * cells * Math.PI)) * 0.13;
      const R = w / 1.75 + puff + 0.22 * Math.cos(v * 2.6);
      p.push(Math.sin(a) * R, Math.cos(a) * R - 0.4, v * d);
      const k = Math.floor((u + 0.5) * cells * 0.999), m = k % 5 === 0 ? 1 : 0;
      c.push(m, m, m);
    }
    const W = cells * 4 + 1;
    for (let j = 0; j < rows; j++) for (let i = 0; i < W - 1; i++) { const a = j * W + i; idx.push(a, a + 1, a + W, a + 1, a + W + 1, a + W); }
    chuteGeo = new THREE.BufferGeometry();
    chuteGeo.setAttribute("position", new THREE.Float32BufferAttribute(p, 3)); chuteGeo.setAttribute("color", new THREE.Float32BufferAttribute(c, 3)); chuteGeo.setIndex(idx); chuteGeo.computeVertexNormals();
  }
  const g = new THREE.Group();
  const col = new THREE.Color(BANDS[band % BANDS.length]);
  const mat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.75, color: "#7c7a5c" });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uBand = { value: col };
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec3 color; varying float vB;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvB = color.r;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying float vB; uniform vec3 uBand;").replace("#include <color_fragment>", "diffuseColor.rgb = mix(diffuseColor.rgb, uBand*0.8, smoothstep(0.4,0.6,vB));");
  };
  const canopy = new THREE.Mesh(chuteGeo, mat); canopy.castShadow = true;
  const lp: number[] = [];
  for (let i = 0; i <= 8; i++) for (const v of [-1, 1]) { const a = (i / 8 - 0.5) * 1.72, R = 6.4 / 1.75; lp.push(Math.sin(a) * R, Math.cos(a) * R - 0.35, v * 1.1, (i < 4 ? -1 : 1) * 0.2, 0.05, 0); }
  const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute("position", new THREE.Float32BufferAttribute(lp, 3)), new THREE.LineBasicMaterial({ color: "#2b2b26" }));
  g.add(canopy, lines);
  g.position.y = 1.75;
  return g;
}

let spotParts: [THREE.PlaneGeometry, THREE.MeshBasicMaterial] | null = null;
function contactShadow() {
  if (spotParts) return spotParts;
  const cv = document.createElement("canvas"); cv.width = cv.height = 64;
  const c = cv.getContext("2d")!, g = c.createRadialGradient(32, 32, 2, 32, 32, 31);
  g.addColorStop(0, "rgba(0,0,0,0.62)"); g.addColorStop(0.5, "rgba(0,0,0,0.34)"); g.addColorStop(1, "rgba(0,0,0,0)");
  c.fillStyle = g; c.fillRect(0, 0, 64, 64);
  return (spotParts = [new THREE.PlaneGeometry(1.5, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })]);
}

export interface Pose {
  /** world velocity */
  vx: number; vz: number; vy: number;
  yaw: number; pitch: number; flags: number;
  /** 0 standing, 1 crouched, 2 lying down, and everything between while changing */
  stance: number;
  /** slope of the ground under someone lying down */
  tilt?: number;
  weapon: WeaponId; alive: boolean;
  /** metres free from a point along a direction, up to a limit: keeps the gun out of walls. Left out where nobody could see it. */
  room?: (from: THREE.Vector3, way: THREE.Vector3, max: number) => number;
  /** sitting in a vehicle */
  ride?: Seat | null;
  /** a grenade is held ready */
  cook?: boolean;
  /** what is in the hand instead of a gun */
  held?: Held | null;
  /** on the winners' stage: what they do, and for how many seconds already */
  emote?: { k: EmoteId; t: number } | null;
}
/** A seat, as the body needs to know it. Heights and places are relative to the point the server puts the player at. */
export interface Seat { yaw: number; pitch: number; roll: number; /** height of the hips */ hip: number; foot: [number, number, number]; /** how far the knees point out */ wide: number; lean: number; /** where a driver's hands go: right, left */ grips?: [[number, number, number], [number, number, number]] }

const t1 = new V(), t2 = new V(), t3 = new V(), t4 = new V(), tA = new V(), tB = new V(), tC = new V(), mtx = new THREE.Matrix4(), q1 = new Q(), q2 = new Q(), q3 = new Q(), qa = new Q(), qb = new Q(), AXIS = new V(1, 0, 0), UP = new V(0, 1, 0), FORE = new V(0, 0, 1), eul = new THREE.Euler();
const E = (x: number, y: number, z: number, o: THREE.EulerOrder = "YXZ") => q1.setFromEuler(eul.set(x, y, z, o));

/** How a hand turns, relative to the gun: around an upright grip, under the barrel, over the other hand. */
const turn = (x: number, y: number, z: number) => new Q().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
const GRIP_R = turn(1.25, 0, 0), GRIP_U = turn(0, 0.65, 1.75), GRIP_C = turn(1.05, -0.1, 0.1);

/** The muzzle of the model points along -x and its grip along +z. */
const FLARE_HOLD = new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V(0, 0, 1), new V(-1, 0, 0), new V(0, -1, 0)));

/** Ways of the hand with the knife: seconds, then right, up and back in metres. A stab waits for the right moment, a strike sweeps across. */
type Way = readonly (readonly [number, number, number, number])[];
const STAB: Way = [[0, 0.25, 1.2, -0.3], [0.3, 0.3, 1.6, -0.02], [0.44, 0.3, 1.62, 0], [0.56, 0.05, 1.34, -0.62], [0.74, 0.05, 1.32, -0.6], [0.95, 0.25, 1.2, -0.3]];
const SWING: Way = [[0, 0.25, 1.2, -0.3], [0.13, 0.52, 1.52, -0.1], [0.23, 0.16, 1.42, -0.62], [0.34, -0.28, 1.14, -0.4], [0.6, 0.25, 1.2, -0.3]], BACKHAND: Way = [[0, 0.25, 1.2, -0.3], [0.13, -0.26, 1.46, -0.3], [0.23, 0.14, 1.4, -0.62], [0.34, 0.52, 1.2, -0.22], [0.6, 0.25, 1.2, -0.3]];
const along = (w: Way, t: number) => { const i = Math.max(1, w.findIndex((k) => k[0] >= t)), a = w[i - 1], b = w[i], k = smoothstep(a[0], b[0], t); return [lerp(a[1], b[1], k), lerp(a[2], b[2], k), lerp(a[3], b[3], k)] as const; };

/** weapons whose recoil takes a moment to settle */
const SLOW = new Set<WeaponId>(["fists", "shotgun", "scout", "sniper", "magnum"]);
/** seconds to work the action by hand after a shot */
const ACTION: Partial<Record<WeaponId, number>> = { scout: 0.62, sniper: 0.85, shotgun: 0.45 };

/** The vest and pack of somebody's own outfit, as worn in the lobby. */
export const OWN = 9;

/** First person: where the eye is and how far the move from the shoulder to the sight has come. */
export interface View { pos: THREE.Vector3; quat: THREE.Quaternion; t: number; sight: SightId; /** the gun trails a turn by this much, in radians */ lagX: number; lagY: number }

/**
 * A faint outline of your own soldier where leaves or tall grass cover it, and nowhere else: those mark their pixels in
 * the stencil buffer. Only your own body is drawn this way, so it never shows more of the world or of other players.
 * It is drawn after the world and before the body itself: whatever is not covered is simply painted over.
 */
let traceMat: THREE.ShaderMaterial | null = null;
const traced = () => (traceMat ??= new THREE.ShaderMaterial({
  depthFunc: THREE.GreaterDepth, depthWrite: false, fog: false,
  stencilWrite: true, stencilRef: COVER, stencilFunc: THREE.EqualStencilFunc,
  // The lighter of the two colours wins, so limbs that overlap do not add up.
  blending: THREE.CustomBlending, blendEquation: THREE.MaxEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
  vertexShader: `#include <common>
    #include <skinning_pars_vertex>
    varying vec3 vN, vP;
    void main(){
      #include <beginnormal_vertex>
      #include <skinbase_vertex>
      #include <skinnormal_vertex>
      #include <defaultnormal_vertex>
      #include <begin_vertex>
      #include <skinning_vertex>
      #include <project_vertex>
      vN = transformedNormal; vP = -mvPosition.xyz;
      // Pulled towards the eye: ground and blades touching the body do not count as cover.
      float d = length(mvPosition.xyz); gl_Position = projectionMatrix*vec4(mvPosition.xyz*max(d - 0.4, 0.1)/d, 1.0);
    }`,
  fragmentShader: `varying vec3 vN, vP;
    void main(){
      float rim = 1.0 - abs(dot(normalize(vN), normalize(vP)));
      gl_FragColor = vec4(vec3(0.55, 0.68, 0.7)*(0.03 + 0.17*rim*rim*rim), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
}));

/** Joint angles of a leg over one whole step, in degrees at every tenth of it from touching the ground: a walk, a run and a sprint. The foot leaves the ground at `off`. */
const LEG = [
  { off: 0.6, hip: [28, 22, 12, 2, -7, -12, -3, 15, 28, 31], knee: [5, 17, 14, 6, 6, 14, 38, 60, 45, 14] },
  { off: 0.37, hip: [34, 27, 14, 0, -10, -6, 10, 32, 46, 44], knee: [18, 38, 38, 24, 20, 42, 80, 100, 78, 38] },
  { off: 0.28, hip: [38, 26, 8, -8, -16, -4, 22, 50, 62, 52], knee: [22, 36, 30, 18, 28, 70, 112, 118, 85, 42] },
];
const round = (k: number[], u: number) => { const f = (u - Math.floor(u)) * 10, i = Math.floor(f), t = f - i, a = k[(i + 9) % 10], b = k[i % 10], c = k[(i + 1) % 10], d = k[(i + 2) % 10]; return 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); };
const DEG = Math.PI / 180;
/** Where such a leg has its foot, `u` of the way through its swing: ahead of the hip, below it, and the lean of the shin. */
function swung(g: (typeof LEG)[number], u: number, out: { x: number; y: number; shin: number }) {
  const p = g.off + u * (1 - g.off), h = round(g.hip, p) * DEG, s = h - round(g.knee, p) * DEG;
  out.x = TH * Math.sin(h) + SH * Math.sin(s); out.y = TH * Math.cos(h) + SH * Math.cos(s); out.shin = s; return out;
}
const sw1 = { x: 0, y: 0, shin: 0 }, sw2 = { x: 0, y: 0, shin: 0 };

export class Soldier {
  readonly group = new THREE.Group();
  /** tilts the whole body for lying down, falling and dying */
  private body = new THREE.Group();
  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private gun = new THREE.Mesh(new THREE.BufferGeometry(), gunMaterial);
  /** a grenade, a stone or the flare gun in the right hand */
  private item: THREE.Mesh | null = null; private itemKind: Held | "knife" | null = null; private grab = 0;
  private chute: THREE.Group | null = null;
  private weapon: WeaponId = "fists"; private sight: SightId | null = null;
  private phase = 0; private aim = 0; private run = 0; private ground = 1; private legYaw = 0; private dead = 0; private kick = 0; private clock = Math.random() * 10;
  /** how far the gun is held upright because something is in front of it */
  private tuck = 0;
  private reload = 0; private heal = 0; private lean = 0; private strafe = 0; private backs = false; private busyAim = 0; private chuteOpen = 0;
  /** climbing over something: how much of the pose, whether it is under way, and the edge under the hands: height above the feet, distance gone past it, height at the start */
  private vault = 0; private over = false; private edge = 0; private gone = 0; private high = 0;
  /** 1 right after changing weapon, 0 once the new one is up */
  private swap = 0;
  /** seconds since the last shot of a gun worked by hand */
  private action = 9;
  /** knees giving way on landing, as a damped spring */
  private dip = 0; private dipV = 0; private fell = 0; private pace = 0; private forward = false; private side = 1;
  private climb = 0; private rung = 0; private kneel = 0; private wind = 0; private tossed = 9; private hurt = 0; private seated = 0;
  private armor = 0; private lid = 0;
  private arms: THREE.BufferGeometry | null = null; private whole: THREE.BufferGeometry; private armCount: number; private shadows: boolean;
  /** fires on each footfall */
  /** in the water 0..1, how far the body is laid forward, and the arm strokes so far */
  private wet = 0; private swimLean = 0; private stroke = 0;
  onStep: (() => void) | null = null;
  readonly muzzle = new THREE.Vector3();
  private spot: THREE.Mesh | null = null;
  private trace: THREE.SkinnedMesh | null = null;
  private suit: Shag | null = null; private shag: THREE.SkinnedMesh | null = null;

  /** `look` picks the outfit, `band` the colour of the armbands, helmet stripe and parachute. */
  constructor(readonly look: number, readonly band = look, shadows = true, spot = false, readonly woman = false) {
    const made = bodyGeo(look, band, 0, 0, woman);
    this.whole = made.geo; this.armCount = made.arms; this.shadows = shadows;
    this.bones = REST.map(([x, y, z]) => { const b = new THREE.Bone(); b.position.set(x, y, z); return b; });
    this.mesh = new THREE.SkinnedMesh(made.geo, material(made.pattern));
    this.mesh.add(...this.bones);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.gun.castShadow = shadows; this.mesh.receiveShadow = true;
    this.gun.visible = false; this.gun.frustumCulled = false;
    this.body.add(this.mesh, this.gun);
    this.group.add(this.body);
    if (spot) { this.spot = new THREE.Mesh(...contactShadow()); this.spot.rotation.x = -Math.PI / 2; this.spot.position.y = 0.05; this.group.add(this.spot); }
  }

  /** Call when this character fires. */
  shoot() { this.kick = 1; this.busyAim = 0.6; if (ACTION[this.weapon]) this.action = 0; }

  /** Call when this character lets go of a grenade. */
  /** The arm whips forward from wherever it was. */
  toss() { this.tossed = 0; this.tossFrom.copy(this.handWas); }
  private tossFrom = new THREE.Vector3(0.3, 1.4, -0.2); private handWas = new THREE.Vector3(0.3, 1.4, -0.2);
  /** The knife comes out for one quiet stab or one strike. Strikes alternate between the two sides. */
  knife(kind: "stab" | "slash") { this.cut = 0; this.cutLen = kind === "stab" ? 0.95 : 0.6; if (kind === "stab") this.cutPath = STAB; else { this.cutPath = this.cutPath === SWING ? BACKHAND : SWING; } }
  private cutX = 0; private cut = 9; private cutLen = 0; private cutPath = STAB;
  /** Where the thing in the hand is in the world, or null while none is drawn. */
  itemAt() { return this.item?.visible ? this.item.getWorldPosition(new THREE.Vector3()) : null; }
  /** Puts on what the server says this player wears: 0 nothing, 1 light, 2 heavy, 3 elite. As a vest, OWN is the one that belongs to the outfit. */
  wear(armor: number, lid: number, suit: Shag | null = null) {
    if (armor === this.armor && lid === this.lid && suit === this.suit) return;
    this.armor = armor; this.lid = lid; this.suit = suit;
    const made = bodyGeo(this.look, this.band, armor === OWN ? 3 : armor === 3 ? 4 : armor, lid === 3 ? 4 : lid, this.woman), close = !!this.arms && this.mesh.geometry === this.arms;
    const coat = suit ? coatOf(made.geo, suit) : null;
    this.whole = coat?.whole ?? made.geo; this.armCount = made.arms; this.mesh.geometry = this.whole;
    this.arms?.dispose(); this.arms = null;
    if (coat) {
      if (!this.shag) { this.shag = new THREE.SkinnedMesh(coat.shag, shagMaterial()); this.shag.bind(this.mesh.skeleton, this.mesh.bindMatrix); this.shag.frustumCulled = false; this.shag.castShadow = this.shadows; this.shag.receiveShadow = true; this.shag.renderOrder = this.mesh.renderOrder; this.body.add(this.shag); }
      this.shag.geometry = coat.shag;
    }
    if (this.shag) this.shag.visible = !!coat;
    if (close) this.firstPerson(true);
  }

  /** Outlines the covered parts of this body. For the player's own soldier only. */
  outline(on: boolean) {
    if (on && !this.trace) {
      this.trace = new THREE.SkinnedMesh(this.mesh.geometry, traced());
      this.trace.bind(this.mesh.skeleton, this.mesh.bindMatrix);
      this.trace.frustumCulled = false; this.trace.renderOrder = 1; this.body.add(this.trace);
    }
    if (!this.trace) return;
    this.trace.visible = on; this.trace.geometry = this.mesh.geometry;
    if (on) { this.mesh.renderOrder = this.gun.renderOrder = 2; if (this.shag) this.shag.renderOrder = 2; }
  }

  /** Shows only arms and weapon, drawn in front of everything so a wall close by cannot cut through them. */
  firstPerson(on: boolean) {
    if (on === (this.mesh.geometry === this.arms)) return;
    if (on && !this.arms) {
      const g = (this.arms = new THREE.BufferGeometry());
      for (const [k, a] of Object.entries(this.whole.attributes)) g.setAttribute(k, a);
      g.setDrawRange(0, this.armCount);
    }
    this.mesh.geometry = on ? this.arms! : this.whole;
    if (this.shag) this.shag.visible = !on && !!this.suit;
    for (const m of [this.mesh, this.gun]) {
      m.castShadow = on ? false : this.shadows; m.renderOrder = on ? -5 : 0;
      m.onBeforeRender = on ? (r) => r.getContext().depthRange(0, 0.12) : () => {};
      m.onAfterRender = on ? (r) => r.getContext().depthRange(0, 1) : () => {};
    }
  }

  private set(b: number, p: THREE.Vector3, q: THREE.Quaternion) { this.bones[b].position.copy(p); this.bones[b].quaternion.copy(q); }

  /** Places a two-segment limb. `pole` is where the joint bends to; `sign` is -1 for knees, 1 for elbows. */
  private limb(a: number, b: number, root: THREE.Vector3, target: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, sign: number) {
    const d = t1.copy(target).sub(root);
    let len = d.length();
    const max = (l1 + l2) * 0.998;
    if (len > max) { target.copy(root).addScaledVector(d, max / len); d.multiplyScalar(max / len); len = max; }
    d.divideScalar(len || 1);
    const x = (l1 * l1 - l2 * l2 + len * len) / (2 * len), h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
    const side = t2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
    const mid = t3.copy(root).addScaledVector(d, x).addScaledVector(side, h);
    const zAxis = t4.copy(side).multiplyScalar(sign);
    this.set(a, root, this.basis(mid.clone().sub(root).normalize().negate(), zAxis, q2));
    this.set(b, mid, this.basis(target.clone().sub(mid).normalize().negate(), zAxis, q2));
  }
  private basis(y: THREE.Vector3, zHint: THREE.Vector3, out: THREE.Quaternion) {
    const x = new V().crossVectors(y, zHint).normalize(), z = new V().crossVectors(x, y);
    return out.setFromRotationMatrix(mtx.makeBasis(x, y, z));
  }

  update(dt: number, s: Pose, view?: View) {
    dt = Math.min(dt, 0.1);
    this.clock += dt;
    const ease = (v: number, to: number, r: number) => lerp(v, to, 1 - Math.exp(-r * dt));
    this.cut += dt;
    const cutting = this.cut < this.cutLen && s.alive && !s.ride && !(s.flags & (FLAG.CLIMB | FLAG.SWIM | FLAG.DOWN));
    // Everything else is out of the hands for that long.
    if (cutting) s = { ...s, weapon: "fists", held: null, cook: false, flags: s.flags & ~(FLAG.BUSY | FLAG.AIM) };
    const hand = cutting ? "knife" as const : s.held ?? null, f = s.flags, falling = !!(f & FLAG.FREEFALL), chute = !!(f & FLAG.CHUTE), gnd = !!(f & FLAG.GROUND);
    const sight = view?.sight ?? null;
    if (s.weapon !== this.weapon || sight !== this.sight) {
      if (s.weapon !== this.weapon) { this.swap = 1; this.action = 9; }
      this.weapon = s.weapon; this.sight = sight;
      if (s.weapon !== "fists") this.gun.geometry = (sight ? gunWith(s.weapon, sight) : guns()[s.weapon]).geo;
    }
    const over = !!(f & FLAG.VAULT) && s.alive;
    const climbing = !!(f & FLAG.CLIMB) && s.alive, swims = !!(f & FLAG.SWIM) && s.alive, down = !!(f & FLAG.DOWN) && s.alive && !swims, busy = !!(f & FLAG.BUSY) && s.alive, ride = s.alive ? s.ride ?? null : null;
    this.climb = ease(this.climb, climbing ? 1 : 0, 12); this.kneel = ease(this.kneel, busy ? 1 : 0, 9); this.hurt = ease(this.hurt, down ? 1 : 0, 7); this.wind = ease(this.wind, s.cook ? 1 : 0, s.cook ? 9 : 7); this.seated = ride ? 1 : 0;
    this.wet = ease(this.wet, swims ? 1 : 0, 7);
    this.tossed += dt;
    // Some things need both hands; the weapon is away while they last.
    const armed = this.weapon !== "fists" && !climbing && !swims && !down && !busy && !over && !ride?.grips, model = armed ? (sight ? gunWith(this.weapon as GunId, sight) : guns()[this.weapon as GunId]) : null;
    const speed = Math.hypot(s.vx, s.vz), sprint = f & FLAG.SPRINT && speed > 4.8 ? 1 : 0;
    this.busyAim = Math.max(0, this.busyAim - dt);
    this.aim = ease(this.aim, f & FLAG.AIM || this.busyAim > 0 ? 1 : 0, 13);
    this.run = ease(this.run, sprint, 8);
    // Landing: the faster the fall, the deeper the knees give.
    if (gnd && this.fell < -2.5 && s.alive) this.dipV += Math.min(11, -this.fell) * 0.62;
    this.fell = gnd ? 0 : Math.min(this.fell, s.vy);
    this.dipV += (-190 * this.dip - 19 * this.dipV) * dt; this.dip = clamp(this.dip + this.dipV * dt, -0.03, 0.3);
    this.ground = ease(this.ground, gnd ? 1 : 0, gnd ? 18 : 10);
    this.reload = ease(this.reload, f & FLAG.RELOAD ? 1 : 0, 9);
    this.heal = ease(this.heal, f & FLAG.HEAL ? 1 : 0, 7);
    this.kick = Math.max(0, this.kick - dt * (SLOW.has(this.weapon) ? 3.4 : 9));
    this.swap = Math.max(0, this.swap - dt * 3.2);
    this.action += dt;
    if (ride) this.group.quaternion.setFromEuler(eul.set(ride.pitch, ride.yaw, ride.roll, "YXZ")).multiply(q2.setFromAxisAngle(UP, wrapAngle(s.yaw - ride.yaw)));
    else this.group.rotation.set(0, s.yaw, 0);
    if (this.spot) this.spot.visible = gnd && !ride;

    // movement relative to facing: x right, z back
    const c = Math.cos(s.yaw), n = Math.sin(s.yaw), rx = s.vx * c - s.vz * n, rz = s.vx * n + s.vz * c;
    if (s.alive) { this.pace = ease(this.pace, -rz, 6); this.dead = 0; }
    // Someone running goes down on their face, someone standing goes over backwards.
    else { if (!this.dead) { this.forward = this.pace > 1.8; this.side = Math.sin(this.clock * 7) > 0 ? 1 : -1; } this.dead = Math.min(1, this.dead + dt * 1.2); }
    const buckle = smoothstep(0, 0.34, this.dead), topple = smoothstep(0.12, 0.86, this.dead) ** 1.5;
    const moving = speed > 0.25 && s.alive ? 1 : 0;
    let dir = moving ? Math.atan2(-rx, -rz) : 0, back = 1;
    // Somebody going almost straight sideways must not switch between stepping forwards and backwards all the time.
    this.backs = !!moving && Math.abs(dir) > (this.backs ? 1.4 : 1.8);
    if (this.backs) { dir = wrapAngle(dir + Math.PI); back = -1; }
    const st = ride || swims ? 0 : Math.max(s.stance, this.kneel), pr = clamp(st - 1, 0, 1), up = 1 - pr;
    if (pr > 0.4) dir = 0;
    if (ride) this.legYaw = clamp(wrapAngle(ride.yaw - s.yaw), -1.7, 1.7); else this.legYaw += wrapAngle(dir - this.legYaw) * (1 - Math.exp(-10 * dt));
    // Weight is carried over the balls of the feet: a little forward whichever way they go and while they stand, more the faster they go ahead.
    // Leaning the other way when going backwards or sideways would push the belly out in front of the shoulders.
    const poise = !s.alive || ride || swims || climbing || down || falling || chute ? 0 : this.weapon === "fists" ? 0.035 : moving ? 0.1 : 0.075;
    this.lean = ease(this.lean, Math.max((-rz / 7) * 0.24, poise) * up, 7); this.strafe = ease(this.strafe, (rx / 7) * 0.12 * up, 7);
    // The first push says how high the edge is: the body is thrown just far enough to clear it.
    if (over && !this.over) { this.edge = this.high = clamp((s.vy * s.vy) / (2 * GRAVITY) - 0.07, 0.3, 2.1); this.gone = 0; }
    if (!over && this.over) this.swap = Math.max(this.swap, 0.7);
    this.over = over;
    if (over) { this.edge -= s.vy * dt; if (this.edge < 0.25) this.gone += speed * dt; }
    this.vault = ease(this.vault, over ? 1 : 0, over ? 16 : 9);
    /** 1 hanging from the edge at arm's length, 0 with the body level with it */
    const hang = smoothstep(0.35, 1.25, this.edge), vault = this.vault;

    // Feet on the ground stay where they are: the step can only be as long as the legs allow, so past that the steps come faster.
    // Walking always has a foot down, running has moments with none.
    const gait = clamp((speed - 2.4) / 2, 0, 1), low1 = Math.min(1, st) * up;
    const fast = clamp((speed - 4.4) / 2.2, 0, 1), across = ride ? 0 : Math.abs(Math.sin(this.legYaw)), stepped = speed < 2.3 ? lerp(0.62, 0.55, clamp((speed - 1.2) / 1.1, 0, 1)) : speed < 4.3 ? lerp(0.55, 0.32, (speed - 2.3) / 2) : lerp(0.32, 0.25, fast);
    // Sideways the steps are shorter and quicker, or the legs would cross.
    const duty = lerp(stepped, Math.min(stepped, 0.4), across);
    const reach = lerp(lerp(0.74, 0.88, gait), 0.72, low1) * (1 - 0.54 * across), cyc = Math.min(speed < 2.4 ? lerp(1.12, 0.82, speed / 2.4) : lerp(lerp(0.82, 0.64, gait), 0.54, fast), reach / Math.max(0.1, speed * duty));
    const before = this.phase;
    if (moving && gnd) this.phase += (dt / cyc) * back;
    if (moving && gnd && Math.floor(before * 2) !== Math.floor(this.phase * 2)) this.onStep?.();

    const cr = lerp(low1, 1 - hang, vault), amp = moving * this.ground * clamp(speed / 0.8, 0, 1) * (1 - vault);
    const stride = Math.min(speed * cyc * duty, reach);
    // Still and low: down on the right knee.
    const knee = cr * (1 - amp) * this.ground * (1 - vault) * (1 - this.kneel * 0.4);
    const air = (1 - this.ground) * (1 - vault) * (ride || swims || climbing ? 0 : 1);
    const beat = this.phase * Math.PI * 2, cosb = Math.cos(beat), sinb = Math.sin(beat);
    // Standing around: breathing, weight moving from one leg to the other, a look to the side now and then.
    const idle = (1 - amp) * up * this.ground * (s.alive ? 1 : 0), breathe = Math.sin(this.clock * 1.7) * 0.007, shift = Math.sin(this.clock * 0.53) * 0.017 * idle * (1 - this.aim * 0.7);
    const glance = Math.sin(this.clock * 0.41) * Math.max(0, Math.sin(this.clock * 0.17)) * 0.5 * idle * (1 - this.aim);
    // Walking is lowest with both feet down, running in the middle of each step.
    const bob = amp * lerp(0.016, lerp(0.03, 0.034, this.run), gait) * -Math.cos((this.phase - lerp(0.05, duty * 0.5, gait)) * Math.PI * 4);
    const sag = Math.max(this.dip, buckle * (1 - topple) * 0.34 * up);
    const hips = new V(this.strafe * 0.12 + shift + sinb * lerp(this.woman ? 0.017 : 0.022, 0.012, gait) * amp * up + Math.sin(this.rung * Math.PI * 2) * 0.035 * this.climb, 0.951 - cr * 0.386 - knee * 0.075 - lerp(0.03, 0.052, gait) * amp * (1 - cr) + bob - air * 0.03 - sag - Math.abs(shift) * 0.4, cr * 0.1 - knee * 0.04 + sag * 0.3 - vault * (1 - hang) * 0.12);

    if (ride) hips.set(0, ride.hip, 0.04);
    // On the winners' stage: how far into it, and the beat of the dance, two steps a second.
    const em = s.emote?.k, et = s.emote?.t ?? 0, act = em ? smoothstep(0, 0.22, et) * (1 - smoothstep(EMOTE_S[em] - 0.25, EMOTE_S[em], em === "dance" ? 0 : et)) : 0;
    const step2 = et * Math.PI * 2, bar = et % 8, spin = em === "dance" ? smoothstep(6, 7.6, bar) : 0, jump = em === "flip" ? clamp((et - 0.32) / 0.78, 0, 1) : 0;
    if (em === "dance") { hips.x += Math.sin(step2) * 0.075 * act; hips.y -= (0.045 + Math.abs(Math.sin(step2)) * 0.045) * act; }
    else if (em === "cheer") hips.y -= Math.max(0, -Math.sin(step2 * 1.4)) * 0.12 * act;
    else if (em === "flip") hips.y -= (Math.sin(clamp(et / 0.32, 0, 1) * Math.PI) * 0.24 + Math.sin(clamp((et - 1.06) / 0.34, 0, 1) * Math.PI) * 0.2);
    else if (em === "flex") hips.y -= 0.03 * act;
    if (this.climb > 0.01) this.rung += (s.vy * dt) / 0.6;
    // Swimming: upright and paddling on the spot, stretched out when moving. The shoulders stay where they are.
    const glide = clamp(speed / 2.2, 0, 1), wet = this.wet;
    this.swimLean = ease(this.swimLean, lerp(0.22, 1.12, glide), 5);
    if (swims) { const was = this.stroke; this.stroke += dt * lerp(0.55, 0.62 + speed * 0.09, glide); if (glide > 0.3 && Math.floor(was) !== Math.floor(this.stroke)) this.onStep?.(); }
    const tip = this.swimLean * wet;

    // Lying down turns the whole figure face down: its own "up" then points ahead and its front at the ground.
    const slope = (s.tilt ?? 0) * pr;
    this.body.rotation.set(-Math.PI / 2 * pr + slope, 0, 0);
    this.body.position.set(0, 0.19 * pr, 1.15 * pr).applyAxisAngle(AXIS, slope);
    if (tip > 0.001) { this.body.rotation.x -= tip; this.body.position.y += 1.45 * (1 - Math.cos(tip)) - 0.05 * wet; this.body.position.z += 1.45 * Math.sin(tip); }
    // Knocked down: dragging along on one side.
    if (this.hurt > 0.01) { this.body.rotation.z = 0.32 * this.hurt * pr; this.body.position.y += 0.03 * this.hurt * pr; }
    if (this.dead > 0) {
      const fall = topple * up, way = this.forward ? -1 : 1;
      this.body.rotation.x += fall * 1.52 * way; this.body.rotation.y = fall * 0.4 * this.side; this.body.rotation.z = fall * 0.12 * this.side;
      this.body.position.y += (this.forward ? 0.17 : 0.2) * fall + Math.sin(clamp((this.dead - 0.8) / 0.2, 0, 1) * Math.PI) * 0.03 * up;
      this.body.position.z += fall * 0.35 * way;
    }
    if (spin) this.body.rotation.y = spin * Math.PI * 2;
    if (em === "cheer") this.body.position.y += Math.max(0, Math.sin(step2 * 1.4)) * 0.26 * act;
    if (jump > 0 && jump < 1) {
      // over backwards, turning about the middle of the body
      const a = smoothstep(0.04, 0.96, jump) * Math.PI * 2;
      this.body.rotation.x += a; this.body.position.y += 3.4 * jump * (1 - jump) + 0.95 * (1 - Math.cos(a)); this.body.position.z -= 0.95 * Math.sin(a);
    }
    const inv = q3.copy(this.body.quaternion).invert();
    /** a point given relative to the feet, in the turned frame of the body */
    const flat = (x: number, y: number, z: number) => new V(x, y, z).sub(this.body.position).applyQuaternion(inv);

    // torso
    const long = armed && model!.hold !== "cup", blade = armed ? -(long ? 0.46 : 0.12) * Math.max(this.aim, 0.5) * (1 - this.run * 0.6) * (1 - topple) : 0;
    const curl = sag * 1.1 + buckle * (1 - topple) * 0.3, limp = topple * this.side;
    // The hips turn with the leading leg and drop on the side of the free one; the shoulders turn against them.
    const tw = -amp * cosb * lerp(0.07, 0.17, gait) * (armed ? 0.6 : 1);
    // The chest looks where the gun does, or follows the legs a little while nothing is aimed at. Knees and feet turn only a little
    // way towards where the player goes, never far from the chest, and hips and spine lie between the two, so no part of the body is wrung.
    const chestY = blade * up + (ride ? 0 : this.legYaw * 0.16 * (1 - this.aim)), face = ride ? this.legYaw : clamp(clamp(this.legYaw * 0.5, -0.38, 0.38) + chestY * 0.3 * amp, chestY - 0.6, chestY + 0.6), hipY0 = ride ? face * 0.9 : lerp(chestY, face, 0.6);
    const tuck = air * (1 - Math.min(1, Math.abs(s.vy) / 4));
    const hipsQ = new Q().copy(E(-this.lean * 0.4 - sag * 0.6 - vault * (1 - hang) * 0.35 - tuck * 0.12, hipY0 + blade * 0.25 * idle + amp * up * cosb * lerp(0.1, 0.17, gait), -this.strafe * 0.3 + shift * 2.2 + amp * up * sinb * lerp(this.woman ? 0.075 : 0.05, 0.04, gait) + Math.sin(this.rung * Math.PI * 2) * 0.07 * this.climb));
    const bend = cr * (1 - knee * 0.55) * (1 - vault) + vault * (1 - hang) * 1.5;
    const spineQ = new Q().copy(E(-this.lean * 0.9 - bend * 0.38 - this.run * 0.06 - air * 0.1 - tuck * 0.14 - curl + pr * 0.14, (ride ? this.legYaw * 0.3 + blade * 0.5 * up : (hipY0 + chestY) / 2) + tw * 0.4 + limp * 0.15, -this.strafe + tw * pr - shift * 1.4));
    if (ride) spineQ.multiply(q2.setFromEuler(eul.set(-ride.lean, 0, 0)));
    const pit = s.pitch * lerp(0.25, 0.55, this.aim) * lerp(1, 0.2, pr);
    // leaning into the gun, and pushed back a little by each shot
    const chestQ = new Q().copy(E(-this.lean * 1.05 - bend * 0.34 - this.run * 0.08 - air * 0.12 - tuck * 0.14 - this.aim * 0.07 * up + this.kick * 0.045 + pit + breathe - this.heal * 0.12 - curl * 0.8 + pr * 0.24, chestY + tw + limp * 0.25, -this.strafe * 1.1));
    const spine = new V(0, 0.14, 0).applyQuaternion(hipsQ).add(hips);
    const chest = new V(0, 0.18, 0).applyQuaternion(spineQ).add(spine);
    const at = (x: number, y: number, z: number) => new V(x, y - 1.28, z).applyQuaternion(chestQ).add(chest);
    this.set(B.hips, hips, hipsQ); this.set(B.spine, spine, spineQ); this.set(B.chest, chest, chestQ);
    // The cheek goes down to the stock when aiming a long gun.
    const cheek = long ? this.aim * up * (1 - this.reload * 0.7) : 0;
    const headP = at(cheek * 0.016, 1.525 + breathe * 0.3, -cheek * 0.012), headQ = new Q().copy(E(s.pitch * 0.75 * (1 - topple) - this.heal * 0.35 - this.reload * 0.3 - curl * 0.6 + pr * 1.25 + tip * 0.85 + topple * (this.forward ? 0.35 : -0.2), blade * 0.12 + glance + limp * 0.7, -this.strafe * 0.3 - cheek * 0.17));
    this.set(B.head, headP, headQ);

    // legs
    const hipY = 0.951 - lerp(0.03, 0.052, gait) - 0.04;
    const rise = clamp(s.vy / 5, -1, 1);
    for (const [side, th, sh, ft] of [[1, B.thR, B.shR, B.fR], [-1, B.thL, B.shL, B.fL]] as const) {
      const root = new V(side * (this.woman ? 0.092 : 0.095), -0.04, 0).applyQuaternion(hipsQ).add(hips);
      let ph = (this.phase + (side > 0 ? 0 : 0.5)) % 1; if (ph < 0) ph += 1;
      const front = 0.5 - 0.09 * gait, off = lerp(0.88, 0.72, gait), heel = lerp(0.36, 0.12, gait);
      let along: number, lift = 0, toe: number, ahead = 0;
      if (ph < duty) {
        // down on the heel, flat, then rolling off over the ball of the foot
        const u = ph / duty; along = front - u; toe = heel * Math.max(0, 1 - u / 0.22) - off * smoothstep(0.5, 1, u) ** 1.3; lift = 0.13 * Math.sin(Math.max(0, -toe));
      } else {
        // The free leg follows the angles of real hips and knees, set to begin and end where the ground has the foot.
        const u = (ph - duty) / (1 - duty), slow = gait < 1, [g1, g2, k] = slow ? [LEG[0], LEG[1], gait] : [LEG[1], LEG[2], fast];
        const at = (v: number) => { swung(g1, v, sw1); if (k > 0) { swung(g2, v, sw2); sw1.x = lerp(sw1.x, sw2.x, k); sw1.y = lerp(sw1.y, sw2.y, k); sw1.shin = lerp(sw1.shin, sw2.shin, k); } return sw1; };
        const x0 = at(0).x, x1 = at(1).x, now = at(u), low = 1 - cr * 0.55;
        const x = now.x - lerp(x0, x1, u), leave = smoothstep(0, 0.22, u), land = smoothstep(0.76, 1, u), line = lerp(0.13 * Math.sin(off), 0, smoothstep(0, 0.8, u)) + Math.sin(Math.PI * u ** 0.78) * 0.09;
        along = front - 1 + u; ahead = x * low;
        lift = lerp(line, lerp(line, Math.max(0.012, hipY - now.y - 0.095), leave * (1 - land)), 1 - cr);
        toe = lerp(lerp(-off, now.shin + lerp(-0.25, 0.1, smoothstep(0, 0.6, u)), leave), heel, land);
      }
      // Heels, toes and high knees belong to walking ahead. A side step only lifts the foot and sets it down flat.
      ahead *= 1 - across * 0.85; toe *= 1 - across * 0.75; lift = lerp(lift, Math.min(lift, 0.1), across);
      const d = (along * stride + ahead) * amp, sy = Math.sin(this.legYaw), cy = Math.cos(this.legYaw), py = Math.sin(face), pc = Math.cos(face), right = side > 0 ? 1 : 0;
      const wide = lerp(0.03, 0.055, cr), stag = (1 - amp) * (side > 0 ? 0.13 : -0.1) * (0.6 + cr);
      toe = lerp(toe * amp, right * -1.05, knee); lift = lift * amp + 0.13 * Math.sin(right * 1.05) * knee;
      // Each foot keeps to its own line along the way it goes, and to its own side of the body.
      const line = side * (0.1 + wide * (1 - amp * 0.6)), foot = new V(line * (cy + 1.9 * Math.abs(sy)) - sy * d, 0.095 + lift, -cy * d - line * sy * 0.9 * (1 - across * 0.6) + lerp(stag + 0.02, right ? 0.36 : -0.2, knee));
      // Neither foot ever comes over to the other's side.
      if (!ride && across > 0.05) foot.x = side * Math.max(foot.x * side, 0.07 * across);
      if (air > 0.02) {
        // Off the ground: one knee drives up with the other leg stretched behind, both tuck at the top, then reach for the ground.
        const r = rise * 0.5 + 0.5, split = lerp(0.45, 1, clamp(Math.abs(this.pace) / 4, 0, 1)), sway = chute ? Math.sin(this.clock * 1.3 + side) * 0.05 : 0;
        foot.lerp(right ? t1.set(0.12, hips.y - lerp(0.78, 0.5, r) + tuck * 0.06, lerp(-0.2, -0.32, r) * split + sway) : t1.set(-0.12, hips.y - lerp(0.74, 0.78, r) + tuck * 0.24, lerp(0.02, 0.36, r) * split + 0.1 * tuck + sway), air * 0.96);
        toe = lerp(toe, right ? lerp(0.12, -0.3, r) : lerp(-0.1, -1, r), air);
      }
      if (vault > 0.01) {
        // Hanging: one foot pushes off the wall. Level with the edge: knees come up, the right leg goes over first, then both reach down.
        const down = smoothstep(0.45, 1.3, this.gone);
        const x = side * lerp(0.13, 0.17, 1 - hang), y = lerp(lerp(right ? 0.36 : 0.3, 0.12, down), right ? 0.42 : 0.12, hang), z = lerp(lerp(right ? -0.42 : 0.2, right ? -0.22 : 0.12, down), right ? -0.3 : 0.08, hang);
        foot.lerp(t1.set(x, y, z), vault); toe = lerp(toe, lerp(right ? 0.1 : -0.8, right ? 0.5 : -0.6, hang), vault);
      }
      if (pr > 0) {
        // crawling: one knee at a time is drawn up to the side
        const pull = amp * Math.max(0, Math.sin((this.phase + (side > 0 ? 0 : 0.5)) * Math.PI * 2));
        foot.lerp(new V(side * (0.17 + pull * 0.1), 0.1 + pull * 0.26, 0.04), pr); toe = lerp(toe, -0.95, pr);
      }
      if (topple > 0) { foot.lerp(new V(side * 0.2, side === this.side ? 0.32 : 0.1, side === this.side ? -0.1 : 0.03), topple * up); toe = lerp(toe, -0.7, topple); }
      if (ride) { const [x, y, z] = ride.foot; foot.set(side * x * cy + z * sy, y, z * cy - side * x * sy); toe = 0; }
      if (this.climb > 0.01) {
        // one foot on each rung, left and right in turn
        const u = this.rung + (side > 0 ? 0 : 0.5), v = u - Math.floor(u);
        foot.lerp(new V(side * 0.13, 0.2 + (1 - v) * 0.42, -0.3), this.climb); toe = lerp(toe, 0.25, this.climb);
      }
      if (em === "dance") foot.y += Math.max(0, side * Math.sin(step2)) * 0.1 * act;
      if (jump > 0 && jump < 1) { const k = Math.sin(jump * Math.PI); foot.lerp(t1.set(side * 0.12, hips.y - 0.5, -0.22), k * 0.9); }
      if (wet > 0.01) {
        // a slow kick, both legs almost straight
        const kick = Math.sin((this.stroke * 2 + (side > 0 ? 0 : 0.5)) * Math.PI * 2);
        foot.lerp(new V(side * 0.13, hips.y - lerp(0.68, 0.78, glide) + Math.abs(kick) * 0.05, 0.1 + kick * lerp(0.16, 0.2, glide)), wet); toe = lerp(toe, -0.9, wet);
      }
      const pole = new V(-py + side * (ride ? ride.wide : 0) + side * (0.12 + cr * 0.35 + pr * 1.6 + topple * 1.4 + sag * 1.2 - knee * 0.25), 0, -pc);
      this.limb(th, sh, root, foot, TH, SH, pole, -1);
      this.set(ft, foot, q2.setFromEuler(eul.set(toe, face - side * 0.16 * (1 - amp), 0, "YXZ")));
    }

    // weapon and arms
    const broad = this.woman ? 0.155 : 0.18, shR = at(broad, 1.425, 0.004), shL = at(-broad, 1.425, 0.004);
    const handR = new V(), handL = new V(), sw = cosb * amp;
    const wristR = qa.identity(), wristL = qb.identity();
    let held = false;
    /** hanging arms: which way the upper arm points, and where the hand is */
    const upR = new V(), upL = new V(), restR = new V(9, 9, 9), restL = new V(9, 9, 9);
    if (armed && model) {
      const eye = at(0, 1.655, -0.02), one = model.hold === "cup", low = this.swap * this.swap;
      const aimQ = new Q().copy(E(s.pitch + this.kick * 0.06, 0, 0));
      // the sight line sits just under the eye, the stock in the shoulder
      const aimP = (one ? new V(0.02, -model.eye.y - 0.012, -0.47) : new V(0.078, -model.eye.y - 0.004, -0.265)).add(new V(0, 0, this.kick * 0.045)).applyQuaternion(aimQ).add(eye);
      // At a run the gun is carried across the chest: it swings from side to side with the shoulders and bounces on every step.
      const pump = -Math.cos((this.phase - 0.24) * Math.PI * 4) * amp * this.run;
      const lowQ = new Q().setFromEuler(eul.set(lerp(-0.5, 0.35, this.run) + sw * 0.03 + pump * 0.07, lerp(one ? 0.15 : 0.62, one ? 0.3 : 1.05, this.run) + sw * 0.13 * this.run, lerp(0.1, 0.45, this.run) - sw * 0.1 * this.run, "YXZ"));
      const lowP = at(one ? 0.09 : 0.15, lerp(1.17, 1.21, this.run) + breathe, one ? -0.32 : -0.25).add(new V(sw * lerp(0.025, 0.065, this.run), Math.abs(sw) * 0.012 + pump * 0.022, -Math.abs(sw) * 0.03 * this.run));
      const k = smoothstep(0, 1, this.aim * (1 - this.heal) * (1 - this.reload * 0.45) * (1 - low * 0.8));
      const gp = lowP.lerp(aimP, k), gq = lowQ.slerp(aimQ, k);
      if (low > 0) { gp.add(t1.set(0.02, -0.17 * low, 0.05 * low)); gq.multiply(q2.setFromEuler(eul.set(-0.7 * low, 0, -0.3 * low))); }
      if (this.reload > 0.01) gq.multiply(q2.setFromEuler(eul.set(0.3 * this.reload, 0, -0.35 * this.reload)));
      if (pr > 0) {
        const lie = smoothstep(0.15, 1, pr), aimed = Math.max(this.aim, 0.6) * (1 - moving * 0.5);
        gp.lerp(flat(lerp(0.2, 0.06, aimed) + sw * 0.05, lerp(0.16, 0.32, aimed) + clamp(s.pitch, -0.3, 0.5) * 0.12, (one ? -0.92 : -0.72) + this.kick * 0.04), lie);
        gq.slerp(new Q().copy(inv).multiply(E(clamp(s.pitch, -0.5, 0.7) * aimed + this.kick * 0.05, (1 - aimed) * 0.5, 0)), lie);
        if (this.reload > 0.01) gq.multiply(q2.setFromEuler(eul.set(0, 0, -0.4 * this.reload * lie)));
      }
      if (view && view.t > 0) {
        // Through the sight: the gun hangs from the camera, so the reticle and the glass stay lined up.
        const vt = view.t, home = q2.setFromAxisAngle(UP, -s.yaw).premultiply(inv), local = (p: THREE.Vector3) => p.applyQuaternion(view.quat).add(view.pos).sub(this.group.position).applyAxisAngle(UP, -s.yaw).sub(this.body.position).applyQuaternion(inv);
        const busy = Math.max(this.reload, this.heal, low), relief = one ? 0.42 : this.sight === "iron" ? 0.26 : 0.2, hold = breathe * 0.12;
        const vq = home.clone().multiply(view.quat).multiply(q1.setFromEuler(eul.set(this.kick * 0.022 + view.lagY * 0.5 - busy * 0.35, view.lagX * 0.5, -view.lagX * 0.8 - busy * 0.3, "YXZ")));
        const sink = local(new V(-model.eye.x + sw * 0.004 + view.lagX * 0.05 + busy * 0.03, -model.eye.y + hold - Math.abs(sw) * 0.004 - busy * 0.13 - this.dip * 0.2, -relief - model.eye.z + this.kick * (one ? 0.05 : 0.032)));
        gp.lerp(sink, vt); gq.slerp(vq, vt);
        shR.lerp(local(new V(0.2, -0.27, 0.1)), vt); shL.lerp(local(new V(-0.2, -0.27, 0.02)), vt);
      }
      // With a wall closer than the muzzle, the gun is drawn in and turned up as far as it takes to stay on this side of it.
      let want = 0;
      if (s.room && !ride && !(view && view.t > 0)) {
        const world = (v: THREE.Vector3) => v.applyQuaternion(this.body.quaternion).add(this.body.position).applyQuaternion(this.group.quaternion).add(this.group.position);
        const hold = world(tA.copy(gp)), tip = world(tB.copy(model.muzzle).applyQuaternion(gq).add(gp)), foot = this.group.position;
        // from the middle of the body, at the height of the hands, out to the end of the barrel
        const from = tC.set(foot.x, hold.y, foot.z), way = tip.sub(from), long = way.length() + 0.05, grip = Math.hypot(hold.x - foot.x, hold.z - foot.z);
        // Two lines, one on each side: turning the gun up also moves it sideways a little, and a post beside it must not be in the way then.
        way.divideScalar(long - 0.05 || 1);
        const ox = -way.z * 0.13, oz = way.x * 0.13; from.x += ox; from.z += oz;
        let free = s.room(from, way, long); from.x -= 2 * ox; from.z -= 2 * oz; free = Math.min(free, s.room(from, way, long));
        if (free < long) want = Math.acos(clamp((free - 0.1 - grip) / Math.max(0.1, long - grip), 0, 1)) / lerp(1.45, 1.2, smoothstep(0.15, 1, pr));
      }
      this.tuck = ease(this.tuck, clamp(want, 0, 1), want > this.tuck ? 70 : 7);
      if (this.tuck > 0.004) {
        const k = this.tuck, lie = smoothstep(0.15, 1, pr);
        gp.lerp(at(one ? 0.1 : 0.13, one ? 1.3 : 1.16, one ? -0.2 : -0.17).lerp(flat(0.14, 0.22, -0.5), lie), k);
        gq.slerp(new Q().copy(E(1.45, 0.12, 0)).slerp(new Q().copy(inv).multiply(E(1.2, 0.1, 0)), lie), k);
      }
      this.gun.position.copy(gp); this.gun.quaternion.copy(gq);
      this.muzzle.copy(model.muzzle).applyQuaternion(gq).add(gp);
      held = true;
      wristR.copy(gq).multiply(GRIP_R); handR.set(0.034, 0.006, 0.088);
      if (model.hold === "under") { wristL.copy(gq).multiply(GRIP_U); handL.copy(model.fore).add(t1.set(-0.045, -0.034, 0.036)); }
      else if (model.hold === "grip") { wristL.copy(gq).multiply(GRIP_R); handL.copy(model.fore).add(t1.set(-0.034, 0.024, 0.09)); }
      else { wristL.copy(gq).multiply(GRIP_C); handL.set(-0.052, -0.022, 0.062); }
      const work = ACTION[this.weapon], step = work ? clamp((this.action - 0.14) / work, 0, 1) : 1;
      if (step > 0 && step < 1) {
        // Bolt: up to the handle, back, forward, down to the grip again. Pump: the left hand slides the fore-end.
        const pull = Math.sin(clamp((step - 0.25) / 0.5, 0, 1) * Math.PI), reach = smoothstep(0, 0.22, step) * (1 - smoothstep(0.78, 1, step));
        if (this.weapon === "shotgun") handL.z += Math.sin(step * Math.PI) * 0.09; else handR.lerp(t1.set(0.086, 0.078, 0.1 + pull * 0.085), reach);
      }
      handR.applyQuaternion(gq).add(gp); handL.applyQuaternion(gq).add(gp);
      if (this.reload > 0.01) {
        const cycle = (Math.sin(this.clock * 6.2) + 1) / 2, m = model.mag.clone().add(t1.set(-0.03, -0.03, 0.05)).applyQuaternion(gq).add(gp), belt = view && view.t > 0.5 ? m.clone().add(t2.set(-0.1, -0.28, 0.08)) : at(-0.08, 1.08, -0.2);
        handL.lerp(m.lerp(belt, smoothstep(0.35, 0.85, cycle)), this.reload);
      }
      if (this.heal > 0.01) handL.lerp(at(0.16, 1.28 + Math.sin(this.clock * 5) * 0.05, -0.26), this.heal);
    } else {
      const guard = this.aim, slow = 0.02 * Math.sin(this.clock * 1.7);
      for (const [h, side] of [[handR, 1], [handL, -1]] as const) {
        const sgn = sw * side * -1;
        // Running arms are bent at a right angle: the hand comes up in front of the chest and goes back past the hip.
        const run = gait * amp, fore = sgn * 0.5 + 0.5, sh = side > 0 ? shR : shL;
        // The arm swings from the shoulder, further back than ahead, and the elbow closes as the hand comes forward.
        const lift = lerp(0.03 + lerp(-0.4, 0.3, fore) * amp, lerp(-0.92, 0.42, fore) * lerp(0.86, 1, this.run), run), bent = lerp(0.22 + 0.2 * fore * amp + slow, lerp(1.5, 1.95, fore), run), out = lerp(0.13, 0.2, run) + idle * 0.02, cross = lerp(0.1, lerp(0.12, 0.5, fore), run);
        const up1 = (side > 0 ? upR : upL).set(side * Math.sin(out), -Math.cos(lift), -Math.sin(lift)).normalize().applyQuaternion(chestQ);
        const relax = new V(side * (Math.sin(out) - cross), -Math.cos(lift + bent), -Math.sin(lift + bent)).normalize().applyQuaternion(chestQ).multiplyScalar(FA).addScaledVector(up1, UA).add(sh);
        (side > 0 ? restR : restL).copy(relax);
        const guardP = at(side * 0.12, 1.42, side > 0 ? -0.26 - Math.sin(this.kick * Math.PI) * 0.32 : -0.34);
        h.copy(relax).lerp(guardP, guard);
        if (pr > 0) h.lerp(flat(side * 0.24, 0.07, -0.72 + sw * side * 0.16), pr);
        if (this.heal > 0.01) h.lerp(at(side * 0.06, 1.25 + side * Math.sin(this.clock * 5) * 0.04, -0.28), this.heal);
      }
      // Arms swing up with the jump and spread for balance on the way down.
      if (air > 0.05) { const r = rise * 0.5 + 0.5; handR.lerp(at(lerp(0.46, 0.27, r), lerp(1.24, 1.42, r), lerp(-0.12, -0.36, r)), air * 0.85); handL.lerp(at(lerp(-0.48, -0.3, r), lerp(1.3, 1.16, r), lerp(-0.1, 0.12, r)), air * 0.85); }
      if (vault > 0.01) {
        // Hands stay on the edge while the body rises past it. Something low takes one hand, the other arm keeps the balance.
        const grip = vault * (1 - smoothstep(0.4, 0.85, this.gone)), y = clamp(this.edge + 0.05, 0.05, 2), z = -0.4 + Math.min(0.75, this.gone);
        handR.lerp(t1.set(0.21, y, z), grip); handL.lerp(this.high > 0.95 ? t1.set(-0.21, y, z) : at(-0.42, 1.28, -0.16), grip);
      }
    }
    if (this.climb > 0.01) for (const [h, side] of [[handR, 1], [handL, -1]] as const) {
      const u = this.rung + (side > 0 ? 0.5 : 0), v = u - Math.floor(u);
      h.lerp(t1.set(side * 0.17, 1.38 + (1 - v) * 0.42, -0.4), this.climb);
    }
    if (wet > 0.01) for (const [h, side] of [[handR, 1], [handL, -1]] as const) {
      // Breast stroke: reach ahead, pull out to the sides, back under the chest.
      const u = this.stroke - Math.floor(this.stroke), a = u * Math.PI * 2, reach = (1 + Math.cos(a)) / 2, wide = Math.max(0, Math.sin(a));
      h.lerp(at(side * lerp(0.36 + 0.12 * Math.sin(a), 0.1 + 0.44 * wide, glide), lerp(1.16, lerp(1.28, 1.86, reach), glide), lerp(-0.3 - 0.05 * Math.cos(a), -0.24, glide)), wet);
    }
    if (ride?.grips) { handR.set(...ride.grips[0]); handL.set(...ride.grips[1]); }
    if (this.kneel > 0.01) { const w = Math.sin(this.clock * 5.5) * 0.045; handR.lerp(at(0.09, 1.0 + w, -0.42), this.kneel); handL.lerp(at(-0.09, 0.98 - w * 0.6, -0.4), this.kneel); }
    if (act > 0) {
      const b = Math.sin(step2), pump = Math.sin(step2 * 2);
      if (em === "dance") {
        // four beats of punches ahead, two of arms waving overhead, two turning round with the arms out
        if (bar < 4) { handR.lerp(at(0.24, 1.42 + b * 0.16, -0.34), act); handL.lerp(at(-0.24, 1.42 - b * 0.16, -0.34), act); }
        else if (bar < 6) { handR.lerp(at(0.24 + b * 0.16, 1.92, -0.06), act); handL.lerp(at(-0.24 + b * 0.16, 1.92, -0.06), act); }
        else { handR.lerp(at(0.6, 1.5 + pump * 0.05, -0.05), act); handL.lerp(at(-0.6, 1.5 - pump * 0.05, -0.05), act); }
      } else if (em === "cheer") { handR.lerp(at(0.3, 1.96 + pump * 0.03, -0.06), act); handL.lerp(at(-0.3, 1.96 - pump * 0.03, -0.06), act); }
      else if (em === "flip") { const k = jump > 0 && jump < 1 ? 1 : 0; handR.lerp(at(0.22, k ? 1.15 : 1.6, -0.34), act); handL.lerp(at(-0.22, k ? 1.15 : 1.6, -0.34), act); }
      else if (em === "flex") {
        // both arms up, then pressed together in front
        const low = smoothstep(1.5, 1.8, et), tight = pump * 0.012;
        handR.lerp(at(lerp(0.36, 0.1, low), lerp(1.72, 1.14, low) + tight, lerp(-0.06, -0.33, low)), act); handL.lerp(at(lerp(-0.36, -0.1, low), lerp(1.72, 1.14, low) + tight, lerp(-0.06, -0.33, low)), act);
      } else if (em === "salute") handR.lerp(at(0.13, 1.67, -0.13), act);
      else if (em === "clap") { const o = 0.035 + Math.abs(Math.sin(et * 11)) * 0.12; handR.lerp(at(o, 1.3, -0.34), act); handL.lerp(at(-o, 1.3, -0.34), act); }
    }
    // Hurt people hold their side with one hand and pull with the other.
    if (this.hurt > 0.01) handL.lerp(at(0.05, 1.1, -0.15), this.hurt);
    this.grab = ease(this.grab, s.held && s.alive && !climbing && !ride?.grips ? 1 : 0, 12);
    if (this.grab > 0.01) handR.lerp(s.held === "flare" ? at(0.2, 1.36, -0.46) : at(0.25, 1.2, -0.3), this.grab);
    const thrown = clamp(this.tossed / 0.62, 0, 1), swing = Math.max(this.wind, 1 - thrown);
    if (swing > 0.01 && s.alive && !climbing) {
      if (thrown < 1) {
        // One curve: from behind the head, over the shoulder and through to the front, then back to rest.
        const u = smoothstep(0, 0.42, thrown), top = at(0.24, 1.98, -0.08), end = at(0.06, 1.12, -0.56);
        const whip = this.tossFrom.clone().multiplyScalar((1 - u) * (1 - u)).addScaledVector(top, 2 * u * (1 - u)).addScaledVector(end, u * u);
        handR.lerp(whip, 1 - smoothstep(0.55, 1, thrown));
      } else { const k = this.wind * this.wind * (3 - 2 * this.wind); handR.lerp(at(0.36, 1.7, 0.16).addScaledVector(at(0.42, 1.45, -0.1).sub(at(0.36, 1.7, 0.16)), 4 * k * (1 - k) * 0.5), k); }
      if (held) wristR.slerp(chestQ, swing);
    }
    if (cutting) {
      const [x, y, z] = along(this.cutPath, this.cut), k = Math.min(1, this.cut / 0.08, (this.cutLen - this.cut) / 0.16);
      this.grab = 1; handR.lerp(at(x, y, z), k); this.cutX = x;
      // From behind the other hand goes over its mouth.
      if (this.cutPath === STAB) handL.lerp(at(-0.04, 1.5, -0.52), smoothstep(0.05, 0.3, this.cut) * (1 - smoothstep(0.7, 0.92, this.cut)));
    }
    this.handWas.copy(handR);
    if (chute) { handR.set(0.2, 2.02, -0.08); handL.set(-0.2, 2.02, -0.08); }
    if (falling) { const w = Math.sin(this.clock * 9) * 0.03; handR.set(0.62, 1.62 + w, -0.12); handL.set(-0.62, 1.62 - w, -0.12); }
    if (this.dead > 0) { const k = smoothstep(0.08, 0.7, this.dead), z = this.forward ? -0.12 : 0.1; handR.lerp(at(0.5, 1.3 + (this.side > 0 ? 0.3 : 0), z), k); handL.lerp(at(-0.42, 1.55 - (this.side > 0 ? 0.35 : 0), z), k); }
    const loose = falling || chute || this.dead > 0;
    this.gun.visible = armed && !falling && !chute && this.dead < 0.3;
    if (hand !== this.itemKind && (hand || this.item)) {
      this.itemKind = hand;
      if (!this.item) { this.item = new THREE.Mesh(new THREE.BufferGeometry(), gunMaterial); this.item.frustumCulled = false; this.item.castShadow = this.gun.castShadow; this.body.add(this.item); }
      if (hand) this.item.geometry = itemGeo(hand === "flare" ? "flare-held" : hand);
    }
    if (this.item) {
      this.item.visible = !!hand && this.grab > 0.4 && !loose && !climbing && (cutting || this.tossed > 0.62);
      // Models lie on their base. The flare gun is one on its side: it is turned upright, muzzle ahead.
      if (cutting) { this.item.quaternion.copy(chestQ).multiply(this.cutPath === STAB ? E(-0.12, 0, 0) : E(-0.1, -this.cutX * 2, 1.2)); this.item.position.copy(handR).add(t4.set(0, 0, -0.08).applyQuaternion(this.item.quaternion)); }
      else if (s.held === "flare") { this.item.quaternion.copy(FLARE_HOLD); this.item.position.copy(handR).add(t4.set(0.03, 0.08, -0.17)); }
      else { this.item.quaternion.identity(); this.item.position.set(handR.x - 0.01, handR.y + lerp(0.015, 0.06, swing), handR.z - lerp(0.1, 0.03, swing)); }
    }
    const near = view ? view.t : 0;
    // An arm that only swings bends exactly where its own angles put the elbow.
    const easy = (h: V3, rest: V3) => Math.exp(-h.distanceToSquared(rest) / 0.006);
    this.limb(B.uaR, B.faR, shR, handR, UA, FA, new V(lerp(0.5, 0.9, pr), lerp(-0.85, -0.35, pr), lerp(0.35, -0.5, pr)).lerp(t4.set(0.7, -0.7, 0.3), near).lerp(t4.set(1, -0.12, 0.05), em === "flex" || em === "salute" ? act : 0).lerp(upR, easy(handR, restR)), 1);
    this.set(B.hR, handR, held && !loose ? wristR : this.bones[B.faR].quaternion);
    this.limb(B.uaL, B.faL, shL, handL, UA, FA, new V(lerp(-0.4, -0.9, pr), lerp(-0.9, -0.35, pr), lerp(0.15, -0.5, pr)).lerp(t4.set(-0.6, -0.8, 0.2), near).lerp(t4.set(-1, -0.12, 0.05), em === "flex" ? act : 0).lerp(upL, easy(handL, restL)), 1);
    const free = Math.max(this.reload, this.heal);
    this.set(B.hL, handL, held && !loose ? wristL.slerp(this.bones[B.faL].quaternion, free * 0.7) : this.bones[B.faL].quaternion);

    // Fingers close around what they hold, clench on the run and hang half open otherwise.
    const fist = Math.max(gait * amp * 0.75, this.climb, vault, this.aim * (armed ? 0 : 1), chute ? 1 : 0, em === "cheer" || em === "flex" || em === "dance" ? act : 0, ride?.grips ? 1 : 0), open = em === "clap" || em === "salute" ? act : Math.max(wet, falling ? 1 : 0, air * (vault < 0.1 && !chute ? 0.6 : 0));
    for (const [h, k, m, side] of [[B.hR, B.kR, B.tR, 1], [B.hL, B.kL, B.tL, -1]] as const) {
      const g = held && !loose ? (side > 0 ? 1 : 1 - free * 0.5) : fist, a = lerp(lerp(0.3, 0.55, g), 0.05, open), b = lerp(lerp(0.4, 1.45, g), 0.1, open), hq = this.bones[h].quaternion;
      const kq = q3.copy(hq).multiply(q2.setFromAxisAngle(FORE, -side * a)), kp = t1.set(0, -0.098, 0).applyQuaternion(hq).add(this.bones[h].position);
      this.set(k, kp, kq); this.set(m, t2.set(0, -0.036, 0).applyQuaternion(kq).add(kp), hq.clone().multiply(q2.setFromAxisAngle(FORE, -side * (a + b))));
    }

    if (falling) { this.body.rotation.x = -1.25; this.body.position.set(0, 0.75, 0.75); }
    this.chuteOpen = chute ? Math.min(1, this.chuteOpen + dt * 2.2) : Math.max(0, this.chuteOpen - dt * 2.5);
    if (this.chuteOpen > 0 && s.alive) {
      if (!this.chute) { this.chute = parachute(this.band); this.group.add(this.chute); }
      const o = this.chuteOpen;
      this.chute.visible = true;
      if (chute) { this.chute.scale.set(0.25 + 0.75 * o, 0.5 + 0.5 * o, 0.3 + 0.7 * o); this.chute.rotation.set(this.lean * 0.5 + Math.sin(this.clock * 1.3) * 0.03, 0, this.strafe * -1.5 + Math.sin(this.clock) * 0.04); this.chute.position.y = 1.75; }
      else { this.chute.scale.set(o, o * 0.5, o); this.chute.rotation.x = 1.2 * (1 - o); this.chute.position.y = 1.75 * o; }
    } else if (this.chute) this.chute.visible = false;
  }
  /** World position of the muzzle after update(). */
  muzzleWorld(out: THREE.Vector3) { this.group.updateMatrixWorld(true); return this.body.localToWorld(out.copy(this.muzzle)); }
  dispose() { this.arms?.dispose(); this.mesh.skeleton.dispose(); this.group.removeFromParent(); }
}
