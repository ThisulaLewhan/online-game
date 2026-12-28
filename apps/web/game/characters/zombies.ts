import * as THREE from "three";
import { Z, Z_LAG_MS, Z_RISE_MS, type ZombiePose, clamp, lerp, unpackBody, wrapAngle } from "@dropzone/shared";
import { sfx } from "../audio";
import type { Effects } from "../effects/effects";
import { session } from "../systems/session";
import { Geo } from "../world/geo";

/** As many as the server can send. */
const MOST = 96;
/** Bodies drawn in full close by, and as a plain shape further off, with how far that is in metres. */
const FULL = 48, PLAIN = 360, FULL_FAR = 34, PLAIN_FAR = 260;
/** Parts that move by themselves. Everything about a limb is worked out on the graphics card, so all of them are one draw call. */
const P = { TORSO: 0, HEAD: 1, ARM_L: 2, ARM_R: 3, FORE_L: 4, FORE_R: 5, THIGH_L: 6, THIGH_R: 7, SHIN_L: 8, SHIN_R: 9 } as const;
const HIP = 0.88, KNEE = 0.47, SHOULDER = [0.25, 1.36, -0.2], ELBOW = [0.31, 0.98, -0.2], NECK = [0, 1.42, -0.2];

function built(g: Geo, part: number[]) {
  const b = new THREE.BufferGeometry(), take = (f: { a: Float32Array; n: number }) => f.a.slice(0, f.n);
  b.setAttribute("position", new THREE.BufferAttribute(take(g.pos), 3)); b.setAttribute("normal", new THREE.BufferAttribute(take(g.nor), 3)); b.setAttribute("color", new THREE.BufferAttribute(take(g.col), 3));
  b.setAttribute("aPart", new THREE.BufferAttribute(Float32Array.from(part), 1));
  return b;
}

