import * as THREE from "three";
import { FLAG, clamp, lerp, smoothstep, wrapAngle, type GunId, type SightId, type WeaponId } from "@dropzone/shared";
import { gunMaterial, gunWith, guns } from "../weapons/models";
import { B, BANDS, REST, bodyGeo, material } from "./parts";

/**
 * The rig is flat: every bone is posed directly in model space (facing -z), with two-bone IK for limbs.
 * That keeps feet planted, hands on the weapon, and the whole character in one draw call.
 */
const UA = 0.285, FA = 0.26, TH = 0.42, SH = 0.405;

const V = THREE.Vector3, Q = THREE.Quaternion;

let chuteGeo: THREE.BufferGeometry | null = null;
function parachute(band: number) {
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
  const col = new THREE.Color(BANDS[band % 6]);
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
  /** sitting in a vehicle */
  ride?: Seat | null;
  /** a grenade is held ready */
  cook?: boolean;
}
/** A seat, as the body needs to know it. Heights and places are relative to the point the server puts the player at. */
export interface Seat { yaw: number; pitch: number; roll: number; /** height of the hips */ hip: number; foot: [number, number, number]; /** how far the knees point out */ wide: number; lean: number; /** where a driver's hands go: right, left */ grips?: [[number, number, number], [number, number, number]] }

const t1 = new V(), t2 = new V(), t3 = new V(), t4 = new V(), mtx = new THREE.Matrix4(), q1 = new Q(), q2 = new Q(), q3 = new Q(), qa = new Q(), qb = new Q(), AXIS = new V(1, 0, 0), UP = new V(0, 1, 0), eul = new THREE.Euler();
const E = (x: number, y: number, z: number, o: THREE.EulerOrder = "YXZ") => q1.setFromEuler(eul.set(x, y, z, o));

/** How a hand turns, relative to the gun: around an upright grip, under the barrel, over the other hand. */
const turn = (x: number, y: number, z: number) => new Q().setFromEuler(new THREE.Euler(x, y, z, "YXZ"));
const GRIP_R = turn(1.25, 0, 0), GRIP_U = turn(0, 0.65, 1.75), GRIP_C = turn(1.05, -0.1, 0.1);

/** weapons whose recoil takes a moment to settle */
const SLOW = new Set<WeaponId>(["fists", "shotgun", "scout", "sniper", "magnum"]);
/** seconds to work the action by hand after a shot */
const ACTION: Partial<Record<WeaponId, number>> = { scout: 0.62, sniper: 0.85, shotgun: 0.45 };

/** First person: where the eye is and how far the move from the shoulder to the sight has come. */
export interface View { pos: THREE.Vector3; quat: THREE.Quaternion; t: number; sight: SightId; /** the gun trails a turn by this much, in radians */ lagX: number; lagY: number }

export class Soldier {
  readonly group = new THREE.Group();
  /** tilts the whole body for lying down, falling and dying */
  private body = new THREE.Group();
  private mesh: THREE.SkinnedMesh;
  private bones: THREE.Bone[];
  private gun = new THREE.Mesh(new THREE.BufferGeometry(), gunMaterial);
  private chute: THREE.Group | null = null;
  private weapon: WeaponId = "fists"; private sight: SightId | null = null;
  private phase = 0; private aim = 0; private run = 0; private ground = 1; private legYaw = 0; private dead = 0; private kick = 0; private clock = Math.random() * 10;
  private reload = 0; private heal = 0; private lean = 0; private strafe = 0; private busyAim = 0; private chuteOpen = 0; private vault = 0;
  /** 1 right after changing weapon, 0 once the new one is up */
  private swap = 0;
  /** seconds since the last shot of a gun worked by hand */
  private action = 9;
  /** knees giving way on landing, as a damped spring */
  private dip = 0; private dipV = 0; private fell = 0; private pace = 0; private forward = false; private side = 1;
  private climb = 0; private rung = 0; private kneel = 0; private wind = 0; private tossed = 9; private hurt = 0; private seated = 0;
  private armor = 3; private lid = 3;
  private arms: THREE.BufferGeometry | null = null; private whole: THREE.BufferGeometry; private armCount: number; private shadows: boolean;
  /** fires on each footfall */
  /** in the water 0..1, how far the body is laid forward, and the arm strokes so far */
  private wet = 0; private swimLean = 0; private stroke = 0;
  onStep: (() => void) | null = null;
  readonly muzzle = new THREE.Vector3();
  private spot: THREE.Mesh | null = null;

