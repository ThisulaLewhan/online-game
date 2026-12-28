import * as THREE from "three";
import { isTouch } from "@/lib/device";
import { beard, face, hair, tied, type Hairdo, type Person } from "./head";
import { B, Skin, along, shade, type Ring } from "./skin";

type Pattern = "blotch" | "pixel" | "plain";
type Head = "highcut" | "covered" | "boonie" | "breacher" | "hood" | "cap";
type Pack = "assault" | "radio" | "ruck" | "tools" | "mat" | "slim";
interface Outfit { cloth: string; legs?: string; vest: string; strap: string; glove: string; boot: string; skin: string; hair: string; beard: number; eye: string; hairdo: Hairdo; pattern: Pattern; head: Head; pack: Pack; sleeves?: boolean }

/** One complete look per seat in the room, so nobody shares a silhouette with anyone else. */
export const OUTFITS: Outfit[] = [
  { cloth: "#827d58", vest: "#8a7650", strap: "#4a4231", glove: "#5a4d37", boot: "#6d5638", skin: "#c99673", hair: "#3d2a1c", beard: 0.55, pattern: "blotch", eye: "#5b6b3f", hairdo: "part", head: "highcut", pack: "assault" },
  { cloth: "#6b7c8c", vest: "#3c434b", strap: "#25292e", glove: "#24272b", boot: "#25262a", skin: "#d8aa88", hair: "#22252a", beard: 0, pattern: "pixel", eye: "#5f86a3", hairdo: "crop", head: "covered", pack: "radio" },
  { cloth: "#b19a6b", vest: "#6d7350", strap: "#454a33", glove: "#8b7146", boot: "#8a6a42", skin: "#8d5b3d", hair: "#17110d", beard: 1, pattern: "blotch", eye: "#3d2414", hairdo: "fade", head: "boonie", pack: "ruck", sleeves: true },
  { cloth: "#5c4a3d", legs: "#484239", vest: "#2f2c29", strap: "#8b7a58", glove: "#1f1e1d", boot: "#2b2622", skin: "#c08a66", hair: "#1c1613", beard: 0, pattern: "plain", eye: "#4a3220", hairdo: "knot", head: "breacher", pack: "tools" },
  { cloth: "#a3a79d", vest: "#767c74", strap: "#4d524d", glove: "#3a3e3c", boot: "#4b4a45", skin: "#e0b899", hair: "#8a6a45", beard: 0, pattern: "blotch", eye: "#6d8fa0", hairdo: "swept", head: "hood", pack: "mat" },
  { cloth: "#4f6340", legs: "#7c7256", vest: "#4a4b3a", strap: "#2f3026", glove: "#3a3227", boot: "#5b4a34", skin: "#6f452e", hair: "#120d0a", beard: 0.8, pattern: "pixel", eye: "#2f1c10", hairdo: "curls", head: "cap", pack: "slim", sleeves: true },
  { cloth: "#5a6e6a", legs: "#3f4a4b", vest: "#a08a5e", strap: "#54472f", glove: "#2d302f", boot: "#3a3a38", skin: "#d2a27d", hair: "#6b3c20", beard: 0.7, pattern: "plain", eye: "#4f7a6b", hairdo: "swept", head: "breacher", pack: "ruck", sleeves: true },
  { cloth: "#8f6a4b", legs: "#6a6350", vest: "#4d5a48", strap: "#2f372c", glove: "#6f5636", boot: "#50402c", skin: "#a06a48", hair: "#1a1310", beard: 0.4, pattern: "pixel", eye: "#3f2917", hairdo: "crop", head: "boonie", pack: "radio" },
  { cloth: "#cdc4a8", legs: "#a2977a", vest: "#7f6a49", strap: "#43392a", glove: "#54503f", boot: "#77613f", skin: "#e2bd9f", hair: "#b08a55", beard: 0, pattern: "pixel", eye: "#6f93a8", hairdo: "part", head: "cap", pack: "assault" },
  { cloth: "#474c55", legs: "#6d6a5c", vest: "#5b4a3a", strap: "#2a231c", glove: "#38322c", boot: "#2f2a25", skin: "#5d3a27", hair: "#0f0b09", beard: 0.9, pattern: "blotch", eye: "#26170d", hairdo: "fade", head: "highcut", pack: "mat" },
];
/** The woman who can take each seat, in the same clothes. */
const WOMEN: Pick<Outfit, "skin" | "hair" | "eye" | "hairdo">[] = [
  { skin: "#d3a07e", hair: "#5a3520", eye: "#6b5a34", hairdo: "tail" }, { skin: "#e3b797", hair: "#1f1a1a", eye: "#4d6a80", hairdo: "bob" }, { skin: "#7b4c33", hair: "#150f0c", eye: "#3a2215", hairdo: "bun" },
  { skin: "#c78f6b", hair: "#4a2317", eye: "#54703f", hairdo: "pixie" }, { skin: "#ecc5a8", hair: "#a57c48", eye: "#5f89a6", hairdo: "braid" }, { skin: "#8f5b3e", hair: "#1a120e", eye: "#2f1c10", hairdo: "puff" },
  { skin: "#dbab88", hair: "#8a4524", eye: "#567f70", hairdo: "braid" }, { skin: "#ac7551", hair: "#1c1411", eye: "#432c19", hairdo: "tail" }, { skin: "#e8c4a8", hair: "#c09a5f", eye: "#7098ad", hairdo: "bob" }, { skin: "#65402b", hair: "#110c0a", eye: "#28180e", hairdo: "bun" },
];
export const BANDS = ["#e07f2e", "#5d9fd0", "#a9c850", "#d2493a", "#e0c04c", "#a585d0", "#4fb8aa", "#dd84ac", "#ece6d2", "#b0764a"];
/** The armband of each team. */
export const TEAM_BANDS = [0, 1, 2, 3, 5];


function goggles(s: Skin, y: number, z: number, tilt: number, lens: string, strap: string) {
  s.soft(0.148, 0.062, 0.042, "#1d1e1d", B.head, 0, y, z, tilt, 0, 0, 0.45); s.soft(0.132, 0.045, 0.03, lens, B.head, 0, y + 0.001, z - 0.012, tilt, 0, 0, 0.5, 0, 1);
  if (tilt > -0.2) s.loft([{ y: y - 0.012, rx: 0.09, rz: 0.108, z: 0, b: B.head }, { y: y + 0.014, rx: 0.09, rz: 0.108, z: 0, b: B.head }], 18, strap, 0);
}
/** Ear cups, headband and a boom microphone. */
function headset(s: Skin, r: number) {
  for (const x of [-1, 1]) { s.soft(0.03, 0.07, 0.058, "#2a2c29", B.head, x * r, 1.652, 0.008, 0, 0, 0, 0.5, 0, 0.3); s.soft(0.012, 0.05, 0.04, "#4b4e44", B.head, x * (r + 0.014), 1.652, 0.008, 0, 0, 0, 0.5, 0, 0.2); }
  s.rod([-r - 0.004, 1.632, -0.015], [-0.062, 1.606, -0.088], 0.0028, "#1b1c1a", B.head); s.rod([-0.062, 1.606, -0.088], [-0.034, 1.605, -0.108], 0.0055, "#1b1c1a", B.head);
}
function shell(s: Skin, color: string, drop: number, camo: number) {
  // a dome with a rolled rim; `drop` is how far the sides reach down
  const lite = isTouch(), g = new THREE.SphereGeometry(1, lite ? 18 : 28, lite ? 9 : 14, 0, Math.PI * 2, 0, Math.PI * 0.62), p = g.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const side = Math.abs(v.x), low = Math.max(0, 0.25 - v.y), back = Math.max(0, v.z);
    const cut = v.y < 0.12 ? (v.z < -0.35 ? 0.13 : side > 0.5 && v.z < 0.55 ? 0.18 - drop : 0.0) : 0;
    p.setXYZ(i, v.x * (0.108 + low * 0.01), Math.max(v.y, -0.36) * 0.117 + cut * 0.3 * Math.min(1, (0.12 - v.y) * 4), v.z * (0.128 + back * low * 0.03));
  }
  g.computeVertexNormals();
  s.part(g, color, B.head, 0, 1.692, 0.006, 0.05, 0, 0, camo, 0.25);
  s.soft(0.05, 0.05, 0.02, "#23241f", B.head, 0, 1.75, -0.117, -0.42, 0, 0, 0.25, 0, 0.3);
  for (const x of [-1, 1]) { s.soft(0.012, 0.022, 0.1, "#2a2b26", B.head, x * 0.109, 1.708, 0.012, 0, 0, 0, 0.3, 0, 0.2); s.rod([x * 0.098, 1.67, -0.02], [x * 0.05, 1.555, -0.062], 0.0045, "#2b2c26", B.head); s.rod([x * 0.098, 1.67, 0.04], [x * 0.062, 1.575, -0.03], 0.0045, "#2b2c26", B.head); }
  s.rod([-0.05, 1.555, -0.062], [0.05, 1.555, -0.062], 0.0065, "#2b2c26", B.head);
}