/** Bent double, bare ribs, arms down to the shins: nothing a player can look like, at any distance. Looks along -z. */
function figure() {
  const g = new Geo(), part: number[] = [], bone = "#d3cfb4", old = "#a9a588", flesh = "#4a5a48", rot = "#2c3a30", rag = "#26211d", dark = "#0c0e0c";
  const as = (p: number, f: () => void) => { const from = part.length; f(); for (let i = from; i < g.pos.n / 3; i++) part.push(p); };
  as(P.TORSO, () => {
    g.box(0.27, 0.15, 0.17, old, 0, 0.9, 0); g.box(0.36, 0.3, 0.24, rag, 0, 0.8, 0.01, 0, 0, 0, 0.5);
    for (let i = 0; i < 4; i++) g.box(0.1, 0.24 + (i % 3) * 0.09, 0.02, rag, -0.13 + i * 0.09, 0.6, i % 2 ? 0.12 : -0.11, i % 2 ? -0.12 : 0.14, 0, (i - 1.5) * 0.08);
    // The spine bends forward from the hips and stands out along the back.
    for (let i = 0; i < 8; i++) { const k = i / 7, y = 0.96 + k * 0.44, z = 0.06 - k * k * 0.22; g.box(0.06, 0.062, 0.075, bone, 0, y, z + 0.03, 0.4 * k); g.box(0.022, 0.03, 0.08, bone, 0, y, z + 0.08, 0.6); }
    g.box(0.23, 0.32, 0.13, rot, 0, 1.22, -0.1, -0.42); g.box(0.13, 0.16, 0.1, dark, 0, 1.02, -0.02, -0.2);
    for (let i = 0; i < 5; i++) { const y = 1.1 + i * 0.062, z = -0.05 - i * 0.034, w = 0.16 + Math.sin((i + 1) * 0.62) * 0.045; for (const s of [-1, 1]) { g.box(0.03, 0.026, 0.21, bone, s * w, y, z, -0.3, 0, 0); g.box(w * 0.92, 0.026, 0.03, bone, s * w * 0.52, y - 0.03, z - 0.105, 0, s * 0.25, s * 0.1); } }
    g.box(0.05, 0.25, 0.03, old, 0, 1.2, -0.215, -0.42);
    for (const s of [-1, 1]) { g.box(0.2, 0.035, 0.05, bone, s * 0.13, 1.385, -0.2, 0, s * 0.2, s * 0.12); g.box(0.15, 0.17, 0.03, old, s * 0.13, 1.3, 0.0, -0.45, 0, s * 0.2); }
    g.box(0.2, 0.3, 0.02, rag, 0.13, 1.18, -0.24, -0.35, 0, 0.12);
  });
  as(P.HEAD, () => {
    g.box(0.07, 0.15, 0.08, flesh, 0, 1.43, -0.23, -0.7);
    g.soft(0.19, 0.2, 0.23, bone, 0, 1.54, -0.3, 0.12, 0, 0, 0.45); g.box(0.15, 0.07, 0.1, bone, 0, 1.45, -0.38);
    for (const s of [-1, 1]) g.box(0.06, 0.055, 0.02, dark, s * 0.045, 1.53, -0.416);
    g.box(0.03, 0.04, 0.02, dark, 0, 1.485, -0.43); g.box(0.12, 0.05, 0.02, dark, 0, 1.415, -0.415); g.box(0.13, 0.035, 0.12, old, 0, 1.365, -0.36, 0.3);
    for (let i = 0; i < 5; i++) { g.box(0.015, 0.03, 0.012, "#e9e3c4", -0.048 + i * 0.024, 1.425, -0.428); g.box(0.015, 0.024, 0.012, "#e9e3c4", -0.048 + i * 0.024, 1.392, -0.418); }
    for (let i = 0; i < 5; i++) g.box(0.018, 0.2 + (i % 2) * 0.08, 0.012, "#17160f", -0.085 + i * 0.043, 1.5, -0.19, 0.12);
  });
  for (const s of [-1, 1]) {
    const L = s < 0, [sx, sy, sz] = SHOULDER, [ex, ey, ez] = ELBOW;
    as(L ? P.ARM_L : P.ARM_R, () => { g.soft(0.1, 0.1, 0.1, old, s * sx, sy, sz); g.box(0.045, 0.36, 0.05, bone, s * (sx + ex) / 2, (sy + ey) / 2, sz, 0, 0, s * 0.16); g.box(0.062, 0.2, 0.06, flesh, s * (sx + 0.02), sy - 0.13, sz, 0, 0, s * 0.16); });
    as(L ? P.FORE_L : P.FORE_R, () => {
      g.box(0.055, 0.055, 0.055, old, s * ex, ey, ez); for (const k of [-1, 1]) g.box(0.02, 0.38, 0.02, bone, s * ex + k * 0.017, ey - 0.2, ez);
      g.box(0.05, 0.14, 0.05, flesh, s * ex, ey - 0.12, ez); g.box(0.075, 0.09, 0.035, bone, s * ex, ey - 0.42, ez);
      for (let i = 0; i < 4; i++) g.box(0.013, 0.17, 0.016, i % 2 ? bone : old, s * ex - 0.03 + i * 0.02, ey - 0.53, ez - 0.012, 0.22, 0, (i - 1.5) * 0.09);
    });
    as(L ? P.THIGH_L : P.THIGH_R, () => { g.box(0.055, 0.42, 0.06, bone, s * 0.1, 0.67, 0); g.box(0.085, 0.24, 0.085, L ? flesh : rag, s * 0.1, 0.76, 0); g.soft(0.09, 0.09, 0.09, old, s * 0.1, KNEE, -0.01); });
    as(L ? P.SHIN_L : P.SHIN_R, () => { g.box(0.042, 0.4, 0.045, bone, s * 0.1, 0.26, 0.01); if (L) g.box(0.07, 0.2, 0.07, rag, s * 0.1, 0.33, 0.01); g.box(0.075, 0.05, 0.22, old, s * 0.1, 0.03, -0.05); });
  }
  return built(g, part);
}

