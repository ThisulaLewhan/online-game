import * as THREE from "three";
import { Z, Z_LAG_MS, Z_LIE_MS, Z_RISE_MS, clamp, lerp, wrapAngle } from "@dropzone/shared";
import { sfx } from "../audio";
import type { Effects } from "../effects/effects";
import { session } from "../systems/session";
import { daylight } from "../world/day";
import { glowMaterial } from "../world/nightlights";
import { Geo } from "../world/geo";

/** As many as the server can send. */
const MOST = 96;
/** Parts that move by themselves. Everything about a limb is worked out on the graphics card, so all of them are one draw call. */
const P = { TORSO: 0, HEAD: 1, ARM_L: 2, ARM_R: 3, FORE_L: 4, FORE_R: 5, THIGH_L: 6, THIGH_R: 7, SHIN_L: 8, SHIN_R: 9 } as const;
const HIP = 0.88, KNEE = 0.47, SHOULDER = [0.25, 1.36, -0.2], ELBOW = [0.31, 0.98, -0.2], NECK = [0, 1.42, -0.2];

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
  const b = new THREE.BufferGeometry(), take = (f: { a: Float32Array; n: number }) => f.a.slice(0, f.n);
  b.setAttribute("position", new THREE.BufferAttribute(take(g.pos), 3)); b.setAttribute("normal", new THREE.BufferAttribute(take(g.nor), 3)); b.setAttribute("color", new THREE.BufferAttribute(take(g.col), 3));
  b.setAttribute("aPart", new THREE.BufferAttribute(Float32Array.from(part), 1));
  return b;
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

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), v = new THREE.Vector3(), one = new THREE.Vector3(), eyes = [-0.045, 0.045];

export class ZombieView {
  readonly group = new THREE.Group();
  private mesh: THREE.InstancedMesh; private anim = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
  private pos = new Float32Array(MOST * 6); private col = new Float32Array(MOST * 8); private glow: THREE.Points;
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
    const p = new THREE.BufferGeometry(); p.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); p.setAttribute("aGlow", new THREE.BufferAttribute(this.col, 4)); p.setDrawRange(0, 0);
    this.glow = new THREE.Points(p, glowMaterial(false, "max(4.0, uH*0.0095)")); this.glow.frustumCulled = false; this.glow.renderOrder = 9;
    this.group.add(this.mesh, this.glow); this.group.visible = false;
  }
  dispose() { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.dispose(); this.glow.geometry.dispose(); (this.glow.material as THREE.Material).dispose(); }

  clear() { if (this.group.visible) { this.group.visible = false; this.mesh.count = 0; this.bodies.clear(); } session.dead.length = 0; }

  /** Places everyone where the server had them a moment ago, and lists them in `session.dead` for aiming. */
  update(dt: number, cam: THREE.Vector3, height: number, fx: Effects) {
    const list = session.dead, now = performance.now(), t = session.renderTime() - Z_LAG_MS, tick = ++this.frame; list.length = 0;
    if (!session.horde.size) { this.clear(); return; }
    this.group.visible = true;
    (this.glow.material as THREE.ShaderMaterial).uniforms.uH.value = height;
    const night = THREE.MathUtils.smoothstep(1 - daylight.tint.value.g, 0.2, 0.85), A = this.anim.array as Float32Array;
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
      o.phase += dt * (1.1 + o.speed * 1.75); o.stride += (clamp(o.speed / 3.6, 0, 1) - o.stride) * ease; o.reach += ((s === Z.POUND ? 0.35 : run ? 1 : s === Z.RISE ? 1.3 : (id % 3) * 0.16) - o.reach) * ease;
      if (s === Z.POUND) { o.blow = Math.max(0, Math.sin(now * 0.0085 + id)); if (now > o.knock) { o.knock = now + 650 + Math.random() * 350; if (d < 60 && now > this.knockAt) { this.knockAt = now + 110; sfx.knock(at); } } }
      else { const k = (now - o.blowAt) / 700; o.blow = k < 1 ? Math.sin(Math.min(1, k * 1.15) * Math.PI) : 0; }
      if (s === Z.DEAD) o.fall = Math.min(1, o.fall + dt * (1.1 + o.fall * 3));
      o.lean += ((s === Z.POUND ? 0.3 : 0) - o.lean) * ease;
      const gone = s === Z.DEAD ? clamp((now - o.deadAt - Z_LIE_MS * 0.62) / (Z_LIE_MS * 0.3), 0, 1) : 0, back = id & 1 ? 1 : -1;
      e.set(o.fall * 1.5 * back, yaw, 0); q.setFromEuler(e);
      m.compose(v.set(x + Math.sin(yaw) * o.lean, y - (1 - o.up) * 1.95 - gone * 0.6 + o.fall * 0.13, z + Math.cos(yaw) * o.lean), q, one.setScalar(0.96 + ((id * 13) % 9) / 90)); this.mesh.setMatrixAt(n, m);
      A[n * 4] = o.phase; A[n * 4 + 1] = o.stride; A[n * 4 + 2] = o.reach * (1 - o.fall * 0.8); A[n * 4 + 3] = o.blow;
      // Embers in the sockets, put out when it dies.
      const g = (1 - o.fall) * clamp(o.up * 2 - 0.6, 0, 1) * (0.25 + 0.75 * night) * clamp((138 - d) / 30, 0, 1);
      eyes.forEach((ex, i) => { v.set(ex, 1.53, -0.45).applyMatrix4(m); const j = n * 2 + i; this.pos[j * 3] = v.x; this.pos[j * 3 + 1] = v.y; this.pos[j * 3 + 2] = v.z; this.col[j * 4] = 4.2 * g; this.col[j * 4 + 1] = 0.3 * g; this.col[j * 4 + 2] = 0.06 * g; this.col[j * 4 + 3] = 0.085; });
      n++;
      if (s === Z.DEAD) continue;
      list.push({ id, x, y, z, yaw });
      if (d < 120 && Math.random() < 1 / ++count) any = at;
      if (d < nearD) { nearD = d; near = at; }
      runs ||= run && d < 50;
    }
    for (const [id, o] of this.bodies) if (o.seen !== tick) this.bodies.delete(id);
    this.mesh.count = n; this.mesh.instanceMatrix.needsUpdate = this.anim.needsUpdate = true;
    const g = this.glow.geometry; g.setDrawRange(0, n * 2); g.attributes.position.needsUpdate = g.attributes.aGlow.needsUpdate = true;
    // Now and then one of them screams, wherever it is. Those close by are heard breathing.
    if (any && now > this.screamAt) { this.screamAt = now + (runs ? 3500 : 6000) + Math.random() * 9000; sfx.scream(any, Math.hypot(any[0] - cam.x, any[2] - cam.z), 0.8 + Math.random() * 0.45); }
    if (near && nearD < 32 && now > this.groanAt) { this.groanAt = now + 1400 + Math.random() * 2600; sfx.groan(near, false); }
  }
}