/** Worn helmets look the same on everybody, so what someone wears can be told at a glance: 1 open and tan, 2 dark, closed and with a visor. */
function helmet(s: Skin, lid: number) {
  if (lid === 1) { shell(s, "#857c55", 0, 0); for (const x of [-0.045, 0.045]) s.soft(0.014, 0.012, 0.15, "#5d573b", B.head, x, 1.802, 0.0, 0.05, 0, 0, 0.3); return; }
  const elite = lid === 4;
  shell(s, elite ? "#1f2427" : "#323a35", 0.16, 0);
  // the elite one closes over the face, with a slit to look through
  if (elite) { s.soft(0.168, 0.135, 0.05, "#2a3034", B.head, 0, 1.622, -0.112, 0.08, 0, 0, 0.45, 0, 0.35); s.soft(0.15, 0.04, 0.03, "#0c0f11", B.head, 0, 1.682, -0.131, 0, 0, 0, 0.35, 0, 0.6); s.soft(0.012, 0.012, 0.2, "#b98a3c", B.head, 0, 1.806, -0.02, 0.05, 0, 0, 0.3, 0, 0.4); }
  // brow plate, raised visor, side plates and a neck guard
  s.soft(0.15, 0.036, 0.03, "#262c28", B.head, 0, 1.735, -0.122, -0.25, 0, 0, 0.3, 0, 0.3);
  for (const [x, r] of [[-0.062, 0.42], [0, 0], [0.062, -0.42]] as const) s.soft(0.07, 0.062, 0.016, "#15191a", B.head, x, 1.792, -0.128 + Math.abs(x) * 0.42, -0.42, r, 0, 0.25);
  for (const x of [-1, 1]) { s.soft(0.022, 0.1, 0.105, "#2a312c", B.head, x * 0.108, 1.655, 0.02, 0, 0, x * 0.06, 0.35, 0, 0.2); s.soft(0.012, 0.05, 0.05, "#46504a", B.head, x * 0.12, 1.66, 0.02, 0, 0, 0, 0.4); }
  s.soft(0.17, 0.07, 0.03, "#2a312c", B.head, 0, 1.615, 0.118, -0.25, 0, 0, 0.35, 0, 0.2); s.soft(0.05, 0.03, 0.05, "#1b1e1c", B.head, 0, 1.79, 0.12, 0.5, 0, 0, 0.3);
}
/** `lid`: 0 none, 1, 2 and 4 the helmets found in a match, 3 the outfit as shown in the lobby. */
function headgear(s: Skin, o: Outfit, band: string, lid: number) {
  if (lid === 0) return;
  const full = lid === 3;
  if (!full) helmet(s, lid);
  const ribbon = (y: number, rx: number, rz: number, z = 0.004) => s.loft([{ y: y - 0.012, rx: rx * 1.015, rz: rz * 1.015, z, b: B.head }, { y: y + 0.012, rx: rx * 0.985, rz: rz * 0.985, z, b: B.head }], 24, band, 0, 0, 1);
  if (!full) ribbon(1.72, 0.1115, 0.1325, 0.006);
  if (!full && (o.head === "highcut" || o.head === "cap") && lid === 1) headset(s, 0.094);
  if (full && o.head === "highcut") { shell(s, o.vest, 0, 0.25); headset(s, 0.098); goggles(s, 1.752, -0.128, -0.55, "#c07a2c", o.strap); ribbon(1.718, 0.111, 0.132, 0.006); }
  if (full && o.head === "covered") { shell(s, o.cloth, 0.16, 1); goggles(s, 1.663, -0.088, 0.02, "#3d5566", "#25292e"); for (const x of [-0.05, 0.04]) s.soft(0.035, 0.012, 0.1, o.strap, B.head, x, 1.79, 0.03, 0.25, 0, x * -2.6, 0.4); ribbon(1.728, 0.1105, 0.131, 0.006); }
  if (full && o.head === "breacher") {
    shell(s, "#34322e", 0.12, 0);
    // lower face guard
    s.loft([{ y: 1.575, rx: 0.058, rz: 0.075, z: -0.02, b: B.head }, { y: 1.6, rx: 0.075, rz: 0.098, z: -0.014, b: B.head }, { y: 1.645, rx: 0.084, rz: 0.106, z: -0.01, b: B.head }, { y: 1.655, rx: 0.08, rz: 0.1, z: -0.01, b: B.head }], 20, "#3c3a35", 0, 0.35);
    for (const x of [-0.026, 0, 0.026]) s.soft(0.012, 0.026, 0.01, "#171614", B.head, x, 1.615, -0.114, 0.1, 0, 0, 0.4);
    // night vision, folded up
    s.soft(0.05, 0.03, 0.05, "#23221f", B.head, 0, 1.775, -0.13, 0.4, 0, 0, 0.3, 0, 0.3); for (const x of [-0.03, 0.03]) { s.part(new THREE.CylinderGeometry(0.02, 0.017, 0.075, 12), "#23221f", B.head, x, 1.8, -0.15, 0.5, 0, 0, 0, 0.4); s.part(new THREE.CylinderGeometry(0.0165, 0.0165, 0.004, 12), "#3f7a55", B.head, x, 1.833, -0.132, 0.5, 0, 0, 0, 1); }
    ribbon(1.722, 0.1105, 0.1315, 0.006);
  }
  if (o.head === "boonie") {
    if (full) { s.loft([{ y: 1.712, rx: 0.095, rz: 0.115, b: B.head, f: 0.02 }, { y: 1.75, rx: 0.095, rz: 0.114, b: B.head, f: 0.02 }, { y: 1.785, rx: 0.088, rz: 0.106, b: B.head, f: 0.02 }, { y: 1.803, rx: 0.06, rz: 0.075, b: B.head }, { y: 1.807, rx: 0.002, rz: 0.002, b: B.head }], 22, o.cloth, 1);
    const g = new THREE.RingGeometry(0.085, 0.176, isTouch() ? 18 : 30, 3).rotateX(-Math.PI / 2), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), t = (r - 0.085) / 0.09, a = Math.atan2(x, z); p.setXYZ(i, x, t * (Math.abs(Math.sin(a)) * 0.05 - 0.03) + Math.sin(a * 5) * 0.004 * t, z * 1.08); }
    g.computeVertexNormals(); const under = g.clone(); under.setIndex([...(g.index!.array as Uint16Array)].reverse()); under.computeVertexNormals();
    s.part(g, o.cloth, B.head, 0, 1.72, 0, 0.04, 0, 0, 1); s.part(under, shade(o.cloth, "#000", 0.25), B.head, 0, 1.717, 0, 0.04, 0, 0, 1);
    ribbon(1.732, 0.0965, 0.1165, 0); }
    // wrapped scarf
    s.loft([{ y: 1.475, rx: 0.1, rz: 0.1, b: B.chest, f: 0.05 }, { y: 1.51, rx: 0.108, rz: 0.108, z: -0.008, b: B.chest, f: 0.07 }, { y: 1.55, rx: 0.093, rz: 0.096, z: -0.01, b: B.chest, b2: B.head, w: 0.4, f: 0.07 }, { y: 1.565, rx: 0.075, rz: 0.08, z: -0.008, b: B.head, f: 0.04 }], 20, "#9a8a63", 0.5);
    // sunglasses
    for (const x of [-1, 1]) { s.soft(0.05, 0.03, 0.012, "#141414", B.head, x * 0.031, 1.657, -0.1, 0, x * -0.28, 0, 0.6, 0, 1); s.rod([x * 0.057, 1.661, -0.09], [x * 0.078, 1.658, 0.005], 0.0025, "#1b1b1a", B.head); } s.soft(0.02, 0.006, 0.008, "#141414", B.head, 0, 1.663, -0.107, 0, 0, 0, 0.5);
  }
  if (o.head === "hood") {
    const g = new THREE.SphereGeometry(1, isTouch() ? 18 : 28, isTouch() ? 12 : 18), p = g.attributes.position, v = new THREE.Vector3();
    // drawn in toward a face opening
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); const f = -v.z, open = f > 0.62 ? 0.42 : 1, fold = 1 + 0.02 * Math.sin(v.y * 14 + v.x * 6); p.setXYZ(i, v.x * 0.106 * fold, v.y * (v.y < 0 ? 0.16 : 0.13) * fold, (f > 0.62 ? v.z * open - 0.33 : v.z) * 0.128 * fold); }
    g.computeVertexNormals(); s.part(g, o.cloth, B.head, 0, 1.672, 0.014, 0.06, 0, 0, 1);
    s.loft([{ y: 1.45, rx: 0.13, rz: 0.115, z: 0.02, b: B.chest, f: 0.03 }, { y: 1.5, rx: 0.115, rz: 0.115, z: 0.012, b: B.chest, f: 0.05 }, { y: 1.55, rx: 0.095, rz: 0.105, z: 0.01, b: B.chest, b2: B.head, w: 0.5, f: 0.04 }, { y: 1.6, rx: 0.08, rz: 0.09, z: 0.01, b: B.head }], 20, o.cloth, 1);
    goggles(s, 1.663, -0.094, 0.02, "#a9792f", band); 
  }
  if (o.head === "cap") {
    if (full) { s.loft([{ y: 1.7, rx: 0.088, rz: 0.108, z: 0.004, b: B.head }, { y: 1.74, rx: 0.087, rz: 0.107, z: 0.004, b: B.head }, { y: 1.775, rx: 0.074, rz: 0.092, z: 0.004, b: B.head }, { y: 1.79, rx: 0.045, rz: 0.055, z: 0.004, b: B.head }, { y: 1.794, rx: 0.002, rz: 0.002, z: 0.004, b: B.head }], 22, "#6d6449", 0.4);
    const g = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false, Math.PI / 2, Math.PI), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setXYZ(i, x * 0.076, p.getY(i) * 0.006 - x * x * 0.018, z * 0.085); }
    g.computeVertexNormals(); s.part(g, "#5b533c", B.head, 0, 1.712, -0.088, 0.14, 0, 0, 0.4);
    s.soft(0.05, 0.028, 0.008, band, B.head, 0, 1.746, -0.1, 0.12, 0, 0, 0.3); headset(s, 0.09);
    s.loft([{ y: 1.735, rx: 0.016, rz: 0.016, b: B.head }, { y: 1.736, rx: 0.017, rz: 0.017, b: B.head }], 6, band, 0); ribbon(1.709, 0.093, 0.113, 0.004); }
    if (full) { s.rod([-0.088, 1.68, 0.008], [-0.06, 1.795, 0.008], 0.006, "#2a2c29", B.head); s.rod([0.088, 1.68, 0.008], [0.06, 1.795, 0.008], 0.006, "#2a2c29", B.head); s.rod([-0.06, 1.795, 0.008], [0.06, 1.795, 0.008], 0.006, "#2a2c29", B.head); }
    for (const x of [-1, 1]) s.soft(0.05, 0.026, 0.01, "#6d5a2a", B.head, x * 0.031, 1.657, -0.1, 0, x * -0.28, 0, 0.6, 0, 1);
  }
}

