import * as THREE from "three";
import { BOARDS, BOONS, CRATE_GUNS, CRATE_HOLD_MS, DOOR, GAP, LINTEL, PERKS, SILL, WEAPONS, isWeapon, type BoonId, type GameMap, type PerkId, type Station } from "@dropzone/shared";
import type { NetWave } from "@/lib/net";
import { sfx } from "../audio";
import type { Effects } from "../effects/effects";
import { gunMaterial, guns, itemGeo } from "../weapons/models";
import { Geo } from "./geo";

/** Paint of every machine: its body and its lit front. */
const PAINT: Record<PerkId, [string, string]> = { wind: ["#4d7f86", "#8fe3ea"], skin: ["#8c4637", "#ff9b7d"], hands: ["#a3812f", "#ffd873"], hard: ["#5b6b41", "#c9ec85"] };
const COLS = 2, CELL_W = 512, CELL_H = 128;
/** Where the plate with name and price hangs, as metres above the station's foot and in front of it, and how wide it is. */
const PLATE: Record<Station["k"], [up: number, out: number, wide: number]> = { gun: [2.1, 0.06, 1.42], perk: [1.72, 0.425, 1.08], gear: [1.98, 0.05, 1.3], crate: [0.42, 0.49, 1.1], bench: [1.98, -0.36, 1.6], power: [2.0, 0.05, 1.3] };

interface Plate { name: string; note: string; ink: string; x: number; y: number; z: number; yaw: number; wide: number; kind: "always" | "power" | number }

/** Names and prices are written on one picture, so that all of them together cost one texture. */
function plates(list: Plate[]) {
  const rows = Math.ceil(list.length / COLS), cv = document.createElement("canvas"); cv.width = COLS * CELL_W; cv.height = rows * CELL_H;
  const c = cv.getContext("2d")!, face = getComputedStyle(document.body).getPropertyValue("--f-display") || "sans-serif";
  list.forEach((p, i) => {
    const x = (i % COLS) * CELL_W, y = Math.floor(i / COLS) * CELL_H;
    c.fillStyle = "#1b1d17"; c.fillRect(x, y, CELL_W, CELL_H); c.strokeStyle = p.ink; c.lineWidth = 5; c.strokeRect(x + 7, y + 7, CELL_W - 14, CELL_H - 14);
    c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = p.ink; c.font = `700 66px ${face}`; c.fillText(p.name, x + CELL_W / 2, y + (p.note ? 42 : 66), CELL_W - 40);
    if (p.note) { c.fillStyle = "#e9e6da"; c.font = `600 46px ${face}`; c.fillText(p.note, x + CELL_W / 2, y + 93, CELL_W - 40); }
  });
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const geo = (own: (p: Plate) => boolean) => {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    list.forEach((p, i) => {
      if (!own(p)) return;
      const u = (i % COLS) / COLS, v = 1 - Math.floor(i / COLS) / rows, w = p.wide / 2, h = p.wide / 8, cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), n = pos.length / 3;
      for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(p.x + cs * a * w, p.y + b * h, p.z - sn * a * w); uv.push(u + (a > 0 ? 1 / COLS : 0), v - (b > 0 ? 0 : 1 / rows)); }
      idx.push(n, n + 1, n + 2, n, n + 2, n + 3);
    });
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
    return g;
  };
  return { tex, geo };
}