/** The same figure from far away: one box or two for every part. */
function plain() {
  const g = new Geo(), part: number[] = [], bone = "#c9c5aa", dark = "#262c26";
  const as = (p: number, f: () => void) => { const from = part.length; f(); for (let i = from; i < g.pos.n / 3; i++) part.push(p); };
  as(P.TORSO, () => { g.box(0.34, 0.36, 0.22, dark, 0, 0.8, 0.01); g.box(0.4, 0.42, 0.24, bone, 0, 1.2, -0.1, -0.42); g.box(0.41, 0.06, 0.26, dark, 0, 1.18, -0.1, -0.42); });
  as(P.HEAD, () => { g.box(0.18, 0.24, 0.22, bone, 0, 1.51, -0.3); g.box(0.14, 0.05, 0.02, dark, 0, 1.53, -0.42); });
  for (const s of [-1, 1]) {
    const L = s < 0;
    as(L ? P.ARM_L : P.ARM_R, () => g.box(0.06, 0.38, 0.06, bone, s * 0.28, 1.17, -0.2)); as(L ? P.FORE_L : P.FORE_R, () => g.box(0.06, 0.6, 0.05, bone, s * 0.31, 0.68, -0.2));
    as(L ? P.THIGH_L : P.THIGH_R, () => g.box(0.08, 0.42, 0.08, dark, s * 0.1, 0.67, 0)); as(L ? P.SHIN_L : P.SHIN_R, () => { g.box(0.05, 0.42, 0.05, bone, s * 0.1, 0.25, 0); g.box(0.07, 0.05, 0.2, bone, s * 0.1, 0.03, -0.05); });
  }
  return built(g, part);
}

const f3 = (v: number[]) => `vec3(${v.map((n) => n.toFixed(3)).join()})`;
/** `aAnim`: step, length of the stride, arms stretched out, blow. */
const POSE = `attribute float aPart; attribute vec4 aAnim;
  vec3 bend(vec3 p, vec3 c, float a){ float s = sin(a), k = cos(a); p -= c; return vec3(p.x, p.y*k - p.z*s, p.y*s + p.z*k) + c; }
  vec3 pose(vec3 p, float solid){
    int part = int(aPart + 0.5); float ph = aAnim.x, st = aAnim.y, side = (part == 3 || part == 5 || part == 7 || part == 9) ? 1.0 : -1.0, sw = sin(ph)*side;
    if (part >= 6) {
      if (part >= 8) p = bend(p, vec3(0.0, ${KNEE.toFixed(2)}, 0.0)*solid, -0.12 - max(0.0, sin(ph + 1.1*side + (side > 0.0 ? 0.0 : 3.1416)))*(0.3 + st*0.8));
      p = bend(p, vec3(0.0, ${HIP.toFixed(2)}, 0.0)*solid, 0.08 + sw*(0.12 + st*0.55));
    } else {
      if (part >= 2) {
        vec3 sh = ${f3(SHOULDER)}, el = ${f3(ELBOW)}; sh.x *= side; el.x *= side;
        float lag = side > 0.0 ? 0.0 : 0.22, up = aAnim.z*(1.15 + lag) - sw*(0.1 + st*0.3)*(1.0 - aAnim.z*0.6) + 0.12;
        if (part >= 4) p = bend(p, el*solid, 0.3 + aAnim.z*0.25 + aAnim.w*0.5 + 0.1*sin(ph*0.7 + side));
        p = bend(p, sh*solid, up + aAnim.w*1.5);
      }
      if (part == 1) { p = bend(p, ${f3(NECK)}*solid, 0.13*sin(ph*0.5) + aAnim.w*0.3); float a = 0.16*sin(ph*0.37), s = sin(a), k = cos(a); p.xz = vec2(p.x*k + (p.z+0.2*solid)*s, (p.z+0.2*solid)*k - p.x*s - 0.2*solid); }
      // The trunk sways over the hips.
      p = bend(p, vec3(0.0, 0.9, 0.0)*solid, -0.1*st - 0.06*sin(ph*2.0)*st);
      float r = 0.09*sin(ph), s = sin(r), k = cos(r); p.y -= 0.9*solid; p.xy = vec2(p.x*k - p.y*s, p.x*s + p.y*k); p.y += 0.9*solid;
    }
    p.y -= 0.03*abs(sin(ph))*st*solid;
    return p;
  }`;

