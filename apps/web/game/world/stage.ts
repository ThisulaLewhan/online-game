import * as THREE from "three";
import type { ResultMsg } from "@dropzone/shared";
import { BANDS } from "../characters/parts";
import { Geo } from "./geo";

/** Where somebody stands on the winners' stage: metres to the left as the camera sees it, back, and up. */
export interface Place { id: string; left: number; back: number; up: number; won: boolean }
const STEPS = [[0, 0.62], [1.2, 0.4], [-1.2, 0.24]] as const;

/** The winner on the top step with second and third beside; a winning team shares one step. Everybody else applauds from the side. */
export function lineUp(r: ResultMsg, here: (id: string) => boolean): { list: Place[]; steps: [number, number, number][] } {
  const rows = r.rows.filter((p) => here(p.id)), list: Place[] = [], steps: [number, number, number][] = [];
  const beside = (rest: typeof rows, from: number) => rest.forEach((p, i) => list.push({ id: p.id, left: (i % 2 ? -1 : 1) * (from + Math.floor(i / 2) * 0.95), back: 0.25, up: 0, won: false }));
  if (r.team >= 0) {
    const top = rows.filter((p) => p.team === r.team), wide = Math.max(1.3, top.length * 1.05 + 0.2);
    steps.push([0, 0.42, wide]);
    top.forEach((p, i) => list.push({ id: p.id, left: ((top.length - 1) / 2 - i) * 1.05, back: 0, up: 0.42, won: true }));
    beside(rows.filter((p) => p.team !== r.team), wide / 2 + 0.6);
  } else if (r.winnerId) {
    rows.slice(0, 3).forEach((p, i) => { steps.push([STEPS[i][0], STEPS[i][1], 1.14]); list.push({ id: p.id, left: STEPS[i][0], back: 0, up: STEPS[i][1], won: p.id === r.winnerId }); });
    beside(rows.slice(3), 2.3);
  } else rows.forEach((p, i) => list.push({ id: p.id, left: ((rows.length - 1) / 2 - i) * 1.05, back: 0, up: 0, won: false }));
  return { list, steps };
}

// strokes of the numbers on the steps, as x, y, width, height in a 2 by 4 field
const DIGIT: [number, number, number, number][][] = [
  [[1, 2, 0.5, 4], [0.68, 3.4, 0.5, 0.5]],
  [[1, 3.75, 2, 0.5], [1.75, 2.9, 0.5, 1.7], [1, 2, 2, 0.5], [0.25, 1.1, 0.5, 1.7], [1, 0.25, 2, 0.5]],
  [[1, 3.75, 2, 0.5], [1.75, 2, 0.5, 4], [1.1, 2, 1.6, 0.5], [1, 0.25, 2, 0.5]],
];
const PAPER = 340;

