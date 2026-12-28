import * as THREE from "three";
import { daylight } from "../world/day";
import { SMOKE_GROW_MS, SMOKE_MS, SMOKE_R } from "@dropzone/shared";
import type { NetSmoke, NetState } from "@/lib/net";
import { isTouch } from "@/lib/device";
import { noiseGLSL } from "../world/textures";
import { time } from "../world/env";
import { zoneRing } from "../world/terrain";

const MAX_P = isTouch() ? 520 : 900, MAX_T = 48;
const v = new THREE.Vector3(), up = new THREE.Vector3(0, 0, 1), q = new THREE.Quaternion(), m = new THREE.Matrix4(), s = new THREE.Vector3();

interface Tracer { from: THREE.Vector3; dir: THREE.Vector3; len: number; t: number }

/** Pooled tracers, muzzle flashes and puffs: fixed draw calls however much is going on. */
export class Effects {
  group = new THREE.Group();
  private tracers: Tracer[] = [];
  private tm: THREE.InstancedMesh;
  private flashes: { s: THREE.Sprite; t: number }[] = [];
  private pt: THREE.Points;
  private P = new Float32Array(MAX_P * 3); private A = new Float32Array(MAX_P * 4); private S = new Float32Array(MAX_P);
  private vel = new Float32Array(MAX_P * 3); private life = new Float32Array(MAX_P); private max = new Float32Array(MAX_P); private grow = new Float32Array(MAX_P); private grav = new Float32Array(MAX_P); private a0 = new Float32Array(MAX_P);
  private next = 0;