/** What is worn without a vest: a field jacket with a zip, chest pockets and something at the neck that differs from soldier to soldier. */
function jacket(s: Skin, o: Outfit, band: string) {
  const c = B.chest, seam = shade(o.cloth, "#000", 0.28), flap = shade(o.cloth, "#000", 0.1);
  // zip under a placket, from the belt to the collar
  const zip = [[1.035, -0.113], [1.1, -0.1075], [1.17, -0.1105], [1.25, -0.1185], [1.33, -0.1225], [1.39, -0.1135], [1.435, -0.0965], [1.468, -0.081], [1.525, -0.0815]] as const;
  for (let i = 1; i < zip.length; i++) { const [y0, z0] = zip[i - 1], [y1, z1] = zip[i], l = Math.hypot(y1 - y0, z1 - z0), bone = y1 < 1.2 ? B.spine : c, tilt = Math.atan2(z1 - z0, y1 - y0); s.soft(0.032, l + 0.006, 0.007, flap, bone, 0, (y0 + y1) / 2, (z0 + z1) / 2, tilt, 0, 0, 0.3, 1); s.soft(0.0045, l + 0.003, 0.005, "#6b6a62", bone, 0, (y0 + y1) / 2, (z0 + z1) / 2 - 0.0035, tilt, 0, 0, 0.3, 0, 0.6); }
  for (const x of [-1, 1]) {
    s.soft(0.092, 0.105, 0.016, o.cloth, c, x * 0.088, 1.335, -0.109, -0.02, x * -0.16, 0, 0.22, 1); s.soft(0.098, 0.034, 0.02, flap, c, x * 0.088, 1.381, -0.11, -0.02, x * -0.16, x * -0.05, 0.3, 1); s.soft(0.01, 0.01, 0.005, seam, c, x * 0.09, 1.372, -0.1215, 0, 0, 0, 0.6, 0, 0.3);
    // pocket at the waist, tab on the shoulder
    s.soft(0.085, 0.07, 0.014, flap, B.spine, x * 0.098, 1.085, -0.097, 0, x * -0.3, 0, 0.25, 1); s.soft(0.075, 0.01, 0.034, flap, c, x * 0.128, 1.484, 0.002, 0, 0, x * -0.42, 0.4, 1);
  }
  s.soft(0.05, 0.018, 0.008, band, c, -0.075, 1.411, -0.1035, 0.16, 0.14, 0, 0.2);
  // yoke across the back with the colour of the player or team
  s.soft(0.3, 0.012, 0.012, seam, c, 0, 1.385, 0.112, 0, 0, 0, 0.4); s.soft(0.13, 0.05, 0.01, band, c, 0, 1.425, 0.1, -0.22, 0, 0, 0.15);
  if (o.hairdo === "crop" || o.hairdo === "knot") // face mask pulled down around the neck
    s.loft([{ y: 1.492, rx: 0.083, rz: 0.082, z: -0.004, b: c, f: 0.03 }, { y: 1.525, rx: 0.088, rz: 0.09, z: -0.01, b: c, f: 0.05 }, { y: 1.556, rx: 0.076, rz: 0.083, z: -0.008, b: c, b2: B.head, w: 0.4, f: 0.05 }, { y: 1.562, rx: 0.066, rz: 0.072, z: -0.006, b: c, b2: B.head, w: 0.5 }], 20, o.hairdo === "crop" ? "#2c2f33" : band, 0);
  if (o.hairdo === "swept") // hood lying on the back
    s.loft([{ y: 1.47, rx: 0.125, rz: 0.05, z: 0.095, b: c, f: 0.03 }, { y: 1.5, rx: 0.13, rz: 0.062, z: 0.098, b: c, f: 0.05 }, { y: 1.535, rx: 0.108, rz: 0.05, z: 0.09, b: c, f: 0.05 }, { y: 1.55, rx: 0.06, rz: 0.022, z: 0.08, b: c }], 18, o.cloth, 1);
}
function pack(s: Skin, o: Outfit, band: string) {
  const c = B.chest, v = o.vest, k = o.strap;
  const straps = (w: number, y: number, z: number, h: number, d: number) => { for (const x of [-w, w]) { s.soft(0.022, h, d, k, c, x, y, z, 0.05, 0, 0, 0.2); s.soft(0.032, 0.024, 0.012, "#1d1e1b", c, x, y + 0.02, z + d / 2 + 0.004, 0.05, 0, 0, 0.2, 0, 0.4); } };
  // a coloured panel, so friends can be told apart from behind
  const patch = (y: number, z: number, w = 0.1) => s.soft(w, 0.045, 0.01, band, c, 0, y, z, 0.05, 0, 0, 0.15);
  if (o.pack === "assault") { s.soft(0.3, 0.38, 0.15, v, c, 0, 1.27, 0.235, 0.05, 0, 0, 0.3, 0.35); s.soft(0.24, 0.17, 0.06, v, c, 0, 1.18, 0.325, 0.05, 0, 0, 0.3, 0.35); straps(0.09, 1.27, 0.24, 0.388, 0.158); patch(1.37, 0.315); s.rod([-0.04, 1.47, 0.22], [0.04, 1.47, 0.22], 0.008, k, c); }
  if (o.pack === "radio") {
    s.soft(0.26, 0.34, 0.11, v, c, 0, 1.26, 0.215, 0.05, 0, 0, 0.2); s.soft(0.1, 0.22, 0.07, "#4a5158", c, 0.07, 1.27, 0.295, 0.05, 0, 0, 0.15, 0, 0.3); s.soft(0.09, 0.14, 0.05, v, c, -0.06, 1.2, 0.285, 0.05, 0, 0, 0.3);
    s.rod([0.1, 1.38, 0.295], [0.115, 1.78, 0.33], 0.0035, "#17181a", c); for (const x of [0.05, 0.085]) s.part(new THREE.CylinderGeometry(0.01, 0.01, 0.016, 8), "#17181a", c, x, 1.388, 0.29, 0, 0, 0, 0, 0.4); patch(1.35, 0.278, 0.08);
  }
  if (o.pack === "ruck") {
    s.soft(0.34, 0.46, 0.2, v, c, 0, 1.27, 0.255, 0.05, 0, 0, 0.3, 0.4); s.soft(0.36, 0.1, 0.22, v, c, 0, 1.49, 0.25, 0.08, 0, 0, 0.45, 0.4); for (const x of [-0.17, 0.17]) s.soft(0.07, 0.24, 0.12, v, c, x, 1.2, 0.26, 0.05, 0, 0, 0.35, 0.4);
    straps(0.085, 1.27, 0.26, 0.47, 0.215); s.part(new THREE.CapsuleGeometry(0.052, 0.3, 4, 12), "#8d7c55", c, 0, 1.045, 0.27, 0, 0, Math.PI / 2, 0.5); patch(1.38, 0.375);
  }
  if (o.pack === "tools") {
    s.soft(0.27, 0.33, 0.12, v, c, 0, 1.27, 0.22, 0.05, 0, 0, 0.25); straps(0.075, 1.27, 0.225, 0.338, 0.128); patch(1.35, 0.288);
    // bolt cutters and a pry bar across the back
    for (const x of [-0.012, 0.012]) s.rod([0.12 + x, 1.05, 0.29], [-0.06 + x * 0.3, 1.5, 0.29], 0.008, "#a33a2b", c, 0.4); s.soft(0.05, 0.08, 0.02, "#6d7073", c, -0.076, 1.54, 0.29, 0, 0, 0.38, 0.3, 0, 0.6); s.rod([-0.13, 1.08, 0.285], [-0.1, 1.46, 0.285], 0.009, "#2b2c2e", c, 0.5);
  }
  if (o.pack === "mat") { s.soft(0.31, 0.4, 0.17, v, c, 0, 1.26, 0.24, 0.05, 0, 0, 0.35, 0.4); s.part(new THREE.CapsuleGeometry(0.062, 0.32, 4, 12), "#5c6462", c, 0, 1.51, 0.24, 0, 0, Math.PI / 2); for (const x of [-0.1, 0.1]) s.part(new THREE.CylinderGeometry(0.066, 0.066, 0.018, 12), k, c, x, 1.51, 0.24, 0, 0, Math.PI / 2); straps(0.1, 1.26, 0.245, 0.41, 0.18); patch(1.33, 0.33); s.soft(0.22, 0.16, 0.05, v, c, 0, 1.16, 0.335, 0.05, 0, 0, 0.35, 0.4); }
  if (o.pack === "slim") { s.soft(0.21, 0.36, 0.085, v, c, 0, 1.27, 0.2, 0.05, 0, 0, 0.35, 0.3); s.soft(0.15, 0.2, 0.04, v, c, 0, 1.22, 0.255, 0.05, 0, 0, 0.35, 0.3); patch(1.38, 0.248, 0.08); s.rod([0.07, 1.44, 0.2], [0.115, 1.38, -0.13], 0.006, "#1c1d1b", c); }
}

