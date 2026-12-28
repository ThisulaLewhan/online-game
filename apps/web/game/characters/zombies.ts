import * as THREE from "three";
import { SPIT_R, sizeOfKind, Z, ZK, Z_LAG_MS, Z_RISE_MS, type ZombiePose, clamp, lerp, unpackBody, wrapAngle } from "@dropzone/shared";
import { sfx } from "../audio";
import type { Effects } from "../effects/effects";
import { session } from "../systems/session";
import { Geo } from "../world/geo";

/** As many as the server can send. */
const MOST = 176;
/** Bodies drawn in full close by, and as a plain shape further off, with how far that is in metres. */
const FULL = 48, PLAIN = 360, FULL_FAR = 34, PLAIN_FAR = 260;
/** Parts that move by themselves. Everything about a limb is worked out on the graphics card, so all of them are one draw call. */
const P = { TORSO: 0, HEAD: 1, ARM_L: 2, ARM_R: 3, FORE_L: 4, FORE_R: 5, THIGH_L: 6, THIGH_R: 7, SHIN_L: 8, SHIN_R: 9 } as const;
/** Where the joints are: height, and depth for some. Climbers go on all fours, so theirs are elsewhere. */
interface Rig { hip: number[]; knee: number[]; shoulder: number[]; elbow: number[]; neck: number[]; swing: number }
const UPRIGHT: Rig = { hip: [0, 0.88, 0], knee: [0, 0.47, 0], shoulder: [0.25, 1.36, -0.2], elbow: [0.31, 0.98, -0.2], neck: [0, 1.42, -0.2], swing: 0.3 };
const CRAWL: Rig = { hip: [0, 0.6, 0.34], knee: [0, 0.4, 0.02], shoulder: [0.23, 0.76, -0.34], elbow: [0.42, 0.46, -0.3], neck: [0, 0.8, -0.44], swing: 0.55 };

/** Colours of one kind. All of them are close to the ground and the trees at night: a lamp has to find them. */
interface Skin { bone: string; old: string; flesh: string; rot: string; rag: string }
const DARK = "#080908", TOOTH = "#57523f";
const SKINS: Record<number, Skin> = {
  [ZK.HOLLOW]: { bone: "#3d3b31", old: "#2e2c25", flesh: "#262c26", rot: "#1b211d", rag: "#141210" },
  [ZK.SCREAMER]: { bone: "#37343a", old: "#29262c", flesh: "#2a2329", rot: "#191619", rag: "#121115" },
  [ZK.SLEEPER]: { bone: "#33362a", old: "#272b20", flesh: "#252e1e", rot: "#1a2116", rag: "#15170f" },
  [ZK.CLIMBER]: { bone: "#42261f", old: "#331c18", flesh: "#3a1814", rot: "#230f0d", rag: "#150b0a" },
  [ZK.WARDEN]: { bone: "#40392f", old: "#2f2a22", flesh: "#332a24", rot: "#211a16", rag: "#1d1f24" },
  [ZK.SPITTER]: { bone: "#36372a", old: "#2a2b20", flesh: "#303420", rot: "#22261a", rag: "#15150f" },
};

function built(g: Geo, part: number[]) {
  const b = new THREE.BufferGeometry(), take = (f: { a: Float32Array; n: number }) => f.a.slice(0, f.n);
  b.setAttribute("position", new THREE.BufferAttribute(take(g.pos), 3)); b.setAttribute("normal", new THREE.BufferAttribute(take(g.nor), 3)); b.setAttribute("color", new THREE.BufferAttribute(take(g.col), 3));
  b.setAttribute("aPart", new THREE.BufferAttribute(Float32Array.from(part), 1));
  return b;
}