  constructor() {
    this.tm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.022, 0.022, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 3.1, 1.3), transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }), MAX_T);
    this.tm.count = 0; this.tm.frustumCulled = false;
    const cv = document.createElement("canvas"); cv.width = cv.height = 64;
    const c = cv.getContext("2d")!; c.translate(32, 32);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, 30); g.addColorStop(0, "rgba(255,250,225,1)"); g.addColorStop(0.25, "rgba(255,205,110,0.9)"); g.addColorStop(1, "rgba(255,120,20,0)");
    c.fillStyle = g; c.beginPath(); for (let i = 0; i < 14; i++) { const a = (i / 14) * 6.283, r = i % 2 ? 10 : 22 + (i % 4) * 4; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.fill();
    const tex = new THREE.CanvasTexture(cv);
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, blending: THREE.AdditiveBlending, depthWrite: false, color: new THREE.Color(3, 2.4, 1.6), fog: false }));
      sp.visible = false; this.group.add(sp); this.flashes.push({ s: sp, t: 0 });
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.BufferAttribute(this.P, 3)); geo.setAttribute("aCol", new THREE.BufferAttribute(this.A, 4)); geo.setAttribute("aSize", new THREE.BufferAttribute(this.S, 1));
    this.pt = new THREE.Points(geo, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTint: daylight.tint },
      vertexShader: "attribute vec4 aCol; attribute float aSize; varying vec4 vC; void main(){ vC=aCol; vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_PointSize=min(aSize*projectionMatrix[1][1]*420.0/max(-p.z,0.2),420.0); }",
      fragmentShader: "varying vec4 vC; uniform vec3 uTint; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.1,length(d)); if(vC.a*a<0.01) discard; /* flames keep their own light */ gl_FragColor=vec4(vC.rgb*mix(max(uTint, vec3(0.05)), vec3(1.0), smoothstep(0.9, 1.2, max(vC.r, vC.g))),vC.a*a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
    }));
    this.pt.frustumCulled = false; this.pt.renderOrder = 8;
    this.group.add(this.tm, this.pt);
  }

  private puff(x: number, y: number, z: number, vx: number, vy: number, vz: number, life: number, size: number, grow: number, grav: number, r: number, g: number, b: number, a: number) {
    const i = this.next; this.next = (i + 1) % MAX_P;
    this.P.set([x, y, z], i * 3); this.vel.set([vx, vy, vz], i * 3); this.A.set([r, g, b, a], i * 4);
    this.S[i] = size; this.life[i] = this.max[i] = life; this.grow[i] = grow; this.grav[i] = grav; this.a0[i] = a;
  }
  tracer(from: THREE.Vector3, to: THREE.Vector3) {
    const d = v.copy(to).sub(from), len = d.length();
    if (len < 3) return;
    if (this.tracers.length >= MAX_T) this.tracers.shift();
    this.tracers.push({ from: from.clone(), dir: d.clone().divideScalar(len), len, t: 0 });
  }
  flash(at: THREE.Vector3, big: number) {
    const f = this.flashes.reduce((a, b) => (a.t < b.t ? a : b));
    f.t = 0.045; f.s.visible = true; f.s.position.copy(at); f.s.scale.setScalar(big * (0.8 + Math.random() * 0.5)); f.s.material.rotation = Math.random() * 6.28;
    this.puff(at.x, at.y, at.z, 0, 0.5, 0, 0.5, 0.12, 0.7, 0, 0.6, 0.58, 0.54, 0.14);
  }
  /** kind 1 = world, 2 = player */
  impact(p: THREE.Vector3, from: THREE.Vector3, kind: number) {
    const b = v.copy(from).sub(p).normalize(), bx = b.x, by = b.y, bz = b.z, r = () => Math.random() - 0.5;
    if (kind === 2) for (let i = 0; i < 7; i++) this.puff(p.x + bx * 0.1, p.y, p.z + bz * 0.1, bx * 1.2 + r() * 2, 0.8 + r() * 1.6, bz * 1.2 + r() * 2, 0.4, 0.05 + Math.random() * 0.06, 0.25, -5, 0.24, 0.02, 0.015, 0.75);
    else {
      for (let i = 0; i < 4; i++) this.puff(p.x + bx * 0.05, p.y + by * 0.05, p.z + bz * 0.05, bx * 0.9 + r(), by * 0.9 + 0.6 + r(), bz * 0.9 + r(), 0.7 + Math.random() * 0.4, 0.09, 0.6, 0.2, 0.44, 0.4, 0.33, 0.42);
      for (let i = 0; i < 4; i++) this.puff(p.x, p.y, p.z, bx * 3 + r() * 5, by * 3 + 2 + r() * 3, bz * 3 + r() * 5, 0.45, 0.025, 0, -12, 0.2, 0.17, 0.13, 1);
    }
  }
  /** `kind` as the server names it: grenades throw dirt, fuel and vehicles burn. */
  explode(x: number, y: number, z: number, kind: "frag" | "fuelcan" | "vehicle") {
    const r = () => Math.random() - 0.5, hot = kind !== "frag", big = kind === "vehicle" ? 1.5 : hot ? 1.2 : 1, few = isTouch() ? 0.6 : 1;
    const f = this.flashes.reduce((a, b) => (a.t < b.t ? a : b));
    f.t = 0.11; f.s.visible = true; f.s.position.set(x, y + 0.8, z); f.s.scale.setScalar(9 * big); f.s.material.rotation = Math.random() * 6.28;
    for (let i = 0; i < 16 * big * few; i++) { const a = Math.random() * 6.28, v = 2 + Math.random() * 5; this.puff(x + r(), y + 0.4 + Math.random(), z + r(), Math.cos(a) * v, 1.5 + Math.random() * 5, Math.sin(a) * v, 0.35 + Math.random() * 0.4, 0.8 * big, 3.2, 0, 4.2, 1.7 + Math.random() * 0.5, 0.35, 0.9); }
    for (let i = 0; i < 22 * big * few; i++) { const a = Math.random() * 6.28, v = 1 + Math.random() * 5, d = hot ? 0.055 : 0.2; this.puff(x + r() * 1.6, y + 0.5 + Math.random(), z + r() * 1.6, Math.cos(a) * v, 1 + Math.random() * 4.5, Math.sin(a) * v, 1.6 + Math.random() * 1.8, 0.9 * big, 1.5, 0.5, d * 1.15, d, d * 0.85, 0.72); }
    for (let i = 0; i < 26 * few; i++) { const a = Math.random() * 6.28, v = 5 + Math.random() * 10; this.puff(x, y + 0.3, z, Math.cos(a) * v, 4 + Math.random() * 9, Math.sin(a) * v, 1.1 + Math.random() * 0.7, 0.05 + Math.random() * 0.07, 0, -14, 0.09, 0.075, 0.055, 1); }
    // a ring of dust running out along the ground
    for (let i = 0; i < 18 * few; i++) { const a = (i / (18 * few)) * 6.28; this.puff(x + Math.cos(a), y + 0.15, z + Math.sin(a), Math.cos(a) * 13, 0.5, Math.sin(a) * 13, 0.75, 0.5, 2.4, 0, 0.4, 0.36, 0.29, 0.34); }
    this.glare = Math.max(this.glare, 1); this.glareAt.set(x, y + 1.6, z);
  }
  /** light of the last explosion, 1 fading to 0 */
  glare = 0; glareAt = new THREE.Vector3();
  /** Planks flying off a door. */
  splinters(x: number, y: number, z: number) {
    for (let i = 0; i < 26; i++) { const a = Math.random() * 6.28, v = 1.5 + Math.random() * 4; this.puff(x + (Math.random() - 0.5) * 0.8, y + 0.3 + Math.random() * 1.6, z + (Math.random() - 0.5) * 0.8, Math.cos(a) * v, 1 + Math.random() * 3, Math.sin(a) * v, 0.9, 0.035 + Math.random() * 0.06, 0, -11, 0.3, 0.2, 0.11, 1); }
    for (let i = 0; i < 6; i++) this.puff(x, y + 0.6 + i * 0.2, z, (Math.random() - 0.5) * 2, 0.4, (Math.random() - 0.5) * 2, 0.9, 0.35, 1, 0, 0.42, 0.36, 0.28, 0.35);
  }
  /** What comes out of a damaged engine: grey, then black, then flames. `amount` 0..1. */
  fumes(x: number, y: number, z: number, amount: number, fire: boolean) {
    const r = () => Math.random() - 0.5, d = 0.42 - amount * 0.38;
    this.puff(x + r() * 0.4, y, z + r() * 0.4, r() * 0.5, 1.6 + Math.random(), r() * 0.5, 1.4 + amount, 0.25, 1 + amount, 0.5, d, d, d, 0.22 + amount * 0.4);
    if (fire) for (let i = 0; i < 2; i++) this.puff(x + r() * 0.9, y - 0.1 + r() * 0.3, z + r() * 0.9, r() * 0.4, 1.8 + Math.random() * 1.4, r() * 0.4, 0.45, 0.42, 0.2, 0, 3.4, 1.25, 0.25, 0.75);
  }
  /** Spray thrown up from the surface; `big` is 1 for a jump in. */
  splash(x: number, z: number, big: number) { const n = Math.round(4 + 12 * big); for (let i = 0; i < n; i++) { const a = Math.random() * 6.28, v = (0.5 + Math.random()) * (0.6 + big * 1.3); this.puff(x + Math.cos(a) * 0.2, 0.05, z + Math.sin(a) * 0.2, Math.cos(a) * v, (0.8 + Math.random() * 2) * (0.5 + big), Math.sin(a) * v, 0.35 + big * 0.35, 0.05 + big * 0.05, 0.35, -8, 0.72, 0.8, 0.8, 0.5); } }
  dust(x: number, y: number, z: number, n: number) { for (let i = 0; i < n; i++) { const a = Math.random() * 6.28; this.puff(x, y + 0.05, z, Math.cos(a) * 1.1, 0.35, Math.sin(a) * 1.1, 0.8, 0.12, 0.6, 0, 0.42, 0.37, 0.28, 0.22); } }

  update(dt: number) {
    let n = 0;
    this.tracers = this.tracers.filter((t) => {
      t.t += dt * 420;
      const tail = Math.max(0, t.t - 9), head = Math.min(t.len, t.t);
      if (tail >= t.len) return false;
      const l = Math.max(0.01, head - tail);
      m.compose(v.copy(t.from).addScaledVector(t.dir, tail + l / 2), q.setFromUnitVectors(up, t.dir), s.set(1, 1, l));
      this.tm.setMatrixAt(n++, m);
      return true;
    });
    this.glare = Math.max(0, this.glare - dt * 3.2);
    this.tm.count = n; this.tm.instanceMatrix.needsUpdate = true;
    for (const f of this.flashes) if (f.s.visible && (f.t -= dt) <= 0) f.s.visible = false;
    for (let i = 0; i < MAX_P; i++) {
      if (this.life[i] <= 0) { this.A[i * 4 + 3] = 0; continue; }
      this.life[i] -= dt;
      const k = i * 3;
      this.vel[k + 1] += this.grav[i] * dt;
      for (let a = 0; a < 3; a++) { this.P[k + a] += this.vel[k + a] * dt; if (this.grav[i] > -1) this.vel[k + a] *= 1 - 2.2 * dt; }
      this.S[i] += this.grow[i] * dt;
      this.A[i * 4 + 3] = this.a0[i] * Math.max(0, this.life[i] / this.max[i]);
    }
    for (const a of ["position", "aCol", "aSize"]) this.pt.geometry.attributes[a].needsUpdate = true;
  }
}