/** One of the things the dead leave behind, about half a metre high around its middle. */
function boon(k: BoonId) {
  const g = new Geo(), a = "#ffd873", b = "#e79a3c";
  if (k === "ammo") { g.box(0.5, 0.3, 0.3, "#7c8a52", 0, -0.05, 0); g.box(0.54, 0.06, 0.34, "#5d693b", 0, 0.12, 0); for (let i = 0; i < 4; i++) { g.cyl(0.035, 0.035, 0.2, a, -0.17 + i * 0.113, 0.22, 0); g.cyl(0.005, 0.034, 0.09, b, -0.17 + i * 0.113, 0.365, 0); } }
  else if (k === "double") { // a cross and a two
    for (const s of [-1, 1]) g.box(0.07, 0.36, 0.1, a, -0.2, -0.06, 0, 0, 0, s * 0.7);
    for (const [x, y, w, h] of [[0.15, 0.24, 0.26, 0.08], [0.25, 0.13, 0.08, 0.2], [0.15, 0.02, 0.26, 0.08], [0.06, -0.1, 0.08, 0.2], [0.15, -0.22, 0.26, 0.08]]) g.box(w, h, 0.1, a, x, y, 0);
  } else if (k === "onehit") { // a skull
    g.soft(0.42, 0.38, 0.42, "#efe7cf", 0, 0.08, 0, 0, 0, 0, 0.8); g.soft(0.26, 0.16, 0.26, "#e2d8bb", 0, -0.14, 0.05, 0, 0, 0, 0.4);
    for (const z of [1, -1]) for (const x of [-0.09, 0.09]) g.soft(0.11, 0.12, 0.07, "#2a1c12", x, 0.05, z * 0.19, 0, 0, 0, 0.7);
  } else if (k === "blast") { g.soft(0.36, 0.42, 0.36, b, 0, -0.04, 0, 0, 0, 0, 0.75); g.cyl(0.08, 0.1, 0.12, "#4b4d44", 0, 0.2, 0); g.box(0.05, 0.03, 0.24, "#4b4d44", 0.02, 0.27, 0.06, 0.4); for (let i = 0; i < 3; i++) g.cyl(0.187, 0.187, 0.03, "#5a3a16", 0, -0.14 + i * 0.1, 0, 0, 0, 0, 18); }
  else { g.box(0.08, 0.5, 0.08, "#b98a52", 0, -0.08, 0, 0, 0, 0.5); g.box(0.34, 0.14, 0.14, "#8f9a9c", -0.13, 0.17, 0, 0, 0, 0.5); }
  return g.build();
}
/** A soft column of light over something that should be found. */
function column() {
  const g = new THREE.CylinderGeometry(0.34, 0.34, 1, 12, 6, true).translate(0, 0.5, 0), y = g.attributes.position, c = new Float32Array(y.count * 3);
  for (let i = 0; i < y.count; i++) c.fill(Math.pow(1 - y.getY(i), 1.6), i * 3, i * 3 + 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3)); return g;
}