  /** `look` picks the outfit, `band` the colour of the armbands, helmet stripe and parachute. */
  constructor(readonly look: number, readonly band = look, shadows = true, spot = false) {
    const made = bodyGeo(look, band);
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
  toss() { this.tossed = 0; }
  /** Puts on what the server says this player wears: 0 nothing, 1 light, 2 heavy, 3 the outfit from the lobby. */
  wear(armor: number, lid: number) {
    if (armor === this.armor && lid === this.lid) return;
    this.armor = armor; this.lid = lid;
    const made = bodyGeo(this.look, this.band, armor, lid), close = !!this.arms && this.mesh.geometry === this.arms;
    this.whole = made.geo; this.armCount = made.arms; this.mesh.geometry = made.geo;
    this.arms?.dispose(); this.arms = null;
    if (close) this.firstPerson(true);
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
    const f = s.flags, falling = !!(f & FLAG.FREEFALL), chute = !!(f & FLAG.CHUTE), gnd = !!(f & FLAG.GROUND);
    const sight = view?.sight ?? null;
    if (s.weapon !== this.weapon || sight !== this.sight) {
      if (s.weapon !== this.weapon) { this.swap = 1; this.action = 9; }
      this.weapon = s.weapon; this.sight = sight;
      if (s.weapon !== "fists") this.gun.geometry = (sight ? gunWith(s.weapon, sight) : guns()[s.weapon]).geo;
    }
    const climbing = !!(f & FLAG.CLIMB) && s.alive, swims = !!(f & FLAG.SWIM) && s.alive, down = !!(f & FLAG.DOWN) && s.alive && !swims, busy = !!(f & FLAG.BUSY) && s.alive, ride = s.alive ? s.ride ?? null : null;
    this.climb = ease(this.climb, climbing ? 1 : 0, 12); this.kneel = ease(this.kneel, busy ? 1 : 0, 9); this.hurt = ease(this.hurt, down ? 1 : 0, 7); this.wind = ease(this.wind, s.cook ? 1 : 0, 12); this.seated = ride ? 1 : 0;
    this.wet = ease(this.wet, swims ? 1 : 0, 7);
    this.tossed += dt;
    // Some things need both hands; the weapon is away while they last.
    const armed = this.weapon !== "fists" && !climbing && !swims && !down && !busy && !ride?.grips, model = armed ? (sight ? gunWith(this.weapon as GunId, sight) : guns()[this.weapon as GunId]) : null;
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
    if (Math.abs(dir) > 1.75) { dir = wrapAngle(dir + Math.PI); back = -1; }
    const st = ride || swims ? 0 : Math.max(s.stance, this.kneel), pr = clamp(st - 1, 0, 1), up = 1 - pr;
    if (pr > 0.4) dir = 0;
    if (ride) this.legYaw = clamp(wrapAngle(ride.yaw - s.yaw), -1.7, 1.7); else this.legYaw += wrapAngle(dir - this.legYaw) * (1 - Math.exp(-10 * dt));
    this.lean = ease(this.lean, (-rz / 7) * 0.24 * up, 7); this.strafe = ease(this.strafe, (rx / 7) * 0.12 * up, 7);
    this.vault = ease(this.vault, f & FLAG.VAULT ? 1 : 0, 12);

    const cyc = speed < 2.4 ? lerp(1.15, 0.86, speed / 2.4) : lerp(0.86, 0.56, (speed - 2.4) / 4.4);
    const before = this.phase;
    if (moving && gnd) this.phase += (dt / cyc) * back;
    if (moving && gnd && Math.floor(before * 2) !== Math.floor(this.phase * 2)) this.onStep?.();

    const cr = Math.max(Math.min(1, st) * up, this.vault * 0.85), amp = moving * this.ground * clamp(speed / 2, 0, 1), duty = lerp(0.62, 0.42, clamp((speed - 1.5) / 4.5, 0, 1));
    const stride = Math.min(speed * cyc * duty, lerp(1.0, 0.78, cr));
    // Standing around: breathing, weight moving from one leg to the other, a look to the side now and then.
    const idle = (1 - amp) * up * this.ground * (s.alive ? 1 : 0), breathe = Math.sin(this.clock * 1.7) * 0.007, shift = Math.sin(this.clock * 0.53) * 0.017 * idle * (1 - this.aim * 0.7);
    const glance = Math.sin(this.clock * 0.41) * Math.max(0, Math.sin(this.clock * 0.17)) * 0.5 * idle * (1 - this.aim);
    const bob = amp * (0.022 + 0.022 * this.run) * -Math.cos(this.phase * Math.PI * 4);
    const sag = Math.max(this.dip, buckle * (1 - topple) * 0.34 * up);
    const hips = new V(this.strafe * 0.12 + shift + Math.sin(this.phase * Math.PI * 2) * 0.012 * amp * up, 0.925 - cr * 0.36 - this.run * 0.03 + bob - (1 - this.ground) * 0.03 - sag - Math.abs(shift) * 0.4, cr * 0.1 + sag * 0.3);

    if (ride) hips.set(0, ride.hip, 0.04);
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
    const inv = q3.copy(this.body.quaternion).invert();
    /** a point given relative to the feet, in the turned frame of the body */
    const flat = (x: number, y: number, z: number) => new V(x, y, z).sub(this.body.position).applyQuaternion(inv);

    // torso
    const long = armed && model!.hold !== "cup", blade = armed ? -(long ? 0.46 : 0.12) * Math.max(this.aim, 0.5) * (1 - this.run * 0.6) * (1 - topple) : 0;
    const curl = sag * 1.1 + buckle * (1 - topple) * 0.3, limp = topple * this.side;
    const hipsQ = new Q().copy(E(-this.lean * 0.4 - sag * 0.6, this.legYaw * 0.72 + blade * 0.25 * idle, -this.strafe * 0.3 + shift * 2.2));
    const tw = amp * Math.sin(this.phase * Math.PI * 2) * lerp(0.06, 0.16, this.run);
    const spineQ = new Q().copy(E(-this.lean * 0.9 - cr * 0.38 - this.run * 0.07 - curl + pr * 0.14, this.legYaw * 0.3 + blade * 0.5 * up + tw * 0.4 + limp * 0.15, -this.strafe + tw * pr - shift * 1.4));
    if (ride) spineQ.multiply(q2.setFromEuler(eul.set(-ride.lean, 0, 0)));
    const pit = s.pitch * lerp(0.25, 0.55, this.aim) * lerp(1, 0.2, pr);
    // leaning into the gun, and pushed back a little by each shot
    const chestQ = new Q().copy(E(-this.lean * 1.05 - cr * 0.34 - this.run * 0.1 - this.aim * 0.07 * up + this.kick * 0.045 + pit + breathe - this.heal * 0.12 - curl * 0.8 + pr * 0.24, blade * up + tw + limp * 0.25, -this.strafe * 1.1));
    const spine = new V(0, 0.14, 0).applyQuaternion(hipsQ).add(hips);
    const chest = new V(0, 0.18, 0).applyQuaternion(spineQ).add(spine);
    const at = (x: number, y: number, z: number) => new V(x, y - 1.28, z).applyQuaternion(chestQ).add(chest);
    this.set(B.hips, hips, hipsQ); this.set(B.spine, spine, spineQ); this.set(B.chest, chest, chestQ);
    // The cheek goes down to the stock when aiming a long gun.
    const cheek = long ? this.aim * up * (1 - this.reload * 0.7) : 0;
    const headP = at(cheek * 0.016, 1.525 + breathe * 0.3, -cheek * 0.012), headQ = new Q().copy(E(s.pitch * 0.75 * (1 - topple) - this.heal * 0.35 - this.reload * 0.3 - curl * 0.6 + pr * 1.25 + tip * 0.85 + topple * (this.forward ? 0.35 : -0.2), blade * 0.12 + glance + limp * 0.7, -this.strafe * 0.3 - cheek * 0.17));
    this.set(B.head, headP, headQ);

    // legs
    const rise = clamp(s.vy / 5, -1, 1);
    for (const [side, th, sh, ft] of [[1, B.thR, B.shR, B.fR], [-1, B.thL, B.shL, B.fL]] as const) {
      const root = new V(side * 0.1, -0.04, 0).applyQuaternion(hipsQ).add(hips);
      let ph = (this.phase + (side > 0 ? 0 : 0.5)) % 1; if (ph < 0) ph += 1;
      let along: number, lift: number, toe = 0;
      if (ph < duty) { along = lerp(0.5, -0.5, ph / duty); lift = 0; toe = ph > duty * 0.7 ? (-(ph / duty - 0.7) / 0.3) * 0.5 : 0; }
      else { const u = (ph - duty) / (1 - duty); along = lerp(-0.5, 0.5, smoothstep(0, 1, u)); lift = Math.sin(u * Math.PI) * lerp(0.1, 0.34, clamp((speed - 1.5) / 5, 0, 1)); toe = lerp(-0.75, 0.22, u); }
      const d = along * stride * amp, sy = Math.sin(this.legYaw), cy = Math.cos(this.legYaw);
      const wide = lerp(0.03, 0.055, cr), stag = (1 - amp) * (side > 0 ? 0.13 : -0.1) * (0.6 + cr);
      const foot = new V(side * (0.1 + wide * (1 - amp * 0.6)) - sy * d, 0.095 + lift * amp, -cy * d + stag + 0.02);
      // In the air: one knee drives up on the way up, both feet reach for the ground on the way down.
      if (this.ground < 0.98) foot.lerp(new V(side * 0.12, hips.y - lerp(0.76, side > 0 ? 0.68 : 0.5, rise * 0.5 + 0.5), lerp(-0.06 + side * 0.08, side * 0.24, rise * 0.5 + 0.5)), (1 - this.ground) * 0.95);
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
      if (wet > 0.01) {
        // a slow kick, both legs almost straight
        const kick = Math.sin((this.stroke * 2 + (side > 0 ? 0 : 0.5)) * Math.PI * 2);
        foot.lerp(new V(side * 0.13, hips.y - lerp(0.68, 0.78, glide) + Math.abs(kick) * 0.05, 0.1 + kick * lerp(0.16, 0.2, glide)), wet); toe = lerp(toe, -0.9, wet);
      }
      const pole = new V(-sy + side * (ride ? ride.wide : 0) + side * (0.12 + cr * 0.35 + pr * 1.6 + topple * 1.4 + sag * 1.2), 0, -cy);
      this.limb(th, sh, root, foot, TH, SH, pole, -1);
      this.set(ft, foot, q2.setFromEuler(eul.set(toe * Math.max(amp, pr, topple) + (1 - this.ground) * lerp(-0.25, -0.6, rise * 0.5 + 0.5), this.legYaw - side * 0.16 * (1 - amp), 0, "YXZ")));
    }

    // weapon and arms
    const shR = at(0.19, 1.43, 0), shL = at(-0.19, 1.43, 0);
    const handR = new V(), handL = new V(), sw = Math.sin(this.phase * Math.PI * 2) * amp;
    const wristR = qa.identity(), wristL = qb.identity();
    let held = false;
    if (armed && model) {
      const eye = at(0, 1.655, -0.02), one = model.hold === "cup", low = this.swap * this.swap;
      const aimQ = new Q().copy(E(s.pitch + this.kick * 0.06, 0, 0));
      // the sight line sits just under the eye, the stock in the shoulder
      const aimP = (one ? new V(0.02, -model.eye.y - 0.012, -0.47) : new V(0.078, -model.eye.y - 0.004, -0.265)).add(new V(0, 0, this.kick * 0.045)).applyQuaternion(aimQ).add(eye);
      const lowQ = new Q().setFromEuler(eul.set(lerp(-0.5, 0.35, this.run) + sw * 0.03, lerp(one ? 0.15 : 0.62, one ? 0.3 : 1.05, this.run), lerp(0.1, 0.45, this.run), "YXZ"));
      const lowP = at(one ? 0.09 : 0.15, lerp(1.17, 1.21, this.run) + breathe, one ? -0.32 : -0.25).add(new V(sw * 0.025 * (1 + this.run), Math.abs(sw) * 0.012, 0));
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
        const run = clamp(speed / 6, 0, 1), relax = at(side * (0.26 - run * 0.05), lerp(0.93, 1.12, run) + Math.abs(sgn) * run * 0.09 + slow * 0.3, -0.05 - run * 0.14 - sgn * lerp(0.16, 0.3, run));
        const guardP = at(side * 0.12, 1.42, side > 0 ? -0.26 - Math.sin(this.kick * Math.PI) * 0.32 : -0.34);
        h.copy(relax).lerp(guardP, guard);
        if (pr > 0) h.lerp(flat(side * 0.24, 0.07, -0.72 + sw * side * 0.16), pr);
        if (this.heal > 0.01) h.lerp(at(side * 0.06, 1.25 + side * Math.sin(this.clock * 5) * 0.04, -0.28), this.heal);
      }
      if (this.ground < 0.9) { handR.lerp(at(0.36, 1.25, -0.12), (1 - this.ground) * 0.7); handL.lerp(at(-0.36, 1.3, -0.1), (1 - this.ground) * 0.7); }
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
    // Hurt people hold their side with one hand and pull with the other.
    if (this.hurt > 0.01) handL.lerp(at(0.05, 1.1, -0.15), this.hurt);
    const thrown = clamp(this.tossed / 0.5, 0, 1), swing = Math.max(this.wind, 1 - thrown);
    if (swing > 0.01 && s.alive && !climbing) {
      const back = at(0.36, 1.7, 0.16), go = at(0.16, lerp(1.86, 1.2, smoothstep(0.3, 1, thrown)), lerp(-0.1, -0.5, smoothstep(0, 0.45, thrown)));
      handR.lerp(thrown < 1 ? back.lerp(go, smoothstep(0, 0.3, thrown)) : back, thrown < 1 ? 1 - smoothstep(0.75, 1, thrown) : this.wind);
      if (held) wristR.slerp(chestQ, swing);
    }
    if (chute) { handR.set(0.2, 2.02, -0.08); handL.set(-0.2, 2.02, -0.08); }
    if (falling) { const w = Math.sin(this.clock * 9) * 0.03; handR.set(0.62, 1.62 + w, -0.12); handL.set(-0.62, 1.62 - w, -0.12); }
    if (this.dead > 0) { const k = smoothstep(0.08, 0.7, this.dead), z = this.forward ? -0.12 : 0.1; handR.lerp(at(0.5, 1.3 + (this.side > 0 ? 0.3 : 0), z), k); handL.lerp(at(-0.42, 1.55 - (this.side > 0 ? 0.35 : 0), z), k); }
    const loose = falling || chute || this.dead > 0;
    this.gun.visible = armed && !falling && !chute && this.dead < 0.3;
    const near = view ? view.t : 0;
    this.limb(B.uaR, B.faR, shR, handR, UA, FA, new V(lerp(0.5, 0.9, pr), lerp(-0.85, -0.35, pr), lerp(0.35, -0.5, pr)).lerp(t4.set(0.7, -0.7, 0.3), near), 1);
    this.set(B.hR, handR, held && !loose ? wristR : this.bones[B.faR].quaternion);
    this.limb(B.uaL, B.faL, shL, handL, UA, FA, new V(lerp(-0.4, -0.9, pr), lerp(-0.9, -0.35, pr), lerp(0.15, -0.5, pr)).lerp(t4.set(-0.6, -0.8, 0.2), near), 1);
    const free = Math.max(this.reload, this.heal);
    this.set(B.hL, handL, held && !loose ? wristL.slerp(this.bones[B.faL].quaternion, free * 0.7) : this.bones[B.faL].quaternion);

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