/** The wall of the safe zone, and with it the lines drawn on the ground. */
export function makeZoneWall() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: time, uR: { value: 1 } },
    vertexShader: "varying vec3 vW; varying float vA; void main(){ vA = atan(position.z, position.x); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `${noiseGLSL} varying vec3 vW; varying float vA; uniform float uT, uR;
      void main(){
        float d = distance(cameraPosition, vW), h = clamp(vW.y/170.0, 0.0, 1.0);
        vec2 p = vec2(vA*uR, vW.y);
        float n = vnoise(p*0.05+vec2(uT*0.12,-uT*0.35))*0.6 + vnoise(p*0.2+vec2(-uT*0.25,-uT*0.7))*0.4;
        // upright seams and slow bands: a fence of light, readable from the other side of the map
        float seam = smoothstep(0.94,1.0, abs(fract(p.x/9.0)*2.0-1.0))*smoothstep(260.0,60.0,d);
        float band = smoothstep(0.9,1.0, abs(fract(p.y*0.085 - uT*0.16)*2.0-1.0));
        float a = (0.22 + n*0.24 + band*0.14 + seam*0.16)*pow(1.0-h,1.15) + smoothstep(2.6,0.0,abs(vW.y-0.2))*0.2;
        a *= mix(0.35,1.0,smoothstep(0.4,7.0,d))*mix(1.0,0.78,smoothstep(120.0,600.0,d))*0.82;
        gl_FragColor = vec4(mix(vec3(0.03,0.20,0.85), vec3(0.22,0.72,1.35), n*0.7+band*0.4), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const w = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 200, 192, 1, true).translate(0, 92, 0), mat);
  w.frustumCulled = false; w.renderOrder = 7;
  return {
    mesh: w,
    update(z: NetState["zone"] | null) {
      w.visible = !!z;
      const u = zoneRing.now.value;
      if (z) u.set(z.x, z.z, z.r, 1); else u.w = 0;
      if (z) { w.position.set(z.x, 0, z.z); w.scale.set(Math.max(z.r, 0.05), 1, Math.max(z.r, 0.05)); mat.uniforms.uR.value = z.r; }
    },
  };
}

