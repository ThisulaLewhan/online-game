import * as THREE from "three";
import type { NetState } from "@/lib/net";
import { noiseGLSL } from "../world/textures";
import { time } from "../world/env";

const MAX_P = 500, MAX_T = 48;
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
      transparent: true, depthWrite: false,
      vertexShader: "attribute vec4 aCol; attribute float aSize; varying vec4 vC; void main(){ vC=aCol; vec4 p=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*p; gl_PointSize=min(aSize*projectionMatrix[1][1]*420.0/max(-p.z,0.2),220.0); }",
      fragmentShader: "varying vec4 vC; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.1,length(d)); if(vC.a*a<0.01) discard; gl_FragColor=vec4(vC.rgb,vC.a*a);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n}",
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

/** The wall of the safe zone. */
export function makeZoneWall() {
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: time, uR: { value: 1 } },
    vertexShader: "varying vec3 vW; varying float vA; void main(){ vA = atan(position.z, position.x); vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; gl_Position=projectionMatrix*viewMatrix*w; }",
    fragmentShader: `${noiseGLSL} varying vec3 vW; varying float vA; uniform float uT, uR;
      void main(){
        float d = distance(cameraPosition, vW), h = clamp(vW.y/62.0, 0.0, 1.0);
        vec2 p = vec2(vA*uR, vW.y);
        float n = vnoise(p*0.09+vec2(uT*0.25,-uT*0.5))*0.6 + vnoise(p*0.35+vec2(-uT*0.4,-uT*0.9))*0.4;
        float lines = smoothstep(0.93,1.0, abs(fract(p.y*0.25 - uT*0.12)*2.0-1.0));
        float a = (0.10 + n*0.26 + lines*0.10)*pow(1.0-h,1.4) + smoothstep(1.6,0.0,abs(vW.y-0.2))*0.12;
        a *= smoothstep(0.4,5.0,d)*mix(1.0,0.75,smoothstep(100.0,400.0,d));
        gl_FragColor = vec4(mix(vec3(0.62,0.20,0.07), vec3(0.95,0.46,0.18), n), a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const w = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 70, 128, 1, true).translate(0, 27, 0), mat);
  w.frustumCulled = false; w.renderOrder = 7;
  return {
    mesh: w,
    update(z: NetState["zone"] | null) {
      w.visible = !!z && z.r < 285;
      if (z) { w.position.set(z.x, 0, z.z); w.scale.set(Math.max(z.r, 0.05), 1, Math.max(z.r, 0.05)); mat.uniforms.uR.value = z.r; }
    },
  };
}