/** What this browser makes of one of them. */
interface Body { phase: number; stride: number; reach: number; blow: number; blowAt: number; up: number; fall: number; deadAt: number; x: number; z: number; speed: number; s: number; knock: number; seen: number; dug: number; lean: number }

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), v = new THREE.Vector3(), one = new THREE.Vector3();
/** Angle at which one that fell lies on the ground there, on its back or its face. */
const lying = (x: number, y: number, z: number, yaw: number, back: number) => {
  const { map } = session.world, dx = Math.sin(yaw) * back * 1.3, dz = Math.cos(yaw) * back * 1.3, h = map.height(x, z);
  return back * (1.5 - (Math.abs(h - y) < 0.25 ? clamp(Math.atan2(map.height(x + dx, z + dz) - h, 1.3), -0.7, 0.7) : 0));
};
const scaleOf = (id: number) => 0.96 + ((id * 13) % 9) / 90;

export class ZombieView {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh; private anim = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private laid: { mesh: THREE.InstancedMesh; anim: THREE.InstancedBufferAttribute }[];
  /** limbs as they were when it hit the ground, so nothing moves when its body takes over */
  private limbs = new Map<number, [number, number, number]>(); private laidAt = new THREE.Vector3(0, -1e4, 0); private laidN = -1; private laidIn = 0;
  private bodies = new Map<number, Body>(); private frame = 0;
  private screamAt = 0; private groanAt = 0; private knockAt = 0;