/** The spot of Hold the zone: a low band of light around it and a marker above, in the colour of whoever holds it. */
export function makeHoldMark() {
  const color = { value: new THREE.Color("#e9e6da") };
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 3.4, 72, 1, true).translate(0, 0.2, 0), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uC: color },
    vertexShader: "varying float vH; void main(){ vH = position.y; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
    fragmentShader: "varying float vH; uniform vec3 uC; void main(){ gl_FragColor = vec4(uC, 0.55*pow(1.0-clamp((vH+0.4)/2.3,0.0,1.0),1.4));\n#include <colorspace_fragment>\n}",
  }));
  const flag = new THREE.Mesh(new THREE.CircleGeometry(0.42, 4), new THREE.MeshBasicMaterial({ depthTest: false, transparent: true, fog: false }));
  flag.material.color = color.value; flag.renderOrder = 19; ring.renderOrder = 6;
  const group = new THREE.Group(); group.add(ring, flag); group.visible = false;
  return {
    group,
    /** `by` is the colour of whoever holds it */
    update(h: NetState["hold"] | null, by: string | null, cam: THREE.Camera) {
      group.visible = !!h && h.r > 0;
      if (!h || !group.visible) return;
      group.position.set(h.x, h.y, h.z); ring.scale.set(h.r, 1, h.r);
      color.value.set(h.fight ? "#ffffff" : by ?? "#e9e6da");
      flag.position.y = 4.2; flag.quaternion.copy(cam.quaternion);
      flag.scale.setScalar(Math.max(1, cam.position.distanceTo(group.position) / 26));
    },
  };
}