/** Knuckles and middle joints of each hand, and how the last joint stays bent. */
const TIPS = 0.5;
/** A gloved hand. The arm hangs, the thumb points forward, the palm faces the body. Two joints per hand close the fingers. */
function hand(s: Skin, side: number, bone: number, knuckle: number, middle: number, glove: string, skin: string | null) {
  const x0 = side * 0.2, y0 = 0.895, tip = skin ?? glove, at = (x: number, y: number, z: number): [number, number, number] => [x0 + x * -side, y0 - y, z];
  s.loft([{ y: 0.938, rx: 0.03, rz: 0.034, x: x0, b: bone }, { y: 0.9, rx: 0.0255, rz: 0.0315, x: x0, b: bone }, { y: 0.872, rx: 0.0225, rz: 0.036, x: x0, b: bone, n: 2.3 }, { y: 0.835, rx: 0.019, rz: 0.0435, x: x0, b: bone, n: 2.6 }, { y: 0.805, rx: 0.0165, rz: 0.0425, x: x0, b: bone, b2: knuckle, w: 0.3, n: 2.6 }, { y: 0.79, rx: 0.012, rz: 0.037, x: x0, b: bone, b2: knuckle, w: 0.6, n: 2.4 }], 14, glove, 0, 0.15);
  // padding over the knuckles
  s.soft(0.011, 0.03, 0.07, shade(glove, "#000", 0.3), bone, x0 + side * 0.0155, y0 - 0.078, 0, 0, 0, 0, 0.45, 0, 0.3);
  for (let i = 0; i < 4; i++) {
    const z = -0.031 + i * 0.0205, l = [0.95, 1.06, 1, 0.8][i], trigger = side > 0 && i === 0, mid = trigger ? knuckle : middle, r = i === 3 ? 0.0084 : 0.0094, bend = trigger ? 0.5 : 0;
    const b: [number, number, number] = at(0, 0.098 + 0.036 * l, z), c = at(Math.sin(bend) * 0.026 * l, 0.098 + 0.036 * l + Math.cos(bend) * 0.026 * l, z), d = at(Math.sin(bend) * 0.026 * l + Math.sin(TIPS + bend) * 0.021 * l, 0.098 + 0.036 * l + (Math.cos(bend) * 0.026 + Math.cos(TIPS + bend) * 0.021) * l, z);
    s.rod(at(0, 0.094, z), b, r, glove, knuckle, 0.15); s.rod(b, c, r * 0.95, tip, mid, 0.2); s.rod(c, d, r * 0.88, tip, mid, 0.2);
  }
  s.rod(at(0.004, 0.026, -0.032), at(0.018, 0.062, -0.05), 0.0125, glove, bone, 0.15); s.rod(at(0.018, 0.062, -0.05), at(0.03, 0.092, -0.053), 0.0104, tip, bone, 0.2); s.rod(at(0.03, 0.092, -0.053), at(0.035, 0.112, -0.05), 0.0092, tip, bone, 0.2);
}