/** Everything on the grounds of the hospital that zombie waves are about: windows, guns on the walls, machines, the crate, and what the dead leave behind. */
export class WaveView {
  group = new THREE.Group();
  private planks: THREE.InstancedMesh; private falls = new Map<number, number>(); private had: number[];
  private lit: THREE.MeshBasicMaterial; private gates: { door: number; mesh: THREE.Mesh }[] = [];
  private crate = new THREE.Group(); private lid: THREE.Mesh; private prize: THREE.Mesh; private beam: THREE.Mesh;
  private boons = new Map<string, { g: THREE.Group; k: BoonId; at: number }>(); private shapes = new Map<BoonId, THREE.BufferGeometry>();
  private glow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, emissive: "#8a5a18", emissiveIntensity: 0.8 });
  private shine = new THREE.MeshBasicMaterial({ color: "#ffc873", vertexColors: true, transparent: true, opacity: 0.2, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
  private steel = Object.assign(gunMaterial.clone(), { emissive: new THREE.Color("#8d8a80"), emissiveIntensity: 0.16 });
  private own: { dispose(): void }[] = []; private pillar = column(); private first = true; private t = 0; private power: boolean | null = null;

  constructor(private map: GameMap) {
    const site = map.waves!, solid = new Geo(), lights = new Geo(), body = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, metalness: 0.1 }), list: Plate[] = [];
    this.lit = new THREE.MeshBasicMaterial({ vertexColors: true });
    const steady = new Geo();
    for (const s of site.stations) {
      const M = new THREE.Matrix4().makeRotationY(s.yaw).setPosition(s.x, s.y, s.z), [up, out, wide] = PLATE[s.k]; solid.base = lights.base = steady.base = M;
      const plate = (name: string, note: string, ink: string, kind: Plate["kind"]) => { if (s.k !== "crate") list.push({ name, note, ink, x: s.x + Math.sin(s.yaw) * out, y: s.y + up, z: s.z + Math.cos(s.yaw) * out, yaw: s.yaw, wide, kind }); };
      if (s.k === "gun" && isWeapon(s.what)) {
        // A board that is lit from above, so that the gun stands out against it in the dark.
        for (let i = 0; i < 3; i++) steady.box(1.36, 0.2, 0.03, ["#4b3b27", "#5d4a31", "#735c3d"][i], 0, 1.3 + i * 0.21, 0); solid.box(1.42, 0.05, 0.16, "#33352f", 0, 1.86, 0.06); steady.box(1.1, 0.02, 0.08, "#ffd9a0", 0, 1.83, 0.08);
        for (const x of [-0.3, 0.3]) solid.box(0.03, 0.05, 0.12, "#33352f", x, 1.4, 0.06);
        const g = guns()[s.what].geo; if (!g.boundingBox) g.computeBoundingBox();
        const mid = g.boundingBox!.getCenter(new THREE.Vector3()), gun = new THREE.Mesh(g, this.steel), turn = new THREE.Group();
        // It hangs with its barrel to the left, in front of the boards.
        gun.position.copy(mid).negate(); turn.add(gun); turn.rotation.y = s.yaw + Math.PI / 2; turn.position.set(s.x + Math.sin(s.yaw) * 0.1, s.y + 1.52, s.z + Math.cos(s.yaw) * 0.1); turn.scale.setScalar(1.15); this.group.add(turn);
        plate(WEAPONS[s.what].name, `${s.price} points`, "#ffd873", "always");
      } else if (s.k === "perk") {
        const id = s.what as PerkId, [paint, light] = PAINT[id], L = id === "wind" ? steady : lights;
        solid.box(1.15, 2.05, 0.74, paint, 0, 1.025, -0.02, 0, 0, 0, 0.35); solid.box(1.19, 0.12, 0.8, "#2f322b", 0, 0.06, 0); solid.box(1.19, 0.08, 0.8, "#2f322b", 0, 2.02, 0);
        solid.box(0.9, 0.86, 0.04, "#22241e", 0, 1.05, 0.36); solid.box(0.44, 0.24, 0.06, "#15160f", 0, 0.4, 0.355);
        // bottles behind the glass
        for (let r = 0; r < 2; r++) for (let i = 0; i < 5; i++) { const x = -0.32 + i * 0.16; L.cyl(0.045, 0.045, 0.2, light, x, 0.82 + r * 0.38, 0.39); L.cyl(0.018, 0.03, 0.08, light, x, 0.96 + r * 0.38, 0.39); }
        for (const x of [-0.54, 0.54]) L.box(0.035, 1.5, 0.03, light, x, 1.1, 0.365);
        plate(PERKS[id].name, `${s.price} points`, light, id === "wind" ? "always" : "power");
      } else if (s.k === "gear") {
        solid.box(1.1, 0.06, 0.34, "#7d6a4e", 0, 1.12, 0.17); solid.box(1.1, 0.72, 0.04, "#8d9a8c", 0, 1.45, 0.01); for (const x of [-0.45, 0.45]) solid.box(0.05, 0.24, 0.26, "#5b4c36", x, 0.98, 0.13);
        const geo = itemGeo(s.what); this.own.push(geo);
        for (const x of s.what === "vest2" ? [0] : [-0.28, 0.28]) { const it = new THREE.Mesh(geo, body); it.position.set(s.x + Math.sin(s.yaw) * 0.2 + Math.cos(s.yaw) * x, s.y + 1.16, s.z + Math.cos(s.yaw) * 0.2 - Math.sin(s.yaw) * x); it.rotation.y = s.yaw + x; this.group.add(it); }
        plate(s.what === "medkit" ? "Med kit" : s.what === "frag" ? "Frag grenades" : "Heavy vest, helmet", `${s.price} points`, "#cfe0b0", "always");
      } else if (s.k === "bench") {
        solid.box(2.1, 0.09, 0.85, "#7d6a4e", 0, 0.9, 0); for (const x of [-0.92, 0.92]) for (const z of [-0.32, 0.32]) solid.box(0.1, 0.86, 0.1, "#5b4c36", x, 0.43, z); solid.box(1.9, 0.05, 0.7, "#6f5c42", 0, 0.24, 0);
        solid.box(0.3, 0.16, 0.2, "#4f5f66", -0.7, 1.03, 0.1); solid.box(0.12, 0.12, 0.34, "#3a4246", -0.7, 1.14, 0.12); solid.cyl(0.03, 0.03, 0.3, "#c5c5bb", -0.7, 1.02, 0.3, 0, 0, Math.PI / 2);
        solid.box(2, 0.8, 0.05, "#5d5a4c", 0, 1.4, -0.4); for (let i = 0; i < 6; i++) solid.box(0.04, 0.22 + (i % 3) * 0.06, 0.03, "#a9aba4", -0.75 + i * 0.13, 1.28, -0.36);
        lights.cyl(0.03, 0.09, 0.12, "#ffe2a8", 0.75, 1.28, 0.02); solid.cyl(0.015, 0.015, 0.36, "#3a3b36", 0.75, 1.1, -0.06);
        plate("Workbench", "Makes the gun in your hand better", "#ffb35c", "power");
      } else if (s.k === "power") {
        solid.box(0.8, 1, 0.16, "#6a7372", 0, 1.25, 0.06, 0, 0, 0, 0.3); solid.box(0.66, 0.86, 0.03, "#525b5a", 0, 1.25, 0.15); solid.box(0.2, 0.4, 0.03, "#2c302e", 0, 1.25, 0.17); solid.box(0.07, 0.3, 0.09, "#b8402c", 0, 1.32, 0.21, -0.5);
        for (const x of [-0.24, 0.24]) lights.cyl(0.035, 0.035, 0.03, "#a8f08c", x, 1.55, 0.17, Math.PI / 2);
        plate("Main switch", "Brings the power back", "#ffb35c", "always");
      } else {
        // The empty place where the crate may stand one day.
        solid.box(2.1, 0.05, 1.15, "#5b4c36", 0, 0.02, 0);
      }
    }
    for (const g of site.gates) {
      const d = map.doors[g.door], n = list.length;
      for (const s of [0, Math.PI]) list.push({ name: "Gate", note: `${g.price} points`, ink: "#ffd873", x: d.x + Math.sin(d.yaw + s) * 0.09, y: d.y + 1.62, z: d.z + Math.cos(d.yaw + s) * 0.09, yaw: d.yaw + s, wide: 1.4, kind: n });
    }
    const { tex, geo } = plates(list), sign = new THREE.MeshBasicMaterial({ map: tex }); this.sign = new THREE.MeshBasicMaterial({ map: tex });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.group) => { const q = new THREE.Mesh(g, m); this.own.push(g); to.add(q); return q; };
    const still = add(solid.build(), body); still.castShadow = still.receiveShadow = true;
    add(lights.build(), this.lit); add(steady.build(), new THREE.MeshBasicMaterial({ vertexColors: true })); add(geo((p) => p.kind === "always"), sign); add(geo((p) => p.kind === "power"), this.sign);
    let n = list.length - site.gates.length * 2; for (const g of site.gates) { const id = n; this.gates.push({ door: g.door, mesh: add(geo((p) => p.kind === id), sign) }); n += 2; }

    const board = new Geo(); board.box(1, 1, 1, "#ffffff");
    this.planks = new THREE.InstancedMesh(board.build(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 }), site.breaches.length * BOARDS);
    this.planks.castShadow = this.planks.receiveShadow = true; this.planks.frustumCulled = false; this.group.add(this.planks); this.own.push(this.planks.geometry, this.planks);
    this.had = site.breaches.map(() => BOARDS); const c = new THREE.Color();
    for (let i = 0; i < this.planks.count; i++) { this.planks.setColorAt(i, c.set(["#8b7350", "#7a6547", "#96805c", "#6e5a3e"][(i * 7) % 4])); this.nail(i, 0); }

    // The crate: a chest whose lid opens over whatever it has found.
    const chest = new Geo(); for (let i = 0; i < 3; i++) chest.box(1.86, 0.2, 0.9, i % 2 ? "#6b7a4a" : "#74844f", 0, 0.14 + i * 0.22, 0); for (const x of [-0.8, 0.8]) chest.box(0.1, 0.7, 0.96, "#3f492c", x, 0.36, 0);
    const mark = new Geo(); for (const s of [-1, 1]) { mark.box(0.5, 0.06, 0.02, "#ffd873", 0, 0.42, s * 0.47, 0, 0, 0.5); mark.box(0.5, 0.06, 0.02, "#ffd873", 0, 0.42, s * 0.47, 0, 0, -0.5); }
    const lid = new Geo(); lid.box(1.92, 0.1, 0.96, "#5f6d40", 0, 0.05, 0.48); for (const x of [-0.8, 0.8]) lid.box(0.1, 0.03, 0.98, "#3f492c", x, 0.11, 0.48);
    add(chest.build(), body, this.crate).castShadow = true; add(mark.build(), sign.clone(), this.crate).material = new THREE.MeshBasicMaterial({ vertexColors: true });
    this.lid = add(lid.build(), body, this.crate); this.lid.position.set(0, 0.7, -0.48);
    this.prize = new THREE.Mesh(guns().rifle.geo, gunMaterial); this.prize.visible = false; this.crate.add(this.prize);
    this.beam = new THREE.Mesh(this.pillar, this.shine); this.beam.scale.set(0.9, 7, 0.9); this.beam.position.y = 0.85; this.crate.add(this.beam); this.group.add(this.crate);
    this.own.push(this.pillar, tex, body, this.lit, this.sign, sign, this.glow, this.shine, this.steel);
  }
  private sign: THREE.MeshBasicMaterial;

  /** Puts one plank where it belongs, or part of the way down. `t` runs from 0 to 1 while it falls. */
  private nail(i: number, t: number) {
    const b = this.map.waves!.breaches[Math.floor(i / BOARDS)], k = i % BOARDS, r = Math.sin(i * 12.9898) * 43758.5453, tilt = ((r - Math.floor(r)) - 0.5) * 0.2, h = (LINTEL - SILL) / BOARDS;
    const out = 0.33 + (k % 2) * 0.05 + t * 0.7, y = b.y + (k + 0.5) * h - t * t * (b.y - this.map.height(b.x + b.nx, b.z + b.nz) + k * h);
    q.setFromEuler(e.set(t * 1.5, Math.atan2(b.nx, b.nz), tilt + t * 0.5));
    this.planks.setMatrixAt(i, m.compose(v.set(b.x + b.nx * out, y, b.z + b.nz * out), q, one.set(GAP + 0.55, h * 0.8, 0.055).multiplyScalar(t >= 1 ? 0 : 1))); this.planks.instanceMatrix.needsUpdate = true;
  }

  update(dt: number, w: NetWave | null, now: number, doors: ArrayLike<number>, fx: Effects) {
    this.t += dt; const site = this.map.waves!, quiet = this.first || !w; this.first = !w;
    for (let i = 0; i < this.had.length; i++) {
      const want = w?.boards?.[i] ?? BOARDS, b = site.breaches[i];
      while (this.had[i] !== want) {
        const down = this.had[i] > want, k = i * BOARDS + (down ? --this.had[i] : this.had[i]++);
        if (quiet) { this.falls.delete(k); this.nail(k, down ? 1 : 0); continue; }
        if (down) { this.falls.set(k, 0); sfx.crack([b.x, b.y + 0.8, b.z]); fx.dust(b.x + b.nx * 0.5, b.y + 0.4, b.z + b.nz * 0.5, 3); } else { this.falls.delete(k); this.nail(k, 0); sfx.nail([b.x, b.y + 0.8, b.z]); }
      }
    }
    for (const [k, t] of this.falls) { const n = Math.min(1, t + dt * 1.7); this.nail(k, n); if (n >= 1) this.falls.delete(k); else this.falls.set(k, n); }
    for (const g of this.gates) g.mesh.visible = !w || doors[g.door] !== DOOR.GONE;
    const power = !!w?.power;
    if (power !== this.power) { this.power = power; this.lit.color.setScalar(power ? 1 : 0.1); this.sign.color.setScalar(power ? 1 : 0.3); }

    const at = site.stations.find((s) => s.k === "crate" && Number(s.what) === (w?.crate ?? 0))!; this.crate.position.set(at.x, at.y, at.z); this.crate.rotation.y = at.yaw;
    const busy = !!w?.by, since = busy ? now - w!.out : 0, want = busy ? -1.9 : 0;
    this.lid.rotation.x += (want - this.lid.rotation.x) * Math.min(1, dt * 7); // The light would only be in the way of what is in the crate.
    this.beam.visible = !!w && !busy; this.beam.scale.y = 7 + Math.sin(this.t * 1.4) * 0.4;
    this.prize.visible = busy;
    if (busy) {
      // It shows one gun after the other, slower and slower, then the one that was found sinks back in.
      const step = Math.floor(Math.pow(Math.max(0, -since) / 3200, 0.6) * 22), id = since >= 0 && isWeapon(w!.gun) ? w!.gun : CRATE_GUNS[(step * 5) % CRATE_GUNS.length][0], g = guns()[id].geo;
      if (this.prize.geometry !== g) { this.prize.geometry = g; if (since < 0) sfx.dial(); else sfx.pickup(); }
      if (!g.boundingBox) g.computeBoundingBox(); const c = g.boundingBox!.getCenter(v);
      this.prize.rotation.y = Math.PI / 2; this.prize.position.set(-c.z, 1.35 - c.y - 0.55 * Math.max(0, since / CRATE_HOLD_MS) + (since < 0 ? (since / 3200) * 0.5 : 0), c.x);
    }

    if (w?.boons) w.boons.forEach((b, id) => {
      let o = this.boons.get(id);
      if (!o) {
        const k = b.k as BoonId, g = new THREE.Group(); let shape = this.shapes.get(k); if (!BOONS[k]) return; if (!shape) { shape = boon(k); this.shapes.set(k, shape); this.own.push(shape); }
        g.add(new THREE.Mesh(shape, this.glow)); const beam = new THREE.Mesh(this.pillar, this.shine); beam.scale.set(1, 3.4, 1); beam.position.y = -0.8; g.add(beam); g.position.set(b.x, b.y + 0.85, b.z); this.group.add(g);
        this.boons.set(id, (o = { g, k, at: this.t })); sfx.chime([b.x, b.y + 1, b.z]);
      }
      const left = b.until - now; o.g.children[0].rotation.y = this.t * 1.8; o.g.position.y = b.y + 0.85 + Math.sin(this.t * 2.4) * 0.07;
      // It blinks before it goes.
      o.g.visible = left > 6000 || Math.floor(left / 220) % 2 === 0;
    });
    for (const [id, o] of this.boons) if (!w?.boons?.has(id)) { this.group.remove(o.g); this.boons.delete(id); }
  }
  dispose() { for (const o of this.own) o.dispose(); }
}
const q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), m = new THREE.Matrix4(), v = new THREE.Vector3(), one = new THREE.Vector3();