/** Smoke grenades: soft balls that face the camera. Everyone gets the same number on every setting, so nobody sees through. */
export class SmokeView {
  static readonly PER = 30;
  readonly mesh: THREE.InstancedMesh;
  private info: THREE.InstancedBufferAttribute;
  constructor(clouds = 12) {
    const n = clouds * SmokeView.PER, g = new THREE.PlaneGeometry(1, 1);
    this.info = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2); g.setAttribute("aInfo", this.info);
    const mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uTint: daylight.tint },
      vertexShader: "attribute vec2 aInfo; varying vec2 vU; varying vec2 vI; void main(){ vU = uv; vI = aInfo; vec4 c = viewMatrix*instanceMatrix*vec4(0.0,0.0,0.0,1.0); float s = length(instanceMatrix[0].xyz), a = aInfo.x*6.28; c.xy += mat2(cos(a),sin(a),-sin(a),cos(a))*position.xy*s; vI.y *= smoothstep(0.6, 3.2, -c.z); gl_Position = projectionMatrix*c; }",
      fragmentShader: `${noiseGLSL} varying vec2 vU, vI; uniform vec3 uTint; void main(){ vec2 q = vU-0.5; float r = length(q)*2.0, n = vnoise(vU*3.5+vI.x*40.0)*0.6+vnoise(vU*9.0+vI.x*90.0)*0.4; float a = smoothstep(1.0,0.45,r+(n-0.5)*0.5)*vI.y; if (a < 0.01) discard; vec3 c = mix(vec3(0.34,0.36,0.38), vec3(0.72,0.73,0.72), clamp(q.y+0.45+n*0.35,0.0,1.0)); gl_FragColor = vec4(c*uTint, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
    });
    this.mesh = new THREE.InstancedMesh(g, mat, n);
    this.mesh.count = 0; this.mesh.frustumCulled = false; this.mesh.renderOrder = 8;
  }
  /** Returns how deep inside smoke the camera is, 0..1. */
  update(list: Map<string, NetSmoke> | undefined, now: number, cam: THREE.Vector3) {
    let n = 0, inside = 0;
    const clouds = list ? [...list].map(([id, c]) => ({ id: Number(id), c, d: cam.distanceToSquared(v.set(c.x, c.y, c.z)) })).sort((a, b) => b.d - a.d).slice(-12) : [];
    for (const { id, c, d } of clouds) {
      const age = now - c.at, grown = Math.min(1, Math.max(0, age / SMOKE_GROW_MS)), size = 0.25 + 0.75 * Math.sqrt(grown), fade = Math.min(1, Math.max(0, (SMOKE_MS - age) / 3500)), R = SMOKE_R * size;
      inside = Math.max(inside, fade * Math.min(1, Math.max(0, (R - Math.sqrt(d)) / 2.2)));
      for (let i = 0; i < SmokeView.PER; i++) {
        // points spread evenly through a flattened ball, drifting slowly
        const t = (i + 0.5) / SmokeView.PER, a = i * 2.39996 + id + age * 0.00009 * (i % 2 ? 1 : -1), y = 1 - t * 2, s2 = Math.sqrt(1 - y * y), k = R * 0.68 * (i % 3 === 0 ? 0.45 : 1);
        m.makeScale(R * 0.95, 1, 1).setPosition(c.x + Math.cos(a) * s2 * k, c.y + 0.9 * size + Math.max(-0.3, y * k * 0.62) + 0.9 * size, c.z + Math.sin(a) * s2 * k);
        this.mesh.setMatrixAt(n, m); this.info.setXY(n, ((id * 7 + i) * 0.618) % 1, 0.9 * fade * Math.min(1, age / 250)); n++;
      }
    }
    this.mesh.count = n;
    if (n) { this.mesh.instanceMatrix.needsUpdate = true; this.info.needsUpdate = true; }
    return inside;
  }
}