// A narrower, lighter build in the same clothes and gear: how much of the width and depth is left at each height.
const HER_WIDTH = [[0.85, 1], [0.93, 1.03], [1, 0.97], [1.08, 0.87], [1.16, 0.865], [1.3, 0.89], [1.42, 0.86], [1.52, 0.84]] as const;
const HER_DEPTH = [[0.85, 1], [0.93, 1.03], [1, 0.96], [1.08, 0.88], [1.2, 0.9], [1.32, 0.97], [1.42, 0.92], [1.52, 0.86]] as const;
function slimmer(v: THREE.Vector3, bone: number) {
  if (bone <= B.chest) { v.x *= along(HER_WIDTH, v.y); v.z *= along(HER_DEPTH, v.y); return; }
  if (bone === B.head) return;
  const leg = bone >= B.thR && bone <= B.fL, foot = bone === B.fR || bone === B.fL, x = (leg ? 0.1 : 0.2) * Math.sign(v.x), k = foot ? 0.9 : leg ? (v.y > 0.5 ? 0.97 : 0.9) : v.y < 0.9 ? 0.9 : 0.86;
  v.x = x + (v.x - x) * k; v.z *= foot ? 0.92 : k;
}

const cache = new Map<string, { geo: THREE.BufferGeometry; arms: number; pattern: Pattern }>();
/** `arms` is how many vertices, from the start, belong to the arms: the part shown in first person. */
export function bodyGeo(look: number, bandOf: number, armor = 3, lid = 3, woman = false) {
  const key = `${look % OUTFITS.length}:${bandOf % BANDS.length}:${armor}:${lid}:${woman ? 1 : 0}`, hit = cache.get(key);
  if (hit) return hit;
  const s = new Skin(woman ? slimmer : null), o: Outfit = woman ? { ...OUTFITS[look % OUTFITS.length], ...WOMEN[look % WOMEN.length], beard: 0 } : OUTFITS[look % OUTFITS.length], band = BANDS[bandOf % BANDS.length], cloth = o.cloth, legs = o.legs ?? cloth, { vest, strap, glove, boot } = o, dark = "#1f201d";
  for (const [side, ua, fa, h, kn, md] of [[1, B.uaR, B.faR, B.hR, B.kR, B.tR], [-1, B.uaL, B.faL, B.hL, B.kL, B.tL]] as const) {
    const x = side * 0.2, bare = !!o.sleeves, c = B.chest;
    // The sleeve starts inside the jacket, runs out over the shoulder and turns down along the arm.
    const cap = (px: number, y: number, t: number, rx: number, rz: number, w: number): Ring => ({ x: side * px, y, t: side * t, rx, rz, b: w < 1 ? c : ua, b2: ua, w: w < 1 ? w : 0 });
    s.loft([
      cap(0.098, 1.434, 1.32, 0.05, 0.062, 0), cap(0.128, 1.4335, 1.2, 0.058, 0.07, 0.25), cap(0.156, 1.428, 0.98, 0.0635, 0.0735, 0.55), cap(0.18, 1.411, 0.62, 0.0655, 0.0735, 0.85), { ...cap(0.194, 1.383, 0.25, 0.0635, 0.071, 1), f: 0.015 }, { y: 1.345, rx: 0.061, rz: 0.0675, x, b: ua, f: 0.03 }, { y: 1.27, rx: 0.0555, rz: 0.0625, x, z: -0.002, b: ua, f: 0.05 },
      { y: 1.2, rx: 0.0505, rz: 0.057, x, b: ua, b2: fa, w: 0.15, f: 0.07 }, { y: 1.155, rx: 0.049, rz: 0.056, x, z: 0.002, b: ua, b2: fa, w: 0.5, f: 0.08 }, { y: 1.11, rx: 0.0495, rz: 0.0555, x, b: ua, b2: fa, w: 0.85, f: 0.07 },
      ...(bare ? [{ y: 1.085, rx: 0.053, rz: 0.058, x, b: fa, f: 0.05 }, { y: 1.07, rx: 0.042, rz: 0.046, x, b: fa }]
        : [{ y: 1.05, rx: 0.048, rz: 0.053, x, b: fa, f: 0.05 }, { y: 0.97, rx: 0.0395, rz: 0.044, x, b: fa, f: 0.05 }, { y: 0.92, rx: 0.036, rz: 0.04, x, b: fa, f: 0.02 }, { y: 0.908, rx: 0.028, rz: 0.032, x, b: fa }]),
    ], 18, cloth, 1);
    if (bare) s.loft([{ y: 1.11, rx: 0.041, rz: 0.045, x, b: fa }, { y: 1.05, rx: 0.043, rz: 0.048, x, b: fa }, { y: 0.97, rx: 0.032, rz: 0.037, x, b: fa }, { y: 0.9, rx: 0.025, rz: 0.031, x, b: fa }], 14, o.skin, 0, 0.3);
    // cuff tab, or a watch on the bare arm
    if (!bare) s.loft([{ y: 0.94, rx: 0.041, rz: 0.045, x, b: fa }, { y: 0.918, rx: 0.0395, rz: 0.0435, x, b: fa }], 14, shade(cloth, "#000", 0.3), 0.6); else if (side < 0) { s.loft([{ y: 0.95, rx: 0.0315, rz: 0.037, x, b: fa }, { y: 0.93, rx: 0.0305, rz: 0.036, x, b: fa }], 12, dark, 0, 0.2); s.soft(0.014, 0.032, 0.032, dark, fa, x - 0.032, 0.94, 0, 0, 0, 0, 0.4, 0, 0.8); }
    s.loft([{ y: 1.335, rx: 0.0645, rz: 0.071, x, b: ua }, { y: 1.3, rx: 0.0622, rz: 0.069, x, b: ua }, { y: 1.268, rx: 0.0597, rz: 0.0667, x, b: ua }], 18, band, 0);
    // patch over the elbow, stiffer once there is armour
    if (armor) s.soft(0.074, 0.09, 0.028, shade(vest, "#000", 0.15), fa, x, 1.15, 0.046, 0, 0, 0, 0.5, 0, 0.15); else s.soft(0.062, 0.11, 0.012, shade(cloth, "#000", 0.16), fa, x, 1.135, 0.0505, 0, 0, 0, 0.5, 1);
    hand(s, side, h, kn, md, glove, bare ? o.skin : null);
  }
  const arms = s.count;

  // jacket and trouser seat
  s.loft([
    { y: 0.835, rx: 0.075, rz: 0.075, z: 0.008, b: B.hips }, { y: 0.865, rx: 0.135, rz: 0.108, z: 0.01, b: B.hips, f: 0.02 }, { y: 0.91, rx: 0.163, rz: 0.121, z: 0.01, b: B.hips, n: 2.3, f: 0.02 }, { y: 0.98, rx: 0.162, rz: 0.113, z: 0.004, b: B.hips, n: 2.4, f: 0.02 }, { y: 1.02, rx: 0.155, rz: 0.105, b: B.hips, n: 2.4 },
  ], 26, legs, 1);
  // The jacket hangs a little over the belt, narrows at the waist, widens to the chest and slopes from the neck to the shoulders.
  s.loft([
    { y: 1.012, rx: 0.16, rz: 0.108, b: B.hips, n: 2.4, f: 0.03 }, { y: 1.045, rx: 0.164, rz: 0.114, b: B.hips, b2: B.spine, w: 0.35, n: 2.4, f: 0.05 }, { y: 1.1, rx: 0.154, rz: 0.107, b: B.spine, n: 2.4, f: 0.04 }, { y: 1.17, rx: 0.156, rz: 0.108, z: -0.002, b: B.spine, b2: B.chest, w: 0.3, n: 2.4, f: 0.02 }, { y: 1.25, rx: 0.168, rz: 0.115, z: -0.003, b: B.spine, b2: B.chest, w: 0.8, n: 2.5, f: 0.01 },
    { y: 1.33, rx: 0.178, rz: 0.12, z: -0.002, b: B.chest, n: 2.5 }, { y: 1.39, rx: 0.177, rz: 0.115, z: 0.002, b: B.chest, n: 2.4 }, { y: 1.435, rx: 0.165, rz: 0.102, z: 0.006, b: B.chest, n: 2.2 }, { y: 1.466, rx: 0.138, rz: 0.088, z: 0.008, b: B.chest }, { y: 1.492, rx: 0.102, rz: 0.077, z: 0.008, b: B.chest }, { y: 1.516, rx: 0.074, rz: 0.069, z: 0.006, b: B.chest },
  ], 30, cloth, 1);
  // belt with a buckle
  s.loft([{ y: 0.995, rx: 0.17, rz: 0.121, b: B.hips, n: 2.4 }, { y: 1.02, rx: 0.171, rz: 0.122, b: B.hips, n: 2.4 }, { y: 1.04, rx: 0.167, rz: 0.118, b: B.hips, n: 2.4 }], 24, strap, 0, 0.1, 1); s.soft(0.05, 0.034, 0.014, dark, B.hips, 0, 1.018, -0.125, 0, 0, 0, 0.25, 0, 0.5);
  // collar
  s.loft([{ y: 1.485, rx: 0.088, rz: 0.084, b: B.chest }, { y: 1.52, rx: 0.081, rz: 0.081, b: B.chest }, { y: 1.532, rx: 0.077, rz: 0.077, b: B.chest }, { y: 1.52, rx: 0.07, rz: 0.07, b: B.chest }], 20, cloth, 1);
  if (armor === 1) {
    // light vest: thin plates front and back, held by two side straps
    const c = "#857c55", d = "#5d573b";
    s.soft(0.25, 0.27, 0.04, c, B.chest, 0, 1.29, -0.128, -0.04, 0, 0, 0.18, 0.15); s.soft(0.26, 0.29, 0.04, c, B.chest, 0, 1.28, 0.122, 0.02, 0, 0, 0.18, 0.15);
    for (const x of [-0.105, 0.105]) s.soft(0.042, 0.022, 0.24, d, B.chest, x, 1.462, 0, 0, 0, x > 0 ? -0.32 : 0.32, 0.3);
    for (const y of [1.2, 1.29]) s.loft([{ y: y - 0.015, rx: 0.181, rz: 0.124, b: B.chest, n: 2.6 }, { y: y + 0.015, rx: 0.183, rz: 0.125, b: B.chest, n: 2.6 }], 24, d, 0, 0, 1);
    for (const x of [-0.07, 0.07]) { s.soft(0.075, 0.1, 0.03, c, B.chest, x, 1.215, -0.158, -0.04, 0, 0, 0.22, 0.15); s.soft(0.078, 0.032, 0.034, d, B.chest, x, 1.255, -0.159, -0.04, 0, 0, 0.25); }
  }
  if (armor === 2 || armor === 4) {
    // heavy vest: thick plates, collar, shoulder guards and a flap over the hips
    const elite = armor === 4, c = elite ? "#23292d" : "#3a443c", d = elite ? "#14181b" : "#232a25", e = elite ? "#b98a3c" : "#4d5a50";
    s.loft([{ y: 1.06, rx: 0.17, rz: 0.13, b: B.spine, n: 2.7 }, { y: 1.075, rx: 0.19, rz: 0.148, b: B.spine, n: 2.8 }, { y: 1.2, rx: 0.197, rz: 0.153, b: B.spine, b2: B.chest, w: 0.5, n: 2.8 }, { y: 1.31, rx: 0.2, rz: 0.152, b: B.chest, n: 2.8 }, { y: 1.33, rx: 0.176, rz: 0.128, b: B.chest, n: 2.6 }], 28, d, 0, 0.1, 1);
    s.soft(0.3, 0.36, 0.072, c, B.chest, 0, 1.275, -0.148, -0.04, 0, 0, 0.14, 0, 0.12); s.soft(0.3, 0.36, 0.066, c, B.chest, 0, 1.275, 0.138, 0.02, 0, 0, 0.14, 0, 0.12);
    s.soft(0.17, elite ? 0.03 : 0.09, 0.02, e, B.chest, 0, 1.375, -0.186, -0.04, 0, 0, 0.2);
    s.loft([{ y: 1.465, rx: 0.11, rz: 0.106, b: B.chest }, { y: 1.53, rx: 0.103, rz: 0.106, b: B.chest }, { y: 1.55, rx: 0.098, rz: 0.1, b: B.chest }, { y: 1.53, rx: 0.088, rz: 0.09, b: B.chest }], 20, d, 0, 0.1);
    for (const x of [-1, 1]) { s.soft(0.075, 0.05, 0.27, c, B.chest, x * 0.115, 1.462, 0, 0, 0, x * -0.3, 0.3); s.soft(0.075, 0.15, 0.15, c, x > 0 ? B.uaR : B.uaL, x * 0.238, 1.43, 0, 0, 0, x * 0.18, 0.35, 0, 0.12); s.soft(0.06, 0.05, 0.156, d, x > 0 ? B.uaR : B.uaL, x * 0.256, 1.375, 0, 0, 0, x * 0.1, 0.35); }
    s.soft(0.19, 0.17, 0.03, c, B.hips, 0, 0.935, -0.142, 0.1, 0, 0, 0.25);
    for (const x of [-0.092, 0, 0.092]) { s.soft(0.08, 0.13, 0.05, d, B.spine, x, 1.155, -0.196, 0, 0, 0, 0.2); s.soft(0.083, 0.042, 0.054, elite ? c : e, B.spine, x, 1.205, -0.197, 0, 0, 0, 0.25); }
  }
  if (armor === 3) {
  // plate carrier: cummerbund, front and back plates with stitched webbing, shoulder straps
  s.loft([
    { y: 1.095, rx: 0.16, rz: 0.118, b: B.spine, n: 2.6 }, { y: 1.1, rx: 0.178, rz: 0.134, b: B.spine, n: 2.7 }, { y: 1.2, rx: 0.186, rz: 0.139, b: B.spine, b2: B.chest, w: 0.5, n: 2.8 },
    { y: 1.27, rx: 0.188, rz: 0.139, b: B.chest, n: 2.8 }, { y: 1.275, rx: 0.17, rz: 0.12, b: B.chest, n: 2.6 },
  ], 28, shade(vest, "#000", 0.12), 0.25, 0, 1);
  s.soft(0.272, 0.32, 0.052, vest, B.chest, 0, 1.275, -0.135, -0.04, 0, 0, 0.16, 0.3); s.soft(0.28, 0.33, 0.052, vest, B.chest, 0, 1.275, 0.13, 0.02, 0, 0, 0.16, 0.3);
  for (let i = 0; i < 4; i++) s.soft(0.25, 0.011, 0.01, strap, B.chest, 0, 1.395 - i * 0.033, -0.158 - i * 0.0012, -0.04, 0, 0, 0.2);
  for (const x of [-0.112, 0.112]) { s.soft(0.062, 0.034, 0.25, vest, B.chest, x, 1.462, 0, 0, 0, x > 0 ? -0.32 : 0.32, 0.3, 0.3); s.soft(0.03, 0.02, 0.03, dark, B.chest, x, 1.45, -0.115, 0.5, 0, 0, 0.3, 0, 0.4); }
  const pouch = (x: number, y: number, w: number, hh: number) => { s.soft(w, hh, 0.046, vest, B.spine, x, y, -0.172, 0, 0, 0, 0.22, 0.3); s.soft(w + 0.003, hh * 0.32, 0.05, shade(vest, "#000", 0.2), B.spine, x, y + hh * 0.38, -0.173, 0, 0, 0, 0.25, 0.2); s.soft(0.012, hh * 0.3, 0.006, strap, B.spine, x, y + hh * 0.2, -0.199, 0, 0, 0, 0.3); };
  if (o.head === "breacher") { for (let i = 0; i < 7; i++) s.part(new THREE.CylinderGeometry(0.0105, 0.0105, 0.062, 8), "#a5352a", B.spine, -0.09 + i * 0.03, 1.2, -0.176, 0, 0, 0, 0, 0.3); s.soft(0.22, 0.035, 0.04, strap, B.spine, 0, 1.18, -0.168, 0, 0, 0, 0.2); pouch(-0.06, 1.115, 0.1, 0.07); pouch(0.06, 1.115, 0.1, 0.07); }
  else for (const x of [-0.088, 0, 0.088]) { s.soft(0.05, 0.05, 0.02, "#2a2b28", B.spine, x, 1.232, -0.166, 0, 0, 0, 0.2, 0, 0.2); pouch(x, 1.165, 0.076, 0.125); }
  // radio, torch or patch on the chest
  s.soft(0.05, 0.1, 0.034, dark, B.chest, 0.102, 1.345, -0.168, 0, 0, 0, 0.2, 0, 0.3); s.rod([0.115, 1.39, -0.168], [0.125, 1.53, -0.15], 0.004, dark, B.chest);
  s.soft(0.075, 0.05, 0.028, vest, B.chest, -0.085, 1.35, -0.166, 0, 0, 0, 0.25, 0.3); s.soft(0.05, 0.022, 0.012, band, B.chest, -0.02, 1.385, -0.166, -0.04, 0, 0, 0.2);
  }
  if (armor) pack(s, o, band); else jacket(s, o, band);
  // belt kit: dump pouch, first aid with a cross, canteen
  s.soft(0.075, 0.12, 0.09, vest, B.hips, -0.176, 0.955, 0.035, 0, 0, 0, 0.35, 0.3); s.soft(0.12, 0.1, 0.06, vest, B.hips, 0.06, 0.965, 0.135, 0, 0, 0, 0.3, 0.3); s.soft(0.04, 0.012, 0.006, "#c9c3b4", B.hips, 0.06, 0.965, 0.166, 0, 0, 0, 0.2); s.soft(0.012, 0.04, 0.006, "#c9c3b4", B.hips, 0.06, 0.965, 0.166, 0, 0, 0, 0.2);
  s.soft(0.08, 0.11, 0.065, strap, B.hips, -0.075, 0.955, 0.138, 0, 0, 0, 0.4, 0, 0.15);
  // neck and head
  const bare = lid === 0, masked = !bare && (o.head === "covered" || o.head === "hood" || o.head === "breacher"), nk = woman ? 0.86 : 1;
  s.loft([{ y: 1.46, rx: 0.074, rz: 0.07, z: 0.008, b: B.chest, b2: B.head, w: 0.1 }, { y: 1.51, rx: 0.0615 * nk, rz: 0.0625 * nk, z: 0.01, b: B.chest, b2: B.head, w: 0.5 }, { y: 1.555, rx: 0.0565 * nk, rz: 0.057 * nk, z: 0.013, b: B.head }, { y: 1.595, rx: 0.056 * nk, rz: 0.054 * nk, z: 0.013, b: B.head }, { y: 1.63, rx: 0.048 * nk, rz: 0.045 * nk, z: 0.014, b: B.head }], 18, masked ? "#2c2f33" : (v) => shade(o.skin, "#2a120c", 0.3 * Math.max(0, Math.min(1, (v.y - 1.51) / 0.03))), 0, masked ? 0 : 0.26);
  const who: Person = { woman, skin: o.skin, hair: o.hair, beard: o.beard, eye: o.eye, hairdo: o.hairdo, wrap: o.head === "hood" ? "#6b7069" : "#2c2f33" };
  face(s, who, masked, !bare); if (bare) { hair(s, who); beard(s, who); } else if (!masked || woman) tied(s, who, true); headgear(s, o, band, lid);

  for (const [side, th, sh, f] of [[1, B.thR, B.shR, B.fR], [-1, B.thL, B.shL, B.fL]] as const) {
    const lx = side * 0.1;
    s.loft([
      { y: 0.958, rx: 0.07, rz: 0.092, x: lx * 0.84, z: 0.006, b: th, b2: B.hips, w: 0.4 }, { y: 0.895, rx: 0.0865, rz: 0.11, x: lx * 0.94, z: 0.007, b: th, f: 0.02 }, { y: 0.8, rx: 0.085, rz: 0.1, x: lx, b: th, f: 0.02 }, { y: 0.68, rx: 0.0755, rz: 0.086, x: lx, z: -0.003, b: th, f: 0.03 },
      { y: 0.57, rx: 0.0655, rz: 0.073, x: lx, z: -0.002, b: th, b2: sh, w: 0.15, f: 0.04 }, { y: 0.5, rx: 0.061, rz: 0.069, x: lx, z: -0.002, b: th, b2: sh, w: 0.5, f: 0.05 }, { y: 0.44, rx: 0.06, rz: 0.0675, x: lx, z: 0.004, b: th, b2: sh, w: 0.85, f: 0.05 },
      { y: 0.36, rx: 0.0615, rz: 0.073, x: lx, z: 0.013, b: sh, f: 0.04 }, { y: 0.28, rx: 0.056, rz: 0.065, x: lx, z: 0.009, b: sh, f: 0.06 }, { y: 0.23, rx: 0.061, rz: 0.068, x: lx, z: 0.002, b: sh, f: 0.06 }, { y: 0.205, rx: 0.053, rz: 0.059, x: lx, b: sh }, { y: 0.198, rx: 0.04, rz: 0.045, x: lx, b: sh },
    ], 18, legs, 1);
    // knee pad: cloth base, hard cap, two straps
    if (armor) { s.soft(0.104, 0.142, 0.04, shade(vest, "#000", 0.2), sh, lx, 0.488, -0.06, 0, 0, 0, 0.5, 0.1); s.soft(0.082, 0.1, 0.034, shade(strap, "#000", 0.15), sh, lx, 0.492, -0.078, 0, 0, 0, 0.6, 0, 0.3);
    s.loft([{ y: 0.545, rx: 0.074, rz: 0.081, x: lx, b: th, b2: sh, w: 0.4 }, { y: 0.53, rx: 0.073, rz: 0.08, x: lx, b: th, b2: sh, w: 0.45 }], 14, strap, 0, 0, 1); s.loft([{ y: 0.435, rx: 0.071, rz: 0.08, x: lx, z: 0.005, b: sh }, { y: 0.42, rx: 0.072, rz: 0.081, x: lx, z: 0.007, b: sh }], 14, strap, 0, 0, 1); }
    else s.soft(0.094, 0.13, 0.018, shade(legs, "#000", 0.16), sh, lx, 0.488, -0.0625, 0, 0, 0, 0.5, 1);
    // cargo pocket with a flap
    s.soft(0.036, 0.145, 0.115, legs, th, lx + side * 0.076, 0.73, 0.012, 0, 0, side * -0.05, 0.25, 1); s.soft(0.042, 0.04, 0.12, shade(legs, "#000", 0.12), th, lx + side * 0.078, 0.79, 0.012, 0, 0, side * -0.05, 0.25, 1);
    // boot: shaft, foot, toe cap, sole with a heel, laces
    s.loft([{ y: 0.24, rx: 0.05, rz: 0.056, x: lx, b: sh }, { y: 0.21, rx: 0.053, rz: 0.06, x: lx, b: sh }, { y: 0.15, rx: 0.048, rz: 0.057, x: lx, b: sh, b2: f, w: 0.3 }, { y: 0.105, rx: 0.046, rz: 0.062, x: lx, z: -0.006, b: sh, b2: f, w: 0.7 }, { y: 0.06, rx: 0.045, rz: 0.066, x: lx, z: -0.008, b: f }], 16, boot, 0, 0.2);
    s.soft(0.09, 0.075, 0.19, boot, f, lx, 0.058, -0.09, 0.09, 0, 0, 0.55, 0, 0.2); s.soft(0.094, 0.06, 0.09, shade(boot, "#000", 0.2), f, lx, 0.05, -0.148, 0.05, 0, 0, 0.6, 0, 0.35); s.soft(0.085, 0.07, 0.1, boot, f, lx, 0.055, 0.03, 0, 0, 0, 0.5, 0, 0.2);
    s.soft(0.1, 0.024, 0.18, "#1b1a18", f, lx, 0.013, -0.108, 0, 0, 0, 0.35); s.soft(0.088, 0.03, 0.09, "#1b1a18", f, lx, 0.015, 0.036, 0, 0, 0, 0.3);
    for (let i = 0; i < 4; i++) s.soft(0.05, 0.007, 0.01, "#1d1b18", i < 2 ? f : sh, lx, 0.096 + i * 0.026, -0.082 + i * 0.012, 0.6, 0, 0, 0.3);
  }
  // holstered sidearm
  s.soft(0.03, 0.14, 0.07, dark, B.thR, 0.196, 0.8, -0.005, 0.1, 0, 0, 0.25, 0, 0.2); s.soft(0.024, 0.07, 0.04, "#2b2d2f", B.thR, 0.198, 0.885, 0.012, 0.35, 0, 0, 0.25, 0, 0.4);
  s.loft([{ y: 0.79, rx: 0.095, rz: 0.108, x: 0.1, b: B.thR }, { y: 0.775, rx: 0.094, rz: 0.107, x: 0.1, b: B.thR }], 16, strap, 0, 0, 1);

  const g = new THREE.BufferGeometry();
  g.setAttribute("position", s.p.done(3)); g.setAttribute("normal", s.n.done(3)); g.setAttribute("uv", s.uv.done(2)); g.setAttribute("color", s.c.done(3)); g.setAttribute("aLook", s.look.done(2));
  g.setAttribute("skinIndex", new THREE.BufferAttribute(Uint16Array.from(s.si.a.subarray(0, s.si.n)), 4)); g.setAttribute("skinWeight", s.sw.done(4));
  const made = { geo: g, arms, pattern: o.pattern };
  cache.set(key, made);
  return made;
}