/** Same numbers every time, so a kind always looks the same. */
function seeded(n: number) { let s = n * 7919; return () => { s = (s * 16807 + 11) % 2147483647; return s / 2147483647; }; }
/** Bent double, bare ribs, arms down to the shins: nothing a player can look like, at any distance. Looks along -z. */
function figure(kind: number) {
  const g = new Geo(), part: number[] = [], { bone, old, flesh, rot, rag } = SKINS[kind], dark = DARK, { shoulder: SHOULDER, elbow: ELBOW } = UPRIGHT, KNEE = UPRIGHT.knee[1], r = seeded(kind + 3);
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
    if (kind === ZK.SCREAMER) {
      // The remains of a long gown, and a chest torn open from the jaw down.
      for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283; g.box(0.11, 0.62 + (i % 3) * 0.07, 0.015, i % 2 ? rag : rot, Math.sin(a) * 0.2, 0.55, Math.cos(a) * 0.17, Math.cos(a) * -0.16, a, 0); }
      g.box(0.1, 0.3, 0.05, dark, 0, 1.22, -0.225, -0.42); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.box(0.05, 0.014, 0.014, bone, s * 0.055, 1.13 + i * 0.06, -0.225 - i * 0.026, 0, s * 0.5, s * 0.35);
    }
    if (kind === ZK.SLEEPER) {
      // It has lain so long that things grow on it: plates of fungus and moss over the back and shoulders.
      g.soft(0.42, 0.44, 0.3, rot, 0, 1.17, -0.03, -0.42); g.soft(0.36, 0.3, 0.32, flesh, 0, 0.95, -0.03);
      for (let i = 0; i < 16; i++) { const k = r(), s = r() - 0.5; g.cyl(0.05 + r() * 0.06, 0.02, 0.025, i % 3 ? "#3a3422" : "#454030", s * 0.36, 0.95 + k * 0.45, 0.16 - k * 0.2, -0.5 + r() * 0.5, 0, s, 7); }
      for (let i = 0; i < 14; i++) g.box(0.012, 0.16 + r() * 0.2, 0.012, "#20270f", (r() - 0.5) * 0.4, 1.0 + r() * 0.3, r() * 0.14, 0.3, 0, (r() - 0.5) * 0.6);
    }
    if (kind === ZK.WARDEN) {
      // Once in charge of the locked gates: slabs of riot armour rusted onto the bones, chains, and the keys.
      g.soft(0.5, 0.46, 0.34, flesh, 0, 1.18, -0.06, -0.42, 0, 0, 0.5); g.soft(0.4, 0.34, 0.34, rag, 0, 0.92, -0.02);
      g.box(0.44, 0.4, 0.05, "#3b3f42", 0, 1.16, -0.27, -0.42); g.box(0.36, 0.05, 0.06, "#50443a", 0, 1.1, -0.27, -0.42); g.box(0.36, 0.05, 0.06, "#50443a", 0, 1.24, -0.32, -0.42); g.box(0.4, 0.42, 0.05, "#34383b", 0, 1.2, 0.12, -0.42);
      for (const s of [-1, 1]) { g.soft(0.24, 0.14, 0.26, "#3f4346", s * 0.27, 1.4, -0.14, -0.2, 0, s * -0.35, 0.35); g.box(0.2, 0.03, 0.22, "#5a4634", s * 0.29, 1.47, -0.14, -0.2, 0, s * -0.35); for (let i = 0; i < 3; i++) g.cyl(0.004, 0.02, 0.1, "#6b6a62", s * (0.22 + i * 0.05), 1.51 - i * 0.02, -0.14, 0, 0, s * -0.35, 6); }
      for (let i = 0; i < 9; i++) g.box(0.05, 0.03, 0.03, "#6b6a62", -0.2 + i * 0.05, 1.34 - i * 0.045, -0.33 + i * 0.012, 0, 0, i % 2 ? 0.7 : -0.7);
      for (let i = 0; i < 4; i++) g.box(0.02, 0.13, 0.012, "#8c7a4c", 0.17 + i * 0.022, 0.8, -0.17, 0.1, 0, (i - 1.5) * 0.2);
    }
    if (kind === ZK.SPITTER) {
      // A swollen belly and throat, full of what it spits.
      g.soft(0.46, 0.44, 0.42, flesh, 0, 0.98, -0.14, -0.2); g.soft(0.36, 0.34, 0.3, rot, 0, 1.24, -0.14, -0.4);
      for (let i = 0; i < 12; i++) { const a = (r() - 0.5) * 2.6, y = 0.84 + r() * 0.34, d = 0.05 + r() * 0.05; g.soft(d, d, d, i % 2 ? "#4b4a20" : "#3d3c1a", Math.sin(a) * 0.21, y, -0.14 - Math.cos(a) * 0.19); }
    }
  });
  as(P.HEAD, () => {
    g.box(0.07, 0.15, 0.08, flesh, 0, 1.43, -0.23, -0.7);
    if (kind === ZK.WARDEN) { g.soft(0.27, 0.2, 0.3, "#34383b", 0, 1.63, -0.27, 0.12, 0, 0, 0.6); g.box(0.26, 0.03, 0.06, "#50443a", 0, 1.58, -0.42); for (let i = 0; i < 5; i++) g.box(0.014, 0.2, 0.014, "#6b6a62", -0.09 + i * 0.045, 1.49, -0.45); g.box(0.24, 0.02, 0.02, "#6b6a62", 0, 1.41, -0.45); }
    if (kind === ZK.SCREAMER) {
      // The jaw hangs down to the chest. Long wet hair on both sides of it.
      g.box(0.11, 0.2, 0.06, dark, 0, 1.36, -0.39); g.box(0.13, 0.04, 0.11, bone, 0, 1.25, -0.36, 0.3); for (const s of [-1, 1]) g.box(0.018, 0.2, 0.03, flesh, s * 0.062, 1.36, -0.39);
      for (let i = 0; i < 18; i++) { const a = (i / 17 - 0.5) * 4.4; g.box(0.03, 0.42 + (i % 4) * 0.06, 0.014, "#0c0b0c", Math.sin(a) * 0.115, 1.42, -0.29 + Math.cos(a) * 0.12, 0.06, a, 0); }
    }
    if (kind === ZK.SLEEPER) for (let i = 0; i < 9; i++) { const a = r() * 6.283; g.cyl(0.055 + r() * 0.045, 0.02, 0.022, i % 2 ? "#3a3422" : "#4a4330", Math.sin(a) * 0.08, 1.56 + r() * 0.1, -0.29 + Math.cos(a) * 0.09, Math.cos(a) * 0.9, 0, -Math.sin(a) * 0.9, 7); }
    if (kind === ZK.SPITTER) { g.soft(0.24, 0.24, 0.2, flesh, 0, 1.4, -0.33); g.soft(0.13, 0.13, 0.12, "#4b4a20", 0, 1.35, -0.4); g.box(0.16, 0.09, 0.03, dark, 0, 1.435, -0.43); }
    g.soft(0.19, 0.2, 0.23, bone, 0, 1.54, -0.3, 0.12, 0, 0, 0.45); g.box(0.15, 0.07, 0.1, bone, 0, 1.45, -0.38);
    for (const s of [-1, 1]) g.box(0.06, 0.055, 0.02, dark, s * 0.045, 1.53, -0.416);
    g.box(0.03, 0.04, 0.02, dark, 0, 1.485, -0.43); g.box(0.12, 0.05, 0.02, dark, 0, 1.415, -0.415); g.box(0.13, 0.035, 0.12, old, 0, 1.365, -0.36, 0.3);
    for (let i = 0; i < 5; i++) { g.box(0.015, 0.03, 0.012, TOOTH, -0.048 + i * 0.024, 1.425, -0.428); g.box(0.015, 0.024, 0.012, TOOTH, -0.048 + i * 0.024, 1.392, -0.418); }
    for (let i = 0; i < 5; i++) g.box(0.018, 0.2 + (i % 2) * 0.08, 0.012, "#0d0c09", -0.085 + i * 0.043, 1.5, -0.19, 0.12);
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

/** A climber: skinned to the muscle, on all fours, with a ridge of spines and claws as long as a hand. */
function crawler() {
  const g = new Geo(), part: number[] = [], { bone, old, flesh, rot, rag } = SKINS[ZK.CLIMBER], { hip, knee, shoulder, elbow } = CRAWL;
  const as = (p: number, f: () => void) => { const from = part.length; f(); for (let i = from; i < g.pos.n / 3; i++) part.push(p); };
  /** a strand of muscle between two points in the plane of the body, at `x` */
  const strand = (w: number, d: number, c: string, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => { const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0; g.soft(w, Math.hypot(dx, dy, dz) + w * 0.5, d, c, (x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2, Math.atan2(dz, dy), 0, -Math.atan2(dx, Math.hypot(dy, dz))); };
  /** muscle over a joint, wide enough to stay closed however far the limb bends */
  const joint = (d: number, c: string, x: number, y: number, z: number) => g.soft(d, d, d, c, x, y, z, 0, 0, 0, 0.45);
  as(P.TORSO, () => {
    g.soft(0.25, 0.2, 0.26, flesh, 0, 0.62, 0.3); g.soft(0.2, 0.17, 0.42, rot, 0, 0.66, 0.06); g.soft(0.38, 0.27, 0.36, flesh, 0, 0.72, -0.24);
    for (let i = 0; i < 9; i++) { const k = i / 8, z = 0.36 - k * 0.76, y = 0.73 + Math.sin(k * 2.6) * 0.1; g.box(0.05, 0.05, 0.07, bone, 0, y, z); g.cyl(0.002, 0.018, 0.09 + (i % 2) * 0.05, old, 0, y + 0.06, z + 0.03, 0.7, 0, 0, 5); }
    for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box(0.022, 0.2, 0.024, i % 2 ? bone : old, s * (0.17 - Math.abs(i - 3) * 0.008), 0.68, -0.06 - i * 0.055, 0, 0, s * 0.32);
    for (const s of [-1, 1]) { strand(0.05, 0.05, rot, s * 0.06, 0.8, 0.2, s * 0.14, 0.82, -0.3); g.soft(0.16, 0.14, 0.2, rot, s * 0.17, 0.8, -0.32); }
  });
  as(P.HEAD, () => {
    g.box(0.1, 0.1, 0.24, flesh, 0, 0.81, -0.5, 0.15); g.soft(0.17, 0.16, 0.26, rot, 0, 0.87, -0.68, 0.1); g.soft(0.13, 0.1, 0.17, flesh, 0, 0.94, -0.65);
    for (let i = 0; i < 4; i++) g.box(0.1 - i * 0.012, 0.012, 0.02, rag, 0, 0.985 - i * 0.004, -0.59 - i * 0.035);
    g.box(0.12, 0.06, 0.1, DARK, 0, 0.8, -0.78); g.box(0.12, 0.025, 0.14, old, 0, 0.755, -0.74, 0.12);
    for (let i = 0; i < 6; i++) { g.cyl(0.001, 0.008, 0.045, TOOTH, -0.05 + i * 0.02, 0.815, -0.825, Math.PI, 0, 0, 4); g.cyl(0.001, 0.008, 0.04, TOOTH, -0.05 + i * 0.02, 0.785, -0.805, 0, 0, 0, 4); }
  });
  for (const s of [-1, 1]) {
    const L = s < 0;
    as(L ? P.ARM_L : P.ARM_R, () => { joint(0.17, flesh, s * (shoulder[0] - 0.02), shoulder[1], shoulder[2]); joint(0.1, rot, s * elbow[0], elbow[1], elbow[2]); strand(0.1, 0.1, flesh, s * shoulder[0], shoulder[1], shoulder[2], s * elbow[0], elbow[1], elbow[2]); strand(0.035, 0.035, bone, s * (shoulder[0] + 0.05), shoulder[1], shoulder[2] - 0.03, s * (elbow[0] + 0.03), elbow[1], elbow[2] - 0.03); });
    as(L ? P.FORE_L : P.FORE_R, () => { strand(0.075, 0.075, rot, s * elbow[0], elbow[1], elbow[2], s * 0.38, 0.07, -0.42); strand(0.026, 0.026, bone, s * (elbow[0] + 0.03), elbow[1], elbow[2], s * 0.4, 0.08, -0.43); joint(0.085, rot, s * 0.38, 0.07, -0.42); g.box(0.1, 0.05, 0.12, flesh, s * 0.38, 0.05, -0.46); for (let i = 0; i < 4; i++) g.cyl(0.002, 0.012, 0.19, i % 2 ? TOOTH : bone, s * 0.38 - 0.042 + i * 0.028, 0.03, -0.59, -Math.PI / 2 - 0.14, 0, 0, 5); });
    as(L ? P.THIGH_L : P.THIGH_R, () => { joint(0.18, flesh, s * 0.12, hip[1], hip[2]); joint(0.115, rot, s * 0.24, knee[1], knee[2]); strand(0.12, 0.13, flesh, s * 0.13, hip[1], hip[2], s * 0.24, knee[1], knee[2]); strand(0.03, 0.03, old, s * 0.19, hip[1] + 0.03, hip[2], s * 0.28, knee[1] + 0.03, knee[2]); });
    as(L ? P.SHIN_L : P.SHIN_R, () => { strand(0.07, 0.075, rot, s * 0.24, knee[1], knee[2], s * 0.22, 0.09, 0.38); joint(0.08, rot, s * 0.22, 0.08, 0.37); g.box(0.08, 0.05, 0.2, old, s * 0.22, 0.04, 0.3); for (let i = 0; i < 3; i++) g.cyl(0.002, 0.011, 0.09, bone, s * 0.22 - 0.025 + i * 0.025, 0.025, 0.17, -Math.PI / 2, 0, 0, 4); });
  }
  return built(g, part);
}

/** The same figure from far away: one box or two for every part. */
function plain() {
  const g = new Geo(), part: number[] = [], bone = "#302f27", dark = "#151815";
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
/** `aAnim`: step, length of the stride (below 0: how far its limbs have fallen apart in death), arms stretched out (or thrown back, below 0), blow. */
const poseOf = (R: Rig) => `attribute float aPart; attribute vec4 aAnim;
  vec3 bend(vec3 p, vec3 c, float a){ float s = sin(a), k = cos(a); p -= c; return vec3(p.x, p.y*k - p.z*s, p.y*s + p.z*k) + c; }
  vec3 splay(vec3 p, vec3 c, float a){ float s = sin(a), k = cos(a); p -= c; return vec3(p.x*k - p.y*s, p.x*s + p.y*k, p.z) + c; }
  vec3 pose(vec3 p, float solid){
    int part = int(aPart + 0.5); float limp = max(0.0, -aAnim.y), ph = aAnim.x*(1.0 - limp), st = max(0.0, aAnim.y), side = (part == 3 || part == 5 || part == 7 || part == 9) ? 1.0 : -1.0, sw = sin(ph)*side;
    if (part >= 6) {
      if (part >= 8) p = bend(p, ${f3(R.knee)}*solid, -0.12 - max(0.0, sin(ph + 1.1*side + (side > 0.0 ? 0.0 : 3.1416)))*(0.3 + st*0.8));
      p = bend(p, ${f3(R.hip)}*solid, 0.08 + sw*(0.12 + st*0.55));
      if (limp > 0.0) { vec3 hp = vec3(0.12*side, ${R.hip[1].toFixed(3)}, ${R.hip[2].toFixed(3)}); p = splay(p, hp*solid, side*limp*(side > 0.0 ? 1.65 : 1.2)); }
    } else {
      if (part >= 2) {
        vec3 sh = ${f3(R.shoulder)}, el = ${f3(R.elbow)}; sh.x *= side; el.x *= side;
        float lag = side > 0.0 ? 0.0 : 0.22, up = limp*(side > 0.0 ? 0.9 : 0.1) + aAnim.z*(1.15 + lag) - sw*(0.1 + st*${R.swing.toFixed(2)})*(1.0 - aAnim.z*0.6) + 0.12;
        if (part >= 4) p = bend(p, el*solid, 0.3 + aAnim.z*0.25 + aAnim.w*0.5 + 0.1*sin(ph*0.7 + side));
        p = bend(p, sh*solid, up + aAnim.w*1.5);
        if (limp > 0.0) p = splay(p, sh*solid, side*limp*1.4);
      }
      if (part == 1) { p = bend(p, ${f3(R.neck)}*solid, 0.13*sin(ph*0.5) + aAnim.w*0.3 + max(0.0, -aAnim.z)*0.75); float a = 0.16*sin(ph*0.37) + limp*0.6, s = sin(a), k = cos(a); p.xz = vec2(p.x*k + (p.z+${(-R.neck[2]).toFixed(2)}*solid)*s, (p.z+${(-R.neck[2]).toFixed(2)}*solid)*k - p.x*s - ${(-R.neck[2]).toFixed(2)}*solid); }
      // The trunk sways over the hips.
      p = bend(p, ${f3(R.hip)}*solid, -0.1*st - 0.06*sin(ph*2.0)*st);
      float r = 0.09*sin(ph), s = sin(r), k = cos(r); p.y -= ${R.hip[1].toFixed(2)}*solid; p.xy = vec2(p.x*k - p.y*s, p.x*s + p.y*k); p.y += ${R.hip[1].toFixed(2)}*solid;
    }
    p.y -= 0.03*abs(sin(ph))*st*solid;
    return p;
  }`;

/** What this browser makes of one of them. */
interface Body { phase: number; stride: number; reach: number; blow: number; blowAt: number; up: number; fall: number; deadAt: number; x: number; z: number; speed: number; s: number; knock: number; seen: number; dug: number; lean: number; /** how far a climber is up against the wall, and whether one still lies asleep */ rear: number; nap: number; /** height it is seen at, and how fast it falls from a wall */ y: number; drop: number }

const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, "YXZ"), v = new THREE.Vector3(), one = new THREE.Vector3();
/** Angle at which one that fell lies on the ground there, on its back or its face. */
const lying = (x: number, y: number, z: number, yaw: number, back: number) => {
  const { map } = session.world, dx = Math.sin(yaw) * back * 1.3, dz = Math.cos(yaw) * back * 1.3, h = map.height(x, z);
  return back * (1.5 - (Math.abs(h - y) < 0.25 ? clamp(Math.atan2(map.height(x + dx, z + dz) - h, 1.3), -0.7, 0.7) : 0));
};
/** A sleeper lies on its face, awake or dead. The others fall either way. */
const backOf = (id: number, k: number) => (k === ZK.SLEEPER || k === ZK.CLIMBER ? -1 : id & 1 ? 1 : -1);
/** A climber that dies: its legs give way, it rolls over onto its back and all limbs drop to the sides, `k` from 0 to 1. Turn, roll and lift, along the ground it lies on. */
const FLIP_MS = 850;
const flipped = (x: number, y: number, z: number, yaw: number, id: number, k: number): [number, number, number] => {
  const { map } = session.world, s = Math.sin(yaw) * 0.6, c = Math.cos(yaw) * 0.6, on = Math.abs(map.height(x, z) - y) < 0.25, slope = (dx: number, dz: number) => (on ? clamp(Math.atan2(map.height(x + dx, z + dz) - map.height(x - dx, z - dz), 1.2), -0.7, 0.7) : 0);
  const u = clamp((k - 0.15) / 0.85, 0, 1), roll = u * u * (3 - 2 * u) * Math.PI;
  return [slope(-s, -c) * k, (id & 1 ? 1 : -1) * roll + slope(c, -s) * k, 0.46 * (1 - Math.cos(roll)) - 0.22 * Math.sin(Math.min(1, k * 1.6) * Math.PI)];
};
/** Kinds standing about in the lobby. */
const CAST = [0, 3, 1, 4, 0, 2, 0, 1, 3, 0, 4, 2];
const GLOBS = 10, PUDDLE_MS = 5000;
const scaleOf = (id: number, k = 0) => (0.96 + ((id * 13) % 9) / 90) * sizeOfKind(k);

export class ZombieView {
  readonly group = new THREE.Group();
  /** one for every kind, and how many of each are drawn */
  private crowd: { mesh: THREE.InstancedMesh; anim: THREE.InstancedBufferAttribute; n: number; most: number }[];
  private globs: THREE.InstancedMesh; private pools: THREE.InstancedMesh;
  private laid: { mesh: THREE.InstancedMesh; anim: THREE.InstancedBufferAttribute; n: number; most: number }[];
  /** limbs as they were when it hit the ground, so nothing moves when its body takes over */
  private limbs = new Map<number, [number, number, number]>(); private laidAt = new THREE.Vector3(0, -1e4, 0); private laidN = -1; private laidIn = 0;
  private bodies = new Map<number, Body>(); private frame = 0;
  private screamAt = 0; private groanAt = 0; private knockAt = 0;

  constructor() {
    const mats = [UPRIGHT, CRAWL].map((rig, i) => {
      const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: i ? 0.55 : 0.92, metalness: 0 });
      mat.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>\n${poseOf(rig)}`)
          .replace("#include <beginnormal_vertex>", "#include <beginnormal_vertex>\nobjectNormal = pose(objectNormal, 0.0);").replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed = pose(transformed, 1.0);");
      };
      mat.customProgramCacheKey = () => `zombie${i}`;
      return mat;
    });
    const many = (shape: THREE.BufferGeometry, kind: number, most: number) => {
      const own = new THREE.BufferGeometry(), anim = new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4); anim.setUsage(THREE.DynamicDrawUsage);
      for (const k of ["position", "normal", "color", "aPart"]) own.setAttribute(k, shape.getAttribute(k));
      own.setAttribute("aAnim", anim);
      const mesh = new THREE.InstancedMesh(own, mats[kind === ZK.CLIMBER ? 1 : 0], most); mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false; mesh.receiveShadow = true;
      this.group.add(mesh);
      return { mesh, anim, n: 0, most };
    };
    const shapes = [0, 1, 2, 3, 4, 5].map((k) => (k === ZK.CLIMBER ? crawler() : figure(k)));
    this.crowd = shapes.map((g, k) => many(g, k, k === ZK.WARDEN ? 4 : MOST));
    // The fallen never move, so they are only sorted anew now and then. Far away all kinds share one shape.
    this.laid = [...shapes.map((g, k) => many(g, k, k === ZK.WARDEN ? 4 : FULL)), many(plain(), 0, PLAIN)];
    const wet = new THREE.MeshStandardMaterial({ color: "#5c6320", emissive: "#2c3208", roughness: 0.25 });
    this.globs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 1), wet, GLOBS * 3); this.pools = new THREE.InstancedMesh(new THREE.CircleGeometry(SPIT_R * 0.8, 14).rotateX(-Math.PI / 2), wet, GLOBS);
    for (const m of [this.globs, this.pools]) { m.count = 0; m.visible = false; m.frustumCulled = false; this.group.add(m); }
    this.group.visible = false;
  }
  private show(l: { mesh: THREE.InstancedMesh; anim: THREE.InstancedBufferAttribute; n: number }) {
    const { mesh, anim, n } = l; mesh.count = n; mesh.visible = n > 0; if (!n) return;
    for (const [a, k] of [[mesh.instanceMatrix, 16], [anim, 4]] as const) { a.clearUpdateRanges(); a.addUpdateRange(0, n * k); a.needsUpdate = true; }
  }
  dispose() { for (const { mesh } of [...this.crowd, ...this.laid]) { mesh.geometry.dispose(); (mesh.material as THREE.Material).dispose(); mesh.dispose(); } for (const m of [this.globs, this.pools]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); m.dispose(); } }

  clear() { if (this.group.visible) { this.group.visible = false; this.bodies.clear(); this.limbs.clear(); this.laidN = -1; for (const l of [...this.crowd, ...this.laid]) { l.n = 0; this.show(l); } } session.dead.length = 0; session.spits.length = 0; }

  /** What spitters spit, in a high curve, and the puddles it leaves for a moment. */
  private wet(cam: THREE.Vector3, fx: Effects) {
    const now = performance.now(); let n = 0, k = 0;
    session.spits = session.spits.filter((s) => now - s.at < s.m[6] + PUDDLE_MS).slice(-GLOBS);
    for (const s of session.spits) {
      const [x0, y0, z0, x1, y1, z1, ms] = s.m, t = (now - s.at) / ms, far = Math.hypot(x1 - x0, z1 - z0);
      if (t < 1) for (let i = 0; i < 3; i++) { const u = Math.max(0, t - i * 0.05); this.globs.setMatrixAt(n++, m.compose(v.set(lerp(x0, x1, u), lerp(y0, y1, u) + Math.sin(u * Math.PI) * far * 0.16, lerp(z0, z1, u)), q.identity(), one.setScalar(1 - i * 0.28))); }
      else {
        if (!s.hit) { s.hit = true; if (Math.hypot(x1 - cam.x, z1 - cam.z) < 60) { sfx.splat([x1, y1, z1]); fx.dust(x1, y1, z1, 5); } }
        const age = (now - s.at - ms) / PUDDLE_MS, size = Math.min(1, age * 14) * (1 - Math.max(0, age - 0.7) / 0.3);
        this.pools.setMatrixAt(k++, m.compose(v.set(x1, y1 + 0.03, z1), q.setFromEuler(e.set(0, x1, 0)), one.set(size, 1, size)));
      }
    }
    for (const [mesh, c] of [[this.globs, n], [this.pools, k]] as const) { mesh.count = c; mesh.visible = c > 0; if (c) mesh.instanceMatrix.needsUpdate = true; }
  }

  private lay(fallen: ReadonlyMap<string, string>, cam: THREE.Vector3, dt: number) {
    this.laidIn -= dt;
    if (this.laidIn > 0 && this.laidN === fallen.size && this.laidAt.distanceToSquared(cam) < 36) return;
    this.laidIn = 1; this.laidN = fallen.size; this.laidAt.copy(cam);
    const near: { id: number; p: ZombiePose; d: number }[] = [];
    fallen.forEach((s, k) => { const id = Number(k); if (session.horde.has(id)) return; const p = unpackBody(s), d = Math.hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z); if (d < PLAIN_FAR) near.push({ id, p, d }); });
    near.sort((a, b) => a.d - b.d);
    for (const l of this.laid) l.n = 0;
    for (const { id, p, d } of near) {
      const kind = p.k ?? 0, own = this.laid[kind], l = d < FULL_FAR && own.n < own.most ? own : this.laid[this.laid.length - 1]; if (l.n >= l.most) break;
      // Far away a climber is the same plain shape as the others, so it lies as they do.
      const flip = l === own && kind === ZK.CLIMBER, [ph, st, re] = flip ? [0, -1, 0] : this.limbs.get(id) ?? [(id * 1.7) % 6.28, 0, 0.2], [turn, roll, up] = flip ? flipped(p.x, p.y, p.z, p.yaw, id, 1) : (([a, b]) => [a, 0, b])(this.grave(p, id, kind));
      q.setFromEuler(e.set(turn, p.yaw, roll)); l.mesh.setMatrixAt(l.n, m.compose(v.set(p.x, p.y + up, p.z), q, one.setScalar(scaleOf(id, kind)))); l.anim.setXYZW(l.n, ph, st, re, 0); l.n++;
    }
    for (const l of this.laid) this.show(l);
  }
  /** How a dead one is turned, and how far it is lifted so that it does not sink in. */
  private grave(p: ZombiePose, id: number, kind: number): [number, number] { return [lying(p.x, p.y, p.z, p.yaw, backOf(id, kind)), kind === ZK.SPITTER || kind === ZK.SLEEPER ? 0.24 : 0.13]; }

  /** The lobby with zombies switched on: they stand about behind the players, sway, and reach out now and then. */
  haunt(dt: number, spots: readonly { x: number; y: number; z: number; yaw: number }[]) {
    this.group.visible = true; session.dead.length = 0; for (const l of [...this.crowd, ...this.laid]) l.n = 0; this.laidN = -1;
    const n = Math.min(MOST, spots.length), t = (this.sway += dt);
    for (let i = 0; i < n; i++) {
      const s = spots[i], l = this.crowd[CAST[i % CAST.length]], w = t * (0.55 + (i % 4) * 0.09) + i * 2.1, reach = Math.max(0, Math.sin(w * 0.7));
      m.compose(v.set(s.x + Math.sin(w) * 0.07, s.y, s.z + Math.cos(w * 0.8) * 0.07), q.setFromEuler(e.set(0, s.yaw + Math.sin(w * 0.6) * 0.16, 0)), one.setScalar(scaleOf(i * 5 + 1)));
      l.mesh.setMatrixAt(l.n, m); l.anim.setXYZW(l.n++, w * 2.2, 0.1, l === this.crowd[ZK.CLIMBER] ? 0 : 0.12 + reach * 0.85, 0);
    }
    for (const l of [...this.crowd, ...this.laid]) this.show(l);
  }
  private sway = 0;

  /** Places everyone where the server had them a moment ago, and lists them in `session.dead` for aiming. */
  update(dt: number, cam: THREE.Vector3, fx: Effects, fallen: ReadonlyMap<string, string>) {
    const list = session.dead, now = performance.now(), t = session.renderTime() - Z_LAG_MS, tick = ++this.frame; list.length = 0;
    if (!session.horde.size && !fallen.size) { this.clear(); return; }
    this.group.visible = true;
    for (const l of this.crowd) l.n = 0;
    this.wet(cam, fx);
    let n = 0, near: [number, number, number] | null = null, nearD = 1e9, any: [number, number, number] | null = null, count = 0, runs = false;
    for (const [id, h] of session.horde) {
      if (n >= MOST) break;
      const b = h.length, last = h[b - 1], kind = Math.min(5, last.k ?? 0), crawls = kind === ZK.CLIMBER; let x = last.x, y = last.y, z = last.z, yaw = last.yaw, s = last.s;
      for (let i = b - 1; i > 0; i--) { const a = h[i - 1], c = h[i]; if (a.t > t) continue; const k = clamp((t - a.t) / (c.t - a.t), 0, 1); x = lerp(a.x, c.x, k); y = lerp(a.y, c.y, k); z = lerp(a.z, c.z, k); yaw = a.yaw + wrapAngle(c.yaw - a.yaw) * k; s = k < 0.5 ? a.s : c.s; break; }
      let o = this.bodies.get(id);
      if (!o) this.bodies.set(id, (o = { phase: (id * 1.7) % 6.28, stride: 0, reach: 0, blow: 0, blowAt: 0, up: s === Z.RISE ? 0 : 1, fall: s === Z.DEAD ? 1 : 0, deadAt: s === Z.DEAD ? now - 2000 : 0, x, z, speed: 0, s, knock: now + Math.random() * 700, seen: 0, dug: 0, lean: 0, rear: 0, nap: s === Z.SLEEP ? 1 : 0, y, drop: 0 }));
      o.seen = tick;
      // Shot off a wall it drops, faster and faster.
      if (s === Z.DEAD) { o.drop += 18 * dt; y = o.y = Math.max(y, o.y - o.drop * dt); } else { o.y = y; o.drop = 0; }
      const d = Math.hypot(x - cam.x, y - cam.y, z - cam.z), at: [number, number, number] = [x, y + 1.4, z];
      // Hands and skull come first, the rest once it is free.
      if (s === Z.RISE) { o.up = Math.min(0.62, o.up + (dt * 1000 / Z_RISE_MS) * 0.62); if (d < 60 && (o.dug -= dt) <= 0) { o.dug = 0.22; fx.dust(x, y, z, 3); } } else if (o.up < 1) o.up = Math.min(1, o.up + dt * 1.6);
      if (s !== o.s) {
        if (s === Z.DEAD) { o.deadAt = now; if (d < 70) sfx.groan(at, true); if (d < 45) fx.dust(x, y, z, 5); }
        else if (s === Z.SCREAM) { this.screamAt = now + 6000; sfx.scream(at, d, 1.25); }
        else if (s === Z.SPIT) { if (d < 60) sfx.snarl(at); }
        else if (s === Z.RUN && o.s === Z.WALK && d < 70 && now > this.screamAt - 5000) { this.screamAt = now + 5200 + Math.random() * 4000; sfx.scream(at, d, 0.85 + ((id * 7) % 10) / 28); }
        if (s === Z.BITE || s === Z.SPIT) { o.blowAt = now; if (d < 30) sfx.snarl(at); }
        o.s = s;
      }
      const v2 = dt > 0 ? Math.min(8, Math.hypot(x - o.x, z - o.z) / dt) : 0; o.speed += (v2 - o.speed) * Math.min(1, dt * 8); o.x = x; o.z = z;
      const run = s === Z.RUN || s === Z.BITE || s === Z.POUND || s === Z.CLIMB, ease = 1 - Math.exp(-6 * dt);
      if (s !== Z.DEAD) o.phase += dt * (s === Z.CLIMB ? 5 : 1.1 + o.speed * 1.75); o.stride += ((s === Z.CLIMB ? 0.7 : clamp(o.speed / 3.6, 0, 1)) - o.stride) * ease; o.reach += ((s === Z.POUND ? 0.35 : s === Z.SCREAM ? -1 : s === Z.SPIT ? 0.1 : crawls ? 0 : s === Z.CLIMB ? 1.9 : run ? 1 : s === Z.RISE ? 1.3 : (id % 3) * 0.16) - o.reach) * ease;
      if (s === Z.POUND) { o.blow = Math.max(0, Math.sin(now * 0.0085 + id)); if (now > o.knock) { o.knock = now + 650 + Math.random() * 350; if (d < 60 && now > this.knockAt) { this.knockAt = now + 110; sfx.knock(at); } } }
      else { const k = (now - o.blowAt) / 700; o.blow = k < 1 ? Math.sin(Math.min(1, k * 1.15) * Math.PI) : 0; }
      if (s === Z.DEAD) o.fall = Math.min(1, o.fall + dt * (1.1 + o.fall * 3));
      o.lean += ((s === Z.POUND ? 0.3 : 0) - o.lean) * ease;
      // Asleep it lies on its face. It pushes itself up when something wakes it.
      if (s !== Z.DEAD) o.nap = s === Z.SLEEP ? 1 : Math.max(0, o.nap - dt * 1.25);
      o.rear += ((crawls && s === Z.CLIMB ? 1 : 0) - o.rear) * ease;
      const down = Math.max(o.fall, o.nap * o.nap * (3 - 2 * o.nap)), dying = crawls && s === Z.DEAD ? clamp((now - o.deadAt) / FLIP_MS, 0, 1) : 0;
      const [turn, roll, lift] = dying ? flipped(x, y, z, yaw, id, dying) : down && !crawls ? (([a, b]) => [a * down, 0, b * down])(this.grave({ x, y, z, yaw }, id, kind)) : [0, 0, 0];
      q.setFromEuler(e.set(turn + o.rear * 1.35, yaw, roll));
      const l = this.crowd[kind], out = o.lean - o.rear * 0.2;
      m.compose(v.set(x + Math.sin(yaw) * out, y - (1 - o.up) * 1.95 + lift, z + Math.cos(yaw) * out), q, one.setScalar(scaleOf(id, kind))); if (l.n >= l.most) continue; l.mesh.setMatrixAt(l.n, m);
      l.anim.setXYZW(l.n++, o.nap >= 1 ? id : o.phase, dying ? lerp(o.stride, -1, Math.min(1, dying * 1.25)) : o.stride, o.reach * (1 - down * 0.8), o.blow);
      n++;
      if (s === Z.DEAD) continue;
      list.push({ id, x, y, z, yaw, s, k: kind });
      if (s === Z.SLEEP) continue;
      if (d < 120 && Math.random() < 1 / ++count) any = at;
      if (d < nearD) { nearD = d; near = at; }
      runs ||= run && d < 50;
    }
    for (const [id, o] of this.bodies) if (o.seen !== tick) {
      this.bodies.delete(id);
      if (o.s === Z.DEAD) { this.limbs.set(id, [o.phase, o.stride, o.reach * 0.2]); this.laidIn = 0; }
    }
    this.lay(fallen, cam, dt);
    for (const l of this.crowd) this.show(l);
    // Now and then one of them screams, wherever it is. Those close by are heard breathing.
    if (any && now > this.screamAt) { this.screamAt = now + (runs ? 3500 : 6000) + Math.random() * 9000; sfx.scream(any, Math.hypot(any[0] - cam.x, any[2] - cam.z), 0.8 + Math.random() * 0.45); }
    if (near && nearD < 32 && now > this.groanAt) { this.groanAt = now + 1400 + Math.random() * 2600; sfx.groan(near, false); }
  }
}