export class StageView {
  readonly group = new THREE.Group();
  private steps = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }));
  private tags = new Map<string, THREE.Sprite>();
  private paper: THREE.Points;
  private rain = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uH: { value: 800 } }, vertexColors: true,
    vertexShader: `uniform float uT, uH; attribute vec4 aFall; varying vec3 vC; varying float vR, vA;
      void main(){ float t = max(0.0, uT - aFall.x*2.5), fall = 6.4/aFall.y, k = fract(t/fall); vC = color; vR = t*(2.0+aFall.z*5.0)+aFall.w*6.3; vA = step(aFall.x*2.5, uT)*smoothstep(1.0, 0.94, k)*smoothstep(24.0, 17.0, uT-aFall.x*3.0);
        vec3 p = position + vec3(sin(t*1.7+aFall.w*9.0)*0.35, 6.4*(1.0-k), cos(t*1.3+aFall.z*9.0)*0.3);
        vec4 m = modelViewMatrix*vec4(p, 1.0); gl_Position = projectionMatrix*m; gl_PointSize = uH*projectionMatrix[1][1]*0.5*0.085/max(0.5, -m.z); }`,
    fragmentShader: `varying vec3 vC; varying float vR, vA;
      void main(){ vec2 q = gl_PointCoord-0.5; float c = cos(vR), s = sin(vR); q = vec2(c*q.x-s*q.y, s*q.x+c*q.y);
        if (vA < 0.05 || abs(q.x) > 0.34*abs(cos(vR*1.7))+0.04 || abs(q.y) > 0.2) discard;
        gl_FragColor = vec4(vC, vA);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  constructor() {
    const p = new Float32Array(PAPER * 3), c = new Float32Array(PAPER * 3), f = new Float32Array(PAPER * 4), col = new THREE.Color();
    for (let i = 0; i < PAPER; i++) {
      p.set([(Math.random() - 0.5) * 8, 0, (Math.random() - 0.5) * 4.4], i * 3); col.set([...BANDS, "#f1eee2"][i % 7]); c.set([col.r, col.g, col.b], i * 3);
      f.set([Math.random(), 1 + Math.random() * 0.9, Math.random(), Math.random()], i * 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(p, 3)); g.setAttribute("color", new THREE.BufferAttribute(c, 3)); g.setAttribute("aFall", new THREE.BufferAttribute(f, 4));
    this.paper = new THREE.Points(g, this.rain); this.paper.frustumCulled = false; this.paper.renderOrder = 9;
    this.steps.castShadow = this.steps.receiveShadow = true;
    this.group.add(this.steps, this.paper); this.group.visible = false;
  }
  /** Builds the steps and name plates. The group's front, -z, faces the camera. */
  open(steps: [number, number, number][], people: { id: string; name: string; color: string }[], party: boolean) {
    this.close();
    const g = new Geo();
    if (!steps.length) g.box(0.01, 0.01, 0.01, "#000", 0, -1, 0);
    steps.forEach(([left, h, w], n) => {
      g.soft(w, h, 1.1, "#3f4434", left, h / 2, 0, 0, 0, 0, 0.05); g.box(w + 0.02, 0.05, 1.12, "#e0a040", left, h - 0.045, 0);
      const s = Math.min(0.075, (h - 0.12) / 5);
      // seen from the front, left is +x
      if (steps.length > 1) for (const [x, y, a, b] of DIGIT[n]) g.box(a * s, b * s, 0.02, "#f1eee2", left - (x - 1) * s, (h - 0.07) / 2 + (y - 2) * s, -0.556);
    });
    this.steps.geometry.dispose(); this.steps.geometry = g.build();
    for (const p of people) {
      const cv = document.createElement("canvas"); cv.width = 384; cv.height = 72;
      const c = cv.getContext("2d")!; c.font = `700 44px ${getComputedStyle(document.body).getPropertyValue("--f-display") || "sans-serif"}`;
      c.textAlign = "center"; c.textBaseline = "middle"; c.lineWidth = 8; c.lineJoin = "round"; c.strokeStyle = "rgba(20,23,15,0.85)"; c.strokeText(p.name, 192, 36, 360); c.fillStyle = p.color; c.fillText(p.name, 192, 36, 360);
      const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace;
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map, depthTest: false, transparent: true, toneMapped: false })); s.scale.set(1.5, 0.28, 1); s.renderOrder = 10;
      this.tags.set(p.id, s); this.group.add(s);
    }
    this.paper.visible = party; this.rain.uniforms.uT.value = 0; this.group.visible = true;
  }
  tag(id: string, x: number, y: number, z: number) { this.tags.get(id)?.position.set(x, y, z); }
  update(dt: number, height: number) { this.rain.uniforms.uT.value += dt; this.rain.uniforms.uH.value = height; }
  close() {
    this.group.visible = false;
    for (const s of this.tags.values()) { s.removeFromParent(); s.material.map?.dispose(); s.material.dispose(); }
    this.tags.clear();
  }
}