const mats = new Map<Pattern, THREE.MeshStandardMaterial>();
let folds: THREE.CanvasTexture | null = null;
/** Cloth pattern as a tint, plus one shared map of creases and weave. */
export function material(pattern: Pattern) {
  const hit = mats.get(pattern);
  if (hit) return hit;
  const S = 256, cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!;
  let seed = 41; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  c.fillStyle = "#cfcfca"; c.fillRect(0, 0, S, S);
  if (pattern === "blotch") for (const [col, n, sz] of [["#a39f92", 26, 24], ["#efe9d8", 22, 17], ["#77776c", 24, 14]] as const) {
    c.fillStyle = col;
    for (let i = 0; i < n; i++) {
      const x = r() * S, y = r() * S, a0 = r() * 6;
      for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) { c.beginPath(); for (let k = 0; k < 9; k++) { const a = a0 + (k / 9) * 6.283, d = sz * (0.55 + 0.6 * Math.abs(Math.sin(k * 2.3 + i))); c.lineTo(x + ox + Math.cos(a) * d * 1.35, y + oy + Math.sin(a) * d * 0.75); } c.fill(); }
    }
  }
  if (pattern === "pixel") {
    const q = 8, n = S / q;
    for (const [col, k] of [["#a3a69f", 0.12], ["#eceade", 0.75], ["#7b7f7b", 0.95]] as const) {
      c.fillStyle = col; const ph = r() * 9;
      // whole waves across the tile, so it repeats without a seam
      for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const u = (x / n) * 6.283, v = (y / n) * 6.283; if (Math.sin(u * 2 + ph + Math.sin(v * 2) * 1.3) + Math.cos(v * 3 + ph * 2 + Math.sin(u * 3)) + (r() - 0.5) * 0.9 > k) c.fillRect(x * q, y * q, q, q); }
    }
  }
  const im = c.getImageData(0, 0, S, S);
  for (let i = 0; i < im.data.length; i += 4) { const x = (i / 4) % S, y = Math.floor(i / 4 / S), k = 0.92 + 0.08 * ((x + y) % 2) + (r() - 0.5) * 0.07; im.data[i] *= k; im.data[i + 1] *= k; im.data[i + 2] *= k; }
  c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, roughness: 0.92, metalness: 0.02 });
  if (!isTouch()) { m.normalMap = folds ??= creases(); m.normalScale.set(0.24, 0.24); }
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace("#include <common>", "#include <common>\nattribute vec2 aLook; varying vec2 vLook;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvLook = aLook;");
    s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nvarying vec2 vLook;")
      .replace("#include <map_fragment>", "diffuseColor.rgb *= mix(vec3(0.92), texture2D(map, vMapUv).rgb*1.25, vLook.x);")
      .replace("#include <roughnessmap_fragment>", "float roughnessFactor = mix(roughness, 0.16, vLook.y);")
      // skin and hard parts stay smooth
      .replace("#include <normal_fragment_maps>", "vec3 flatN = normal;\n#include <normal_fragment_maps>\nnormal = normalize(mix(flatN, normal, clamp(vLook.x + 0.25 - vLook.y*2.0, 0.0, 1.0)));");
  };
  mats.set(pattern, m);
  return m;
}
function creases() {
  const S = 256, h = new Float32Array(S * S), w = (Math.PI * 2) / S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    // long soft folds that run askew, broken up by smaller ones, and the weave
    const u = x * w, v = y * w, bent = Math.sin(u + v * 2) * 0.9 + Math.sin(u * 2 - v) * 0.5, a = Math.sin(v * 4 + u + bent), b = Math.sin(v * 7 - u * 3 + bent * 1.7), d = Math.sin(u * 5 + v * 2 + bent * 2.2);
    h[y * S + x] = a * 0.9 + b * 0.45 * (0.6 + 0.4 * a) + d * 0.35 + ((x + y) % 4 < 2 ? 0.05 : 0);
  }
  const cv = document.createElement("canvas"); cv.width = cv.height = S;
  const c = cv.getContext("2d")!, im = c.createImageData(S, S), at = (x: number, y: number) => h[((y + S) % S) * S + ((x + S) % S)];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (at(x - 1, y) - at(x + 1, y)) * 2.2, dy = (at(x, y + 1) - at(x, y - 1)) * 2.2, l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    im.data[i] = (dx / l * 0.5 + 0.5) * 255; im.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; im.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; im.data[i + 3] = 255;
  }
  c.putImageData(im, 0, 0);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4;
  return t;
}