  constructor() {
    const g = figure(), mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
    g.setAttribute("aAnim", this.anim); this.anim.setUsage(THREE.DynamicDrawUsage);
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${POSE}`)
        .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = pose(objectNormal, 0.0);").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = pose(transformed, 1.0);");
    };
    mat.customProgramCacheKey = () => "zombie";
    this.mesh = new THREE.InstancedMesh(g, mat, MOST); this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.receiveShadow = true;
    // The fallen never move, so they are only sorted anew now and then.
    this.laid = [[g, FULL] as const, [plain(), PLAIN] as const].map(([shape, n]) => {
      const own = new THREE.BufferGeometry(), anim = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4);
      for (const k of ["position", "normal", "color", "aPart"]) own.setAttribute(k, shape.getAttribute(k));
      own.setAttribute("aAnim", anim);
      const mesh = new THREE.InstancedMesh(own, mat, n); mesh.frustumCulled = false; mesh.count = 0; mesh.receiveShadow = true;
      return { mesh, anim };
    });
    this.group.add(this.mesh, ...this.laid.map((l) => l.mesh)); this.group.visible = false;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); for (const l of this.laid) { l.mesh.geometry.dispose(); l.mesh.dispose(); } }

  clear() { if (this.group.visible) { this.group.visible = false; this.mesh.count = 0; this.bodies.clear(); this.limbs.clear(); this.laidN = -1; for (const l of this.laid) l.mesh.count = 0; } session.dead.length = 0; }

  private lay(fallen: ReadonlyMap<string, string>, cam: THREE.Vector3, dt: number) {
    this.laidIn -= dt;
    if (this.laidIn > 0 && this.laidN === fallen.size && this.laidAt.distanceToSquared(cam) < 36) return;
    this.laidIn = 1; this.laidN = fallen.size; this.laidAt.copy(cam);
    const near: { id: number; p: ZombiePose; d: number }[] = [];
    fallen.forEach((s, k) => { const id = Number(k); if (session.horde.has(id)) return; const p = unpackBody(s), d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z); if (d < PLAIN_FAR) near.push({ id, p, d }); });
    near.sort((a, b) => a.d - b.d);
    let full = 0, far = 0;
    for (const { id, p, d } of near) {
      const i = d < FULL_FAR && full < FULL ? 0 : 1, n = i ? far : full, l = this.laid[i]; if (i && far >= PLAIN) break;
      const back = id & 1 ? 1 : -1, [ph, st, re] = this.limbs.get(id) ?? [(id * 1.7) % 6.28, 0, 0.2];
      q.setFromEuler(e.set(lying(p.x, p.y, p.z, p.yaw, back), p.yaw, 0)); l.mesh.setMatrixAt(n, m.compose(v.set(p.x, p.y + 0.13, p.z), q, one.setScalar(scaleOf(id)))); l.anim.setXYZW(n, ph, st, re, 0);
      if (i) far++; else full++;
    }
    this.laid.forEach((l, i) => { l.mesh.count = i ? far : full; l.mesh.instanceMatrix.needsUpdate = l.anim.needsUpdate = true; });
  }

  /** The lobby with zombies switched on: they stand about behind the players, sway, and reach out now and then. */
  haunt(dt: number, spots: readonly { x: number; y: number; z: number; yaw: number }[]) {
    this.group.visible = true; session.dead.length = 0; for (const l of this.laid) l.mesh.count = 0; this.laidN = -1;
    const n = Math.min(MOST, spots.length), t = (this.sway += dt);
    for (let i = 0; i < n; i++) {
      const s = spots[i], w = t * (0.55 + (i % 4) * 0.09) + i * 2.1, reach = Math.max(0, Math.sin(w * 0.7));
      m.compose(v.set(s.x + Math.sin(w) * 0.07, s.y, s.z + Math.cos(w * 0.8) * 0.07), q.setFromEuler(e.set(0, s.yaw + Math.sin(w * 0.6) * 0.16, 0)), one.setScalar(scaleOf(i * 5 + 1)));
      this.mesh.setMatrixAt(i, m); this.anim.setXYZW(i, w * 2.2, 0.1, 0.12 + reach * 0.85, 0);
    }
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = this.anim.needsUpdate = true;
  }
  private sway = 0;

  /** Places everyone where the server had them a moment ago, and lists them in `session.dead` for aiming. */
  update(dt: number, cam: THREE.Vector3, fx: Effects, fallen: ReadonlyMap<string, string>) {
    const list = session.dead, now = performance.now(), t = session.renderTime() - Z_LAG_MS, tick = ++this.frame; list.length = 0;
    if (!session.horde.size && !fallen.size) { this.clear(); return; }
    this.group.visible = true;
    const A = this.anim.array as Float32Array;
    let n = 0, near: [number, number, number] | null = null, nearD = 1e9, any: [number, number, number] | null = null, count = 0, runs = false;
    for (const [id, h] of session.horde) {
      if (n >= MOST) break;
      const b = h.length, last = h[b - 1]; let x = last.x, y = last.y, z = last.z, yaw = last.yaw, s = last.s;
      for (let i = b - 1; i > 0; i--) { const a = h[i - 1], c = h[i]; if (a.t > t) continue; const k = clamp((t - a.t) / (c.t - a.t), 0, 1); x = lerp(a.x, c.x, k); y = lerp(a.y, c.y, k); z = lerp(a.z, c.z, k); yaw = a.yaw + wrapAngle(c.yaw - a.yaw) * k; s = k < 0.5 ? a.s : c.s; break; }
      let o = this.bodies.get(id);
      if (!o) this.bodies.set(id, (o = { phase: (id * 1.7) % 6.28, stride: 0, reach: 0, blow: 0, blowAt: 0, up: s === Z.RISE ? 0 : 1, fall: s === Z.DEAD ? 1 : 0, deadAt: s === Z.DEAD ? now - 2000 : 0, x, z, speed: 0, s, knock: now + Math.random() * 700, seen: 0, dug: 0, lean: 0 }));
      o.seen = tick;
      const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z), at: [number, number, number] = [x, y + 1.4, z];
      // Hands and skull come first, the rest once it is free.
      if (s === Z.RISE) { o.up = Math.min(0.62, o.up + (dt * 1000 / Z_RISE_MS) * 0.62); if (d < 60 && (o.dug -= dt) <= 0) { o.dug = 0.22; fx.dust(x, y, z, 3); } } else if (o.up < 1) o.up = Math.min(1, o.up + dt * 1.6);
      if (s !== o.s) {
        if (s === Z.DEAD) { o.deadAt = now; if (d < 70) sfx.groan(at, true); if (d < 45) fx.dust(x, y, z, 5); }
        else if (s === Z.RUN && o.s === Z.WALK && d < 70 && now > this.screamAt - 5000) { this.screamAt = now + 5200 + Math.random() * 4000; sfx.scream(at, d, 0.85 + ((id * 7) % 10) / 28); }
        if (s === Z.BITE) { o.blowAt = now; if (d < 30) sfx.snarl(at); }
        o.s = s;
      }
      const v2 = dt > 0 ? Math.min(8, Math.hypot(x - o.x, z - o.z) / dt) : 0; o.speed += (v2 - o.speed) * Math.min(1, dt * 8); o.x = x; o.z = z;
      const run = s === Z.RUN || s === Z.BITE || s === Z.POUND, ease = 1 - Math.exp(-6 * dt);
      if (s !== Z.DEAD) o.phase += dt * (1.1 + o.speed * 1.75); o.stride += (clamp(o.speed / 3.6, 0, 1) - o.stride) * ease; o.reach += ((s === Z.POUND ? 0.35 : run ? 1 : s === Z.RISE ? 1.3 : (id % 3) * 0.16) - o.reach) * ease;
      if (s === Z.POUND) { o.blow = Math.max(0, Math.sin(now * 0.0085 + id)); if (now > o.knock) { o.knock = now + 650 + Math.random() * 350; if (d < 60 && now > this.knockAt) { this.knockAt = now + 110; sfx.knock(at); } } }
      else { const k = (now - o.blowAt) / 700; o.blow = k < 1 ? Math.sin(Math.min(1, k * 1.15) * Math.PI) : 0; }
      if (s === Z.DEAD) o.fall = Math.min(1, o.fall + dt * (1.1 + o.fall * 3));
      o.lean += ((s === Z.POUND ? 0.3 : 0) - o.lean) * ease;
      e.set(o.fall ? o.fall * lying(x, y, z, yaw, id & 1 ? 1 : -1) : 0, yaw, 0); q.setFromEuler(e);
      m.compose(v.set(x + Math.sin(yaw) * o.lean, y - (1 - o.up) * 1.95 + o.fall * 0.13, z + Math.cos(yaw) * o.lean), q, one.setScalar(scaleOf(id))); this.mesh.setMatrixAt(n, m);
      A[n * 4] = o.phase; A[n * 4 + 1] = o.stride; A[n * 4 + 2] = o.reach * (1 - o.fall * 0.8); A[n * 4 + 3] = o.blow;
      n++;
      if (s === Z.DEAD) continue;
      list.push({ id, x, y, z, yaw });
      if (d < 120 && Math.random() < 1 / ++count) any = at;
      if (d < nearD) { nearD = d; near = at; }
      runs ||= run && d < 50;
    }
    for (const [id, o] of this.bodies) if (o.seen !== tick) {
      this.bodies.delete(id);
      if (o.s === Z.DEAD) { this.limbs.set(id, [o.phase, o.stride, o.reach * 0.2]); this.laidIn = 0; }
    }
    this.lay(fallen, cam, dt);
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = this.anim.needsUpdate = true;
    // Now and then one of them screams, wherever it is. Those close by are heard breathing.
    if (any && now > this.screamAt) { this.screamAt = now + (runs ? 3500 : 6000) + Math.random() * 9000; sfx.scream(any, Math.hypot(any[0] - cam.x, any[2] - cam.z), 0.8 + Math.random() * 0.45); }
    if (near && nearD < 32 && now > this.groanAt) { this.groanAt = now + 1400 + Math.random() * 2600; sfx.groan(near, false); }
  }
}
