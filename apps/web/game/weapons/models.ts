import * as THREE from "three";
import { WEAPONS, type GunId, type SightId } from "@dropzone/shared";
import { Geo } from "../world/geo";

/** Barrel points along -z, right hand sits at the origin. */
export interface GunModel {
  /** with the sight it is found with */
  geo: THREE.BufferGeometry;
  muzzle: THREE.Vector3; fore: THREE.Vector3; mag: THREE.Vector3; length: number;
  /** how the left hand holds on: under the barrel, around an upright grip, or over the other hand */
  hold: "under" | "grip" | "cup";
  /** where the eye goes: on the sight line, at the glass */
  eye: THREE.Vector3;
}
/** A gun without its sight. `rail` is where one is mounted, `iron` the line over its own fixed sights. */
interface Bare { g: Geo; muzzle: THREE.Vector3; fore: THREE.Vector3; mag: THREE.Vector3; length: number; hold: GunModel["hold"]; rail: [number, number];
  /** height of the line over the fixed sights, for guns that have their own */ iron?: number;
  /** where a separate front sight stands: distance and height of its foot */ front?: [number, number] }

const BLK = "#222427", DRK = "#141517", STL = "#4a4d50", POLY = "#2b2d2c", TAN = "#a08a63", WOOD = "#7a4a26", DWOOD = "#4d2c17", BLUE = "#23272e", CHROME = "#a9adb0", GREEN = "#55603f";
const FWD = Math.PI / 2, P3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Round part lying along the barrel, from `a` to `b` metres ahead of the grip. */
const pipe = (g: Geo, r: number, a: number, b: number, y: number, c: string, seg = 12, x = 0) => g.cyl(r, r, b - a, c, x, y, -(a + b) / 2, FWD, 0, 0, seg);
/** Toothed top rail. */
const rail = (g: Geo, a: number, b: number, y: number, c = DRK) => { g.box(0.02, 0.006, b - a, c, 0, y - 0.002, -(a + b) / 2); for (let z = a + 0.008; z < b; z += 0.019) g.box(0.0225, 0.006, 0.01, c, 0, y + 0.003, -z); };
const trigger = (g: Geo, x = 0, c = DRK) => { g.profile([[0.022 + x, 0.03], [0.086 + x, 0.03], [0.082 + x, 0.0], [0.074 + x, -0.008], [0.036 + x, -0.008], [0.028 + x, 0.0]], 0.006, c, 0.001); g.profile([[0.047 + x, 0.03], [0.055 + x, 0.03], [0.05 + x, 0.004], [0.043 + x, 0.004]], 0.009, STL, 0.001); };
/** Moulded pistol grip. */
const grip = (g: Geo, c: string, w = 0.034) => { g.profile([[-0.036, 0.038], [0.022, 0.038], [0.014, -0.02], [0.002, -0.088], [-0.052, -0.082], [-0.036, -0.02]], w, c, 0.008); g.box(w * 0.94, 0.006, 0.05, DRK, 0, -0.087, 0.025, 0.1); };

/** HK416 pattern: black, railed fore-end all round, stubby collapsible stock on a tube, curved steel magazine. */
function rifle(): Bare {
  const g = new Geo();
  g.profile([[-0.075, 0.062], [0.2, 0.062], [0.215, 0.07], [0.215, 0.105], [-0.07, 0.108], [-0.08, 0.095]], 0.042, BLK, 0.005);
  g.profile([[-0.07, 0.066], [-0.05, 0.036], [0.085, 0.034], [0.092, 0.018], [0.172, 0.018], [0.178, 0.066]], 0.038, "#2c2f32", 0.005);
  grip(g, DRK); trigger(g);
  g.profile([[0.1, 0.02], [0.162, 0.02], [0.17, -0.05], [0.192, -0.135], [0.134, -0.155], [0.108, -0.06]], 0.024, STL, 0.003);
  for (let i = 0; i < 3; i++) g.box(0.0265, 0.005, 0.05, BLK, 0, -0.02 - i * 0.035, -0.137 - i * i * 0.006, -0.12 - i * 0.07);
  // four-sided rail
  g.box(0.044, 0.05, 0.26, BLK, 0, 0.08, -0.345);
  for (const s of [-1, 1]) for (let i = 0; i < 13; i++) g.box(0.006, 0.02, 0.0095, DRK, s * 0.0245, 0.08, -0.228 - i * 0.0195);
  for (let i = 0; i < 13; i++) g.box(0.02, 0.006, 0.0095, DRK, 0, 0.053, -0.228 - i * 0.0195);
  rail(g, -0.06, 0.475, 0.112);
  pipe(g, 0.0095, 0.47, 0.66, 0.08, STL, 10); pipe(g, 0.0135, 0.655, 0.72, 0.08, DRK); for (let i = 0; i < 3; i++) g.box(0.029, 0.005, 0.008, STL, 0, 0.08, -0.673 - i * 0.015);
  g.box(0.018, 0.034, 0.03, DRK, 0, 0.096, -0.49);
  // buffer tube and stock
  pipe(g, 0.0155, -0.24, -0.075, 0.083, DRK, 12);
  g.profile([[-0.13, 0.105], [-0.275, 0.108], [-0.288, 0.1], [-0.288, -0.022], [-0.27, -0.028], [-0.235, 0.028], [-0.13, 0.055]], 0.04, BLK, 0.008); g.box(0.042, 0.13, 0.012, DRK, 0, 0.038, 0.292); g.box(0.03, 0.012, 0.05, STL, 0, 0.05, 0.17);
  // ejection port, charging handle, bolt catch
  g.box(0.003, 0.02, 0.062, STL, 0.0215, 0.088, -0.09); g.box(0.036, 0.008, 0.018, DRK, 0, 0.107, 0.075); g.box(0.004, 0.022, 0.012, STL, -0.0205, 0.052, -0.09); g.cyl(0.006, 0.006, 0.006, STL, 0.021, 0.052, -0.075, 0, 0, FWD, 8);
  return { g, muzzle: P3(0, 0.08, -0.73), fore: P3(0, 0.044, -0.36), mag: P3(0, -0.08, -0.15), length: 1.02, hold: "under", rail: [0.117, -0.05] };
}
/** SCAR-L: sand-coloured slab-sided upper over a black lower, and the boot-shaped folding stock. */
function scar(): Bare {
  const g = new Geo();
  g.profile([[-0.095, 0.052], [0.43, 0.052], [0.44, 0.06], [0.44, 0.112], [-0.085, 0.116], [-0.1, 0.1]], 0.05, TAN, 0.006);
  g.profile([[-0.075, 0.055], [-0.052, 0.034], [0.085, 0.034], [0.094, 0.012], [0.176, 0.012], [0.182, 0.055]], 0.04, BLK, 0.005);
  grip(g, BLK, 0.036); trigger(g);
  g.profile([[0.1, 0.014], [0.166, 0.014], [0.172, -0.055], [0.19, -0.14], [0.13, -0.158], [0.108, -0.06]], 0.025, TAN, 0.003); for (let i = 0; i < 4; i++) g.box(0.0275, 0.004, 0.042, "#7e6c4b", 0, -0.03 - i * 0.027, -0.138 - i * i * 0.004, -0.14);
  rail(g, -0.085, 0.44, 0.119);
  // side and lower rails, slots along the upper
  for (const s of [-1, 1]) { for (let i = 0; i < 7; i++) g.box(0.006, 0.018, 0.0095, DRK, s * 0.0275, 0.08, -0.29 - i * 0.0195); for (let i = 0; i < 4; i++) g.box(0.003, 0.012, 0.03, "#6f5f42", s * 0.0255, 0.098, -0.06 - i * 0.055); }
  for (let i = 0; i < 8; i++) g.box(0.02, 0.007, 0.0095, DRK, 0, 0.047, -0.275 - i * 0.0195);
  g.box(0.003, 0.022, 0.07, DRK, 0.026, 0.084, -0.11); g.cyl(0.006, 0.006, 0.036, DRK, -0.036, 0.092, -0.2, 0, 0, FWD, 8);
  pipe(g, 0.0095, 0.44, 0.64, 0.082, STL, 10); pipe(g, 0.0145, 0.635, 0.715, 0.082, DRK); for (let i = 0; i < 3; i++) g.box(0.031, 0.006, 0.009, STL, 0, 0.082, -0.655 - i * 0.017);
  g.box(0.022, 0.05, 0.028, BLK, 0, 0.09, -0.47); g.profile([[0.458, 0.112], [0.482, 0.112], [0.476, 0.135], [0.464, 0.135]], 0.012, BLK, 0.002);
  // stock
  g.box(0.044, 0.05, 0.03, BLK, 0, 0.082, 0.108);
  g.profile([[-0.12, 0.112], [-0.2, 0.125], [-0.305, 0.12], [-0.318, 0.105], [-0.312, -0.02], [-0.285, -0.028], [-0.235, 0.0], [-0.205, 0.045], [-0.12, 0.055]], 0.044, TAN, 0.009); g.box(0.046, 0.12, 0.012, DRK, 0, 0.046, 0.318); g.box(0.047, 0.016, 0.09, "#7e6c4b", 0, 0.112, 0.225);
  return { g, muzzle: P3(0, 0.082, -0.725), fore: P3(0, 0.042, -0.35), mag: P3(0, -0.08, -0.15), length: 1.05, hold: "under", rail: [0.124, -0.05] };
}
/** AKM: stamped receiver with a ribbed cover, wooden furniture, long banana magazine, slanted brake. */
function ak(): Bare {
  const g = new Geo();
  g.profile([[-0.08, 0.036], [0.19, 0.034], [0.215, 0.044], [0.215, 0.085], [-0.08, 0.085]], 0.036, BLUE, 0.003);
  g.profile([[-0.075, 0.085], [0.165, 0.085], [0.165, 0.098], [0.14, 0.11], [-0.05, 0.11], [-0.078, 0.098]], 0.034, "#2c3036", 0.008); for (let i = 0; i < 6; i++) g.box(0.0345, 0.018, 0.004, DRK, 0, 0.096, 0.03 - i * 0.027);
  g.profile([[-0.034, 0.038], [0.014, 0.038], [0.004, -0.03], [-0.012, -0.09], [-0.056, -0.08], [-0.04, -0.02]], 0.032, WOOD, 0.008); trigger(g);
  // the magazine: a long even curve with stamped ribs
  g.profile([[0.095, 0.034], [0.158, 0.034], [0.17, -0.035], [0.196, -0.1], [0.24, -0.16], [0.192, -0.196], [0.142, -0.13], [0.108, -0.045]], 0.026, BLUE, 0.003);
  for (let i = 0; i < 3; i++) { const a = 0.1 + i * 0.2; g.box(0.0285, 0.09, 0.006, DRK, 0, -0.03 - i * 0.045, -0.13 - i * 0.028, -a); }
  g.profile([[0.215, 0.036], [0.3, 0.03], [0.41, 0.04], [0.415, 0.066], [0.215, 0.066]], 0.046, WOOD, 0.01); g.profile([[0.235, 0.076], [0.4, 0.076], [0.39, 0.108], [0.245, 0.11]], 0.036, WOOD, 0.01); g.box(0.04, 0.05, 0.012, BLUE, 0, 0.068, -0.42);
  pipe(g, 0.0088, 0.41, 0.7, 0.069, STL, 10); pipe(g, 0.0095, 0.42, 0.52, 0.097, BLUE, 10); g.box(0.018, 0.045, 0.03, BLUE, 0, 0.083, -0.525);
  g.profile([[0.69, 0.056], [0.745, 0.056], [0.722, 0.083], [0.69, 0.083]], 0.022, DRK, 0.004); g.cyl(0.0022, 0.0022, 0.24, STL, 0, 0.046, -0.58, FWD, 0, 0, 5);
  g.box(0.014, 0.05, 0.02, BLUE, 0, 0.09, -0.655); g.box(0.022, 0.018, 0.045, BLUE, 0, 0.116, -0.205);
  g.cyl(0.0055, 0.0055, 0.04, STL, 0.034, 0.088, -0.06, 0, 0, FWD, 8); g.box(0.004, 0.012, 0.1, STL, 0.0195, 0.066, 0.0, 0.12);
  // straight wooden stock with a steel plate
  g.profile([[-0.08, 0.088], [-0.3, 0.062], [-0.318, 0.05], [-0.31, -0.062], [-0.29, -0.064], [-0.15, 0.012], [-0.08, 0.038]], 0.036, WOOD, 0.01); g.box(0.038, 0.12, 0.008, STL, 0, -0.004, 0.32, 0.06);
  return { g, muzzle: P3(0, 0.069, -0.75), fore: P3(0, 0.03, -0.32), mag: P3(0, -0.09, -0.16), length: 1.07, hold: "under", rail: [0.113, -0.05], front: [-0.655, 0.115] };
}
/** MP5: slim tube receiver, tapered fore-end, gently curved magazine, hooded front sight. */
function smg(): Bare {
  const g = new Geo();
  pipe(g, 0.021, -0.14, 0.235, 0.083, BLK, 16); g.box(0.034, 0.03, 0.36, BLK, 0, 0.062, -0.045);
  g.profile([[-0.075, 0.056], [0.105, 0.056], [0.1, 0.034], [-0.04, 0.034]], 0.04, POLY, 0.006); g.profile([[-0.032, 0.04], [0.024, 0.04], [0.016, -0.02], [0.01, -0.09], [-0.046, -0.086], [-0.034, -0.02]], 0.036, POLY, 0.009); trigger(g, 0, POLY);
  g.box(0.032, 0.045, 0.05, BLK, 0, 0.04, -0.133);
  g.profile([[0.11, 0.035], [0.152, 0.035], [0.156, -0.05], [0.172, -0.135], [0.132, -0.145], [0.115, -0.055]], 0.022, STL, 0.003); for (let i = 0; i < 5; i++) g.box(0.024, 0.003, 0.026, BLK, 0, -0.01 - i * 0.024, -0.133 - i * i * 0.0011);
  // wide lower fore-end with finger grooves
  g.profile([[0.185, 0.045], [0.21, 0.03], [0.375, 0.036], [0.39, 0.05], [0.385, 0.09], [0.185, 0.094]], 0.05, POLY, 0.012); for (let i = 0; i < 5; i++) g.box(0.053, 0.022, 0.006, DRK, 0, 0.05, -0.235 - i * 0.027);
  pipe(g, 0.0085, 0.385, 0.45, 0.073, STL, 10); pipe(g, 0.012, 0.425, 0.45, 0.073, DRK, 10); pipe(g, 0.012, 0.2, 0.4, 0.104, BLK, 12);
  g.cyl(0.005, 0.005, 0.034, STL, -0.024, 0.108, -0.27, 0, 0, FWD, 8); g.cyl(0.007, 0.007, 0.012, DRK, -0.042, 0.108, -0.27, 0, 0, FWD, 8);
  ring(g, 0.015, 0.018, 0.018, BLK, 0.118, -0.4, 18); g.box(0.02, 0.024, 0.02, BLK, 0, 0.098, -0.4);
  g.box(0.003, 0.018, 0.05, STL, 0.021, 0.085, -0.07);
  // fixed stock
  g.box(0.04, 0.06, 0.03, BLK, 0, 0.072, 0.135);
  g.profile([[-0.14, 0.1], [-0.3, 0.104], [-0.31, 0.09], [-0.305, -0.03], [-0.285, -0.036], [-0.22, 0.03], [-0.14, 0.046]], 0.038, POLY, 0.009); g.box(0.04, 0.13, 0.01, DRK, 0, 0.035, 0.31);
  return { g, muzzle: P3(0, 0.073, -0.46), fore: P3(0, 0.032, -0.29), mag: P3(0, -0.07, -0.14), length: 0.75, hold: "under", rail: [0.106, -0.04], front: [-0.4, 0.106] };
}
/** UZI: a plain square box with the magazine inside the grip, a short barrel nut, and a folding wire stock. */
function pdw(): Bare {
  const g = new Geo();
  g.box(0.046, 0.062, 0.36, BLK, 0, 0.083, -0.04); g.box(0.05, 0.012, 0.35, "#303336", 0, 0.058, -0.04); for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.box(0.004, 0.034, 0.008, DRK, s * 0.0235, 0.084, 0.05 - i * 0.05);
  g.box(0.05, 0.066, 0.008, DRK, 0, 0.083, 0.142); g.box(0.048, 0.064, 0.012, "#303336", 0, 0.083, -0.222);
  // grip with the magazine sticking out below
  g.profile([[-0.03, 0.054], [0.026, 0.054], [0.026, -0.085], [-0.026, -0.085]], 0.04, POLY, 0.007); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) g.box(0.003, 0.005, 0.042, DRK, s * 0.021, 0.02 - i * 0.016, 0.001);
  g.box(0.024, 0.13, 0.036, STL, 0, -0.13, 0.0); g.box(0.028, 0.008, 0.042, DRK, 0, -0.196, 0);
  g.profile([[0.026, 0.054], [0.098, 0.054], [0.094, 0.006], [0.086, -0.002], [0.026, -0.002], [0.026, 0.006], [0.082, 0.008], [0.088, 0.046], [0.026, 0.046]], 0.012, BLK, 0.001); g.profile([[0.05, 0.05], [0.058, 0.05], [0.054, 0.016], [0.046, 0.016]], 0.009, STL, 0.001);
  // fore grip panels under the front of the receiver
  g.profile([[0.105, 0.056], [0.215, 0.056], [0.212, 0.03], [0.2, 0.02], [0.115, 0.02]], 0.05, POLY, 0.009); for (let i = 0; i < 5; i++) g.box(0.052, 0.018, 0.006, DRK, 0, 0.036, -0.125 - i * 0.019);
  pipe(g, 0.018, 0.225, 0.25, 0.083, STL, 14); pipe(g, 0.0095, 0.25, 0.33, 0.083, DRK, 10);
  // cocking knob in the sight channel, sight ears
  g.box(0.016, 0.006, 0.2, DRK, 0, 0.115, -0.03); g.cyl(0.009, 0.011, 0.018, STL, 0, 0.124, -0.1, 0, 0, 0, 12);
  for (const s of [-1, 1]) g.box(0.004, 0.03, 0.022, BLK, s * 0.019, 0.126, -0.2);
  // stock, folded out
  for (const s of [-1, 1]) { g.cyl(0.0045, 0.0045, 0.17, STL, s * 0.017, 0.066, 0.225, FWD - 0.12, 0, 0, 6); } g.box(0.042, 0.1, 0.012, DRK, 0, 0.04, 0.312); g.box(0.04, 0.02, 0.02, STL, 0, 0.062, 0.15);
  return { g, muzzle: P3(0, 0.083, -0.34), fore: P3(0, 0.024, -0.165), mag: P3(0, -0.15, 0), length: 0.6, hold: "under", rail: [0.117, -0.02], front: [-0.2, 0.118] };
}
/** M870: blued receiver, walnut stock, ribbed pump on the tube, brass bead. */
function shotgun(): Bare {
  const g = new Geo();
  g.profile([[-0.05, 0.036], [0.155, 0.036], [0.17, 0.046], [0.17, 0.1], [-0.02, 0.106], [-0.05, 0.088]], 0.038, BLUE, 0.008); g.box(0.003, 0.022, 0.075, STL, 0.0195, 0.082, -0.075); g.box(0.022, 0.004, 0.08, DRK, 0, 0.035, -0.095);
  trigger(g, -0.005, BLUE);
  // stock with a pistol curve and a rubber pad
  g.profile([[0.012, 0.04], [-0.04, 0.09], [-0.1, 0.072], [-0.31, 0.066], [-0.32, 0.055], [-0.312, -0.062], [-0.292, -0.066], [-0.13, -0.012], [-0.078, -0.052], [-0.042, -0.058], [-0.012, 0.0]], 0.038, WOOD, 0.011); g.box(0.04, 0.13, 0.018, DRK, 0, -0.002, 0.328, 0.03);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.box(0.002, 0.004, 0.034, DWOOD, s * 0.0195, 0.012 - i * 0.012, 0.03 + i * 0.006, 0.9);
  pipe(g, 0.0125, 0.16, 0.74, 0.087, BLUE, 14); pipe(g, 0.0125, 0.16, 0.655, 0.056, BLUE, 14); pipe(g, 0.0145, 0.64, 0.665, 0.056, STL, 14); g.box(0.022, 0.05, 0.014, BLUE, 0, 0.07, -0.6);
  // pump
  pipe(g, 0.0235, 0.27, 0.46, 0.056, WOOD, 16); for (let i = 0; i < 9; i++) pipe(g, 0.0252, 0.282 + i * 0.02, 0.29 + i * 0.02, 0.056, DWOOD, 16); for (const s of [-1, 1]) g.box(0.003, 0.012, 0.12, STL, s * 0.015, 0.062, -0.22);
  g.box(0.008, 0.004, 0.5, BLUE, 0, 0.1015, -0.44); g.cyl(0.0035, 0.0035, 0.008, "#d2a94e", 0, 0.107, -0.728, 0, 0, 0, 8);
  return { g, muzzle: P3(0, 0.087, -0.75), fore: P3(0, 0.03, -0.36), mag: P3(0, 0.02, -0.1), length: 1.07, hold: "under", rail: [0.105, -0.04], front: [-0.715, 0.1] };
}
/** Saiga-12: a fat-magazined Kalashnikov in black plastic with a skeleton stock. */
function auto12(): Bare {
  const g = new Geo();
  g.profile([[-0.08, 0.036], [0.2, 0.034], [0.225, 0.044], [0.225, 0.088], [-0.08, 0.088]], 0.042, BLK, 0.003); g.profile([[-0.075, 0.088], [0.175, 0.088], [0.17, 0.106], [0.145, 0.116], [-0.05, 0.116], [-0.078, 0.102]], 0.038, "#2f3236", 0.009);
  grip(g, POLY, 0.036); trigger(g);
  // big, nearly straight magazine with a bright shell showing
  g.profile([[0.098, 0.034], [0.19, 0.034], [0.196, -0.06], [0.206, -0.145], [0.12, -0.155], [0.104, -0.06]], 0.036, POLY, 0.005); for (let i = 0; i < 5; i++) g.box(0.039, 0.005, 0.07, DRK, 0, -0.01 - i * 0.027, -0.148 - i * 0.002, -0.04); g.cyl(0.0095, 0.0095, 0.05, "#b23a2c", 0, 0.034, -0.14, FWD, 0, 0, 10);
  g.profile([[0.225, 0.036], [0.42, 0.04], [0.43, 0.05], [0.425, 0.1], [0.235, 0.108]], 0.054, POLY, 0.012); for (const s of [-1, 1]) for (let i = 0; i < 6; i++) g.box(0.004, 0.034, 0.009, DRK, s * 0.0275, 0.072, -0.258 - i * 0.027);
  pipe(g, 0.0145, 0.42, 0.64, 0.072, BLUE, 14); pipe(g, 0.0195, 0.625, 0.695, 0.072, DRK, 14); for (let i = 0; i < 3; i++) g.box(0.041, 0.012, 0.01, STL, 0, 0.072, -0.643 - i * 0.017); pipe(g, 0.0105, 0.42, 0.53, 0.103, BLUE, 10); g.box(0.022, 0.045, 0.03, BLUE, 0, 0.088, -0.53);
  g.box(0.012, 0.045, 0.018, BLUE, 0, 0.095, -0.6); g.cyl(0.006, 0.006, 0.042, STL, 0.038, 0.09, -0.07, 0, 0, FWD, 8); g.box(0.003, 0.026, 0.09, STL, 0.0205, 0.095, -0.1);
  // skeleton stock: two bars and a pad
  for (const [a, b, r] of [[0.082, 0.095, 0.02], [0.04, -0.02, -0.18]] as const) g.box(0.026, 0.018, 0.225, POLY, 0, (a + b) / 2, 0.19, r); g.box(0.036, 0.15, 0.02, DRK, 0, 0.03, 0.305); g.box(0.034, 0.05, 0.02, BLK, 0, 0.062, 0.088);
  return { g, muzzle: P3(0, 0.072, -0.705), fore: P3(0, 0.032, -0.34), mag: P3(0, -0.08, -0.15), length: 1.02, hold: "under", rail: [0.118, -0.04], front: [-0.6, 0.118] };
}
/** Glock 17: squared slide, plastic frame with a hooked guard, finger grooves. */
function pistol(): Bare {
  const g = new Geo();
  g.profile([[-0.048, 0.048], [0.148, 0.048], [0.15, 0.074], [0.146, 0.08], [-0.048, 0.08]], 0.0265, "#33363a", 0.003);
  g.profile([[-0.042, 0.047], [0.146, 0.047], [0.146, 0.034], [0.074, 0.031], [0.022, 0.024], [0.012, -0.012], [0.014, -0.022], [0.006, -0.048], [0.008, -0.056], [0.0, -0.088], [-0.052, -0.08], [-0.036, -0.01], [-0.05, 0.03]], 0.027, DRK, 0.004);
  g.profile([[0.02, 0.03], [0.082, 0.032], [0.084, 0.002], [0.078, -0.006], [0.03, -0.004], [0.02, 0.006], [0.028, 0.003], [0.074, 0.001], [0.076, 0.026], [0.02, 0.026]], 0.012, DRK, 0.001); g.profile([[0.04, 0.03], [0.047, 0.03], [0.043, 0.006], [0.036, 0.006]], 0.007, STL, 0.001);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box(0.002, 0.026, 0.003, DRK, s * 0.0135, 0.064, 0.04 - i * 0.007);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) g.box(0.002, 0.012, 0.03, "#2a2c2e", s * 0.0138, 0.005 - i * 0.02, 0.022 + i * 0.004);
  g.box(0.002, 0.014, 0.034, CHROME, 0.0128, 0.073, -0.04); pipe(g, 0.0065, 0.146, 0.156, 0.066, DRK, 10); g.box(0.022, 0.006, 0.05, DRK, 0, 0.032, -0.11); g.box(0.028, 0.01, 0.058, "#26282a", 0, -0.09, 0.024, 0.14);
  g.box(0.004, 0.008, 0.005, "#e8e6da", 0, 0.085, -0.138); for (const s of [-1, 1]) g.box(0.006, 0.009, 0.007, DRK, s * 0.007, 0.0845, 0.038);
  return { g, muzzle: P3(0, 0.066, -0.165), fore: P3(-0.012, -0.03, -0.012), mag: P3(0, -0.1, 0.02), length: 0.21, hold: "cup", rail: [0.08, 0.005], iron: 0.0905 };
}
/** Desert Eagle: a huge three-sided nickel slide over a deep frame. */
function magnum(): Bare {
  const g = new Geo();
  // the slide narrows toward the top: two stacked slabs
  g.profile([[-0.06, 0.052], [0.055, 0.052], [0.06, 0.078], [-0.055, 0.08]], 0.034, CHROME, 0.004); g.profile([[-0.05, 0.078], [0.19, 0.078], [0.192, 0.092], [-0.045, 0.096]], 0.022, CHROME, 0.005);
  g.profile([[0.055, 0.046], [0.19, 0.05], [0.194, 0.082], [0.055, 0.08]], 0.03, "#94989b", 0.005); g.box(0.012, 0.006, 0.13, "#7c8083", 0, 0.097, -0.12);
  g.profile([[-0.052, 0.054], [0.12, 0.05], [0.115, 0.036], [0.075, 0.034], [0.026, 0.024], [0.016, -0.03], [0.008, -0.1], [-0.058, -0.09], [-0.042, -0.01], [-0.058, 0.034]], 0.031, CHROME, 0.004);
  for (const s of [-1, 1]) g.profile([[-0.034, 0.018], [0.012, 0.02], [0.008, -0.03], [0.0, -0.088], [-0.05, -0.08], [-0.036, -0.02]], 0.006, DRK, 0.002, s * 0.0165, 0, 0);
  g.profile([[0.022, 0.034], [0.088, 0.036], [0.09, 0.0], [0.082, -0.008], [0.03, -0.006], [0.022, 0.006], [0.03, 0.002], [0.078, 0.0], [0.082, 0.03], [0.022, 0.028]], 0.013, CHROME, 0.001); g.profile([[0.044, 0.034], [0.052, 0.034], [0.048, 0.004], [0.04, 0.004]], 0.008, DRK, 0.001);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.box(0.002, 0.02, 0.003, "#6d7174", s * 0.0172, 0.066, 0.048 - i * 0.008);
  pipe(g, 0.0095, 0.19, 0.196, 0.074, DRK, 12); g.box(0.012, 0.02, 0.012, DRK, 0, 0.078, 0.058, -0.5); g.box(0.034, 0.008, 0.064, DRK, 0, -0.1, 0.026, 0.14);
  g.box(0.005, 0.012, 0.01, DRK, 0, 0.1, -0.178); g.box(0.022, 0.009, 0.008, DRK, 0, 0.1, 0.04);
  return { g, muzzle: P3(0, 0.074, -0.205), fore: P3(-0.012, -0.03, -0.012), mag: P3(0, -0.11, 0.02), length: 0.27, hold: "cup", rail: [0.1, -0.01], iron: 0.1085 };
}
/** M249: feed cover, box of belted rounds, vented handguard, folded bipod, carrying handle. */
function lmg(): Bare {
  const g = new Geo();
  g.profile([[-0.09, 0.034], [0.23, 0.034], [0.245, 0.046], [0.245, 0.088], [-0.09, 0.092]], 0.056, BLK, 0.004); g.profile([[-0.05, 0.09], [0.2, 0.09], [0.19, 0.12], [-0.03, 0.124], [-0.052, 0.112]], 0.05, "#2f3235", 0.007);
  grip(g, DRK, 0.036); trigger(g);
  // box and belt
  g.soft(0.12, 0.13, 0.13, GREEN, -0.012, -0.05, -0.155, 0, 0, 0, 0.1); g.box(0.122, 0.012, 0.132, "#3e472e", -0.012, 0.01, -0.155); g.box(0.1, 0.05, 0.003, "#6b7750", -0.012, -0.05, -0.221);
  for (let i = 0; i < 6; i++) { g.cyl(0.0052, 0.0052, 0.052, "#c79a4a", -0.046 - Math.sin(i * 0.55) * 0.016, 0.088 - i * 0.0125, -0.14, FWD, 0, 0, 7); g.cyl(0.001, 0.0045, 0.014, "#8b4a28", -0.046 - Math.sin(i * 0.55) * 0.016, 0.088 - i * 0.0125, -0.173, -FWD, 0, 0, 7); }
  g.profile([[0.245, 0.034], [0.43, 0.042], [0.435, 0.07], [0.245, 0.074]], 0.052, POLY, 0.01);
  // heat shield over the barrel
  g.profile([[0.25, 0.1], [0.46, 0.1], [0.46, 0.113], [0.25, 0.113]], 0.034, BLK, 0.004); for (let i = 0; i < 7; i++) g.box(0.036, 0.004, 0.012, DRK, 0, 0.111, -0.275 - i * 0.027);
  pipe(g, 0.0115, 0.24, 0.79, 0.089, STL, 12); pipe(g, 0.008, 0.4, 0.62, 0.062, BLK, 10); g.box(0.022, 0.045, 0.03, BLK, 0, 0.076, -0.62); g.cyl(0.011, 0.0155, 0.07, DRK, 0, 0.089, -0.82, -FWD, 0, 0, 12);
  for (const s of [-1, 1]) { g.cyl(0.0055, 0.0055, 0.25, STL, s * 0.026, 0.046, -0.5, FWD, 0, 0, 8); g.box(0.018, 0.008, 0.03, DRK, s * 0.026, 0.044, -0.38); }
  g.box(0.012, 0.012, 0.1, DRK, 0.018, 0.152, -0.3); for (const z of [-0.255, -0.345]) g.box(0.01, 0.045, 0.01, DRK, 0.012, 0.13, z, 0, 0, -0.2);
  g.box(0.012, 0.05, 0.016, BLK, 0, 0.115, -0.7);
  // stock with the hooked toe
  g.profile([[-0.09, 0.092], [-0.29, 0.1], [-0.31, 0.092], [-0.318, -0.055], [-0.285, -0.062], [-0.262, -0.02], [-0.18, 0.022], [-0.09, 0.036]], 0.044, POLY, 0.009); g.box(0.046, 0.15, 0.012, DRK, 0, 0.02, 0.32);
  return { g, muzzle: P3(0, 0.089, -0.86), fore: P3(0, 0.034, -0.35), mag: P3(-0.01, -0.09, -0.16), length: 1.18, hold: "under", rail: [0.124, -0.04], front: [-0.7, 0.135] };
}
/** SKS: a full wooden stock, short fixed magazine, folded bayonet under the barrel. */
function dmr(): Bare {
  const g = new Geo();
  g.profile([[0.4, 0.034], [0.405, 0.064], [-0.06, 0.07], [-0.1, 0.05], [-0.31, 0.056], [-0.322, 0.044], [-0.314, -0.07], [-0.294, -0.074], [-0.13, -0.02], [-0.082, -0.056], [-0.044, -0.06], [-0.014, 0.008], [0.09, 0.018], [0.2, 0.02]], 0.042, WOOD, 0.011); g.box(0.044, 0.125, 0.008, STL, 0, -0.008, 0.322, 0.05);
  g.profile([[-0.08, 0.066], [0.2, 0.066], [0.2, 0.09], [0.14, 0.1], [-0.05, 0.102], [-0.085, 0.088]], 0.034, BLUE, 0.007); g.box(0.003, 0.018, 0.08, STL, 0.0175, 0.085, -0.08); g.cyl(0.0055, 0.0055, 0.036, STL, 0.032, 0.085, -0.045, 0, 0, FWD, 8);
  trigger(g, 0.012, BLUE);
  g.profile([[0.095, 0.022], [0.2, 0.022], [0.19, -0.032], [0.115, -0.042]], 0.024, BLUE, 0.004);
  g.profile([[0.205, 0.07], [0.42, 0.07], [0.41, 0.104], [0.215, 0.106]], 0.034, WOOD, 0.011); g.box(0.044, 0.05, 0.012, BLUE, 0, 0.056, -0.41);
  pipe(g, 0.0092, 0.4, 0.8, 0.072, STL, 12); pipe(g, 0.009, 0.41, 0.52, 0.099, BLUE, 10); g.box(0.018, 0.045, 0.028, BLUE, 0, 0.085, -0.52); pipe(g, 0.0125, 0.78, 0.8, 0.072, DRK, 12);
  // bayonet
  g.profile([[0.45, 0.044], [0.72, 0.046], [0.74, 0.05], [0.72, 0.055], [0.45, 0.056]], 0.007, CHROME, 0.001); g.box(0.016, 0.03, 0.03, BLUE, 0, 0.058, -0.73);
  g.box(0.014, 0.04, 0.018, BLUE, 0, 0.092, -0.745); g.box(0.022, 0.012, 0.05, BLUE, 0, 0.11, -0.235);
  return { g, muzzle: P3(0, 0.072, -0.81), fore: P3(0, 0.026, -0.32), mag: P3(0, -0.02, -0.15), length: 1.12, hold: "under", rail: [0.104, -0.05], front: [-0.745, 0.115] };
}
/** Kar98k: wood nearly to the muzzle, steel bands, a turned-down bolt handle. */
function scout(): Bare {
  const g = new Geo();
  g.profile([[0.62, 0.05], [0.625, 0.072], [-0.05, 0.074], [-0.1, 0.05], [-0.31, 0.058], [-0.324, 0.046], [-0.316, -0.07], [-0.296, -0.074], [-0.14, -0.018], [-0.086, -0.046], [-0.046, -0.05], [-0.014, 0.012], [0.1, 0.016], [0.2, 0.024], [0.45, 0.04]], 0.042, DWOOD, 0.011); g.box(0.044, 0.126, 0.008, STL, 0, -0.006, 0.324, 0.05); g.cyl(0.011, 0.011, 0.044, STL, 0, 0.0, 0.215, 0, 0, FWD, 12);
  g.profile([[0.2, 0.076], [0.5, 0.076], [0.495, 0.104], [0.21, 0.106]], 0.032, DWOOD, 0.011);
  for (const z of [0.36, 0.56]) g.box(0.046, 0.058, 0.014, BLUE, 0, 0.07 - (z > 0.5 ? 0.004 : 0), -z); g.box(0.034, 0.03, 0.03, BLUE, 0, 0.06, -0.625);
  pipe(g, 0.0165, -0.08, 0.21, 0.087, BLUE, 14); pipe(g, 0.009, 0.48, 0.74, 0.087, BLUE, 12); pipe(g, 0.0125, -0.125, -0.07, 0.088, STL, 12); g.box(0.006, 0.026, 0.016, STL, 0, 0.106, 0.105);
  // bolt handle, bent down at the side
  g.cyl(0.006, 0.006, 0.036, STL, 0.03, 0.082, 0.03, 0, 0, 1.15, 8); g.cyl(0.006, 0.006, 0.034, STL, 0.05, 0.06, 0.03, 0, 0, 0.3, 8); g.add(new THREE.SphereGeometry(0.0115, 12, 8), STL, 0.056, 0.042, 0.03);
  trigger(g, 0.012, BLUE); g.box(0.022, 0.008, 0.1, BLUE, 0, 0.014, -0.15);
  g.box(0.012, 0.03, 0.02, BLUE, 0, 0.104, -0.715); g.box(0.022, 0.014, 0.05, BLUE, 0, 0.112, -0.24); g.cyl(0.0028, 0.0028, 0.05, STL, 0, 0.062, -0.66, FWD, 0, 0, 6);
  return { g, muzzle: P3(0, 0.087, -0.75), fore: P3(0, 0.026, -0.34), mag: P3(0, 0.05, -0.1), length: 1.08, hold: "under", rail: [0.106, -0.05], front: [-0.715, 0.118] };
}
/** AWM: green thumbhole chassis, long fluted barrel, big muzzle brake, bipod. */
function sniper(): Bare {
  const g = new Geo();
  g.profile([[0.36, 0.04], [0.37, 0.07], [-0.06, 0.074], [-0.1, 0.066], [-0.13, 0.088], [-0.3, 0.09], [-0.312, 0.078], [-0.312, -0.066], [-0.28, -0.07], [-0.2, -0.036], [-0.135, -0.05], [-0.06, -0.086], [-0.006, -0.088], [0.012, -0.03], [0.022, 0.012], [0.2, 0.01], [0.23, 0.026]], 0.046, GREEN, 0.01);
  // thumbhole reads as a dark inset on both sides; cheek piece and pad
  for (const s of [-1, 1]) g.profile([[-0.05, 0.045], [-0.115, 0.05], [-0.125, 0.0], [-0.075, -0.03], [-0.05, 0.0]], 0.004, DRK, 0.001, s * 0.023, 0, 0); g.soft(0.05, 0.03, 0.14, "#454e33", 0, 0.095, 0.215, 0, 0, 0, 0.3); g.box(0.046, 0.155, 0.02, DRK, 0, 0.01, 0.322);
  pipe(g, 0.0205, -0.09, 0.2, 0.092, BLK, 16); pipe(g, 0.0145, 0.2, 0.92, 0.092, BLK, 14); for (let i = 0; i < 6; i++) { const a = (i / 6) * Math.PI * 2; g.box(0.004, 0.004, 0.5, "#3a3d40", Math.cos(a) * 0.0135, 0.092 + Math.sin(a) * 0.0135, -0.6); }
  g.box(0.046, 0.032, 0.085, DRK, 0, 0.092, -0.945); for (let i = 0; i < 2; i++) g.box(0.048, 0.018, 0.018, "#45484b", 0, 0.092, -0.93 - i * 0.03);
  g.cyl(0.0065, 0.0065, 0.05, STL, 0.042, 0.082, 0.05, 0, 0, 1.15, 8); g.add(new THREE.SphereGeometry(0.0145, 12, 8), DRK, 0.068, 0.07, 0.05); pipe(g, 0.014, -0.13, -0.085, 0.092, STL, 12);
  trigger(g, 0.006); g.profile([[0.1, 0.012], [0.19, 0.012], [0.188, -0.045], [0.106, -0.05]], 0.03, BLK, 0.004);
  // bipod folded forward along the barrel
  for (const s of [-1, 1]) { g.cyl(0.006, 0.006, 0.24, BLK, s * 0.024, 0.044, -0.46, FWD - 0.05, s * 0.06, 0, 8); g.cyl(0.009, 0.009, 0.02, DRK, s * 0.031, 0.05, -0.585, FWD, 0, 0, 8); } g.box(0.05, 0.022, 0.03, BLK, 0, 0.042, -0.345);
  rail(g, -0.085, 0.16, 0.115);
  return { g, muzzle: P3(0, 0.092, -0.995), fore: P3(0, 0.016, -0.28), mag: P3(0, -0.03, -0.14), length: 1.32, hold: "under", rail: [0.12, -0.05] };
}

/** Height of each sight's glass above the rail. */
const RISE: Record<SightId, number> = { iron: 0.034, reddot: 0.042, holo: 0.038, x2: 0.045, x4: 0.045, vario: 0.054 };
const LENS = "#33434d";
/** Open ring facing along the barrel: inside and outside walls and both rims. */
function ring(g: Geo, r0: number, r1: number, len: number, color: string, y: number, z: number, seg = 22) {
  const pts = [[r0, -len / 2], [r1, -len / 2], [r1, len / 2], [r0, len / 2], [r0, -len / 2]].map(([a, b]) => new THREE.Vector2(a, b));
  g.add(new THREE.LatheGeometry(pts, seg), color, 0, y, z, Math.PI / 2, 0, 0);
}
function mount(g: Geo, id: SightId, rail: number, z: number, front?: [number, number]) {
  const y = rail + RISE[id];
  if (id === "reddot") {
    ring(g, 0.0215, 0.0255, 0.042, BLK, y, z); ring(g, 0.0245, 0.0275, 0.008, DRK, y, z - 0.021); ring(g, 0.0245, 0.0275, 0.008, DRK, y, z + 0.021);
    g.box(0.026, 0.02, 0.036, DRK, 0, y - 0.034, z); g.cyl(0.008, 0.008, 0.012, STL, 0.029, y, z, 0, 0, Math.PI / 2, 10); g.box(0.034, 0.008, 0.044, BLK, 0, rail + 0.003, z);
  } else if (id === "holo") {
    // a square hood with open front and back
    for (const s of [-1, 1]) g.box(0.0045, 0.05, 0.034, BLK, s * 0.0265, y + 0.002, z - 0.012); g.box(0.0575, 0.0045, 0.034, BLK, 0, y + 0.0275, z - 0.012);
    g.box(0.052, 0.018, 0.085, BLK, 0, y - 0.0325, z + 0.012); g.box(0.056, 0.008, 0.09, DRK, 0, rail + 0.002, z + 0.012); g.box(0.02, 0.006, 0.008, STL, 0, y - 0.026, z + 0.056);
    for (const s of [-1, 1]) g.box(0.004, 0.012, 0.05, STL, s * 0.028, y - 0.03, z + 0.014);
  } else if (id === "x2") {
    g.box(0.036, 0.036, 0.075, BLK, 0, y - 0.002, z); ring(g, 0.017, 0.022, 0.03, DRK, y, z - 0.045); ring(g, 0.015, 0.02, 0.022, DRK, y, z + 0.045); g.box(0.03, 0.022, 0.06, DRK, 0, y - 0.031, z);
    g.cyl(0.017, 0.017, 0.003, LENS, 0, y, z - 0.042, Math.PI / 2, 0, 0, 16); g.cyl(0.015, 0.015, 0.003, LENS, 0, y, z + 0.042, Math.PI / 2, 0, 0, 16); g.box(0.012, 0.006, 0.06, "#7a3528", 0, y + 0.018, z);
  } else if (id === "iron") {
    if (!front) return;
    // Open sights high enough to see over the receiver: a notch at the back, a post between two ears at the front.
    const [fz, foot] = front, top = rail + RISE.iron;
    g.box(0.034, 0.008, 0.03, DRK, 0, rail + 0.003, z); for (const s of [-1, 1]) g.box(0.007, top - rail + 0.002, 0.012, DRK, s * 0.0105, (top + rail) / 2, z);
    g.box(0.003, top - foot, 0.005, BLK, 0, (top + foot) / 2, fz); g.box(0.018, 0.012, 0.018, DRK, 0, foot + 0.004, fz); for (const s of [-1, 1]) g.box(0.003, top - foot + 0.006, 0.012, BLK, s * 0.0135, (top + foot) / 2 + 0.003, fz);
  } else {
    const [len, r] = id === "x4" ? [0.2, 0.0165] : [0.3, 0.0205];
    g.cyl(r, r, len * 0.7, BLK, 0, y, z, Math.PI / 2, 0, 0, 16);
    // objective bell, eyepiece with its rubber lip, turrets, zoom ring, two clamps
    g.cyl(r, r * 1.5, len * 0.2, BLK, 0, y, z - len * 0.42, Math.PI / 2, 0, 0, 18); ring(g, r * 1.36, r * 1.5, len * 0.14, BLK, y, z - len * 0.58, 18); g.cyl(r * 1.38, r * 1.38, 0.004, LENS, 0, y, z - len * 0.56, Math.PI / 2, 0, 0, 18);
    g.cyl(r * 1.3, r, len * 0.12, BLK, 0, y, z + len * 0.4, Math.PI / 2, 0, 0, 18); ring(g, r * 1.1, r * 1.3, len * 0.12, DRK, y, z + len * 0.5, 18); g.cyl(r * 1.12, r * 1.12, 0.004, LENS, 0, y, z + len * 0.5, Math.PI / 2, 0, 0, 18);
    g.cyl(0.0095, 0.0095, 0.024, DRK, 0, y + r + 0.007, z, 0, 0, 0, 12); g.cyl(0.0095, 0.0095, 0.024, DRK, r + 0.007, y, z, 0, 0, Math.PI / 2, 12); g.cyl(r * 1.12, r * 1.12, 0.014, STL, 0, y, z + len * 0.27, Math.PI / 2, 0, 0, 16);
    for (const s of [-1, 1]) { ring(g, r, r * 1.22, 0.016, DRK, y, z + s * len * 0.19, 16); g.box(0.018, RISE[id] - r * 0.6, 0.016, DRK, 0, rail + (RISE[id] - r * 0.6) / 2, z + s * len * 0.19); }
  }
}

const bare: Record<GunId, () => Bare> = { rifle, scar, ak, smg, pdw, shotgun, auto12, pistol, magnum, lmg, dmr, scout, sniper };
const cache = new Map<string, GunModel>();
/** A gun with one of its sights on the rail. */
export function gunWith(id: GunId, sight: SightId): GunModel {
  const key = `${id}:${sight}`, hit = cache.get(key);
  if (hit) return hit;
  const { g, rail: [y, z], iron, front, ...rest } = bare[id]();
  mount(g, sight, y, z, front);
  const made = { ...rest, geo: g.build(), eye: new THREE.Vector3(0, sight === "iron" && iron ? iron : y + RISE[sight], z) };
  cache.set(key, made);
  return made;
}
let all: Record<GunId, GunModel> | null = null;
/** Every gun the way it lies on the ground. */
export const guns = () => (all ??= Object.fromEntries((Object.keys(bare) as GunId[]).map((k) => [k, gunWith(k, WEAPONS[k].sight)])) as Record<GunId, GunModel>);
export const gunMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, envMapIntensity: 1.2 });

/** Pickups that are not guns. */
export function itemGeo(kind: string): THREE.BufferGeometry {
  const g = new Geo();
  if (kind === "medkit") {
    g.soft(0.36, 0.15, 0.25, "#5d6a42", 0, 0.075, 0, 0, 0, 0, 0.12); g.box(0.365, 0.012, 0.255, "#3f492c", 0, 0.085, 0);
    g.box(0.03, 0.006, 0.12, "#eeeadb", 0, 0.153, 0); g.box(0.12, 0.006, 0.03, "#eeeadb", 0, 0.153, 0); g.box(0.1, 0.02, 0.02, DRK, 0, 0.09, 0.14);
  } else if (kind.startsWith("vest")) {
    const c = kind === "vest1" ? "#857c55" : kind === "vest2" ? "#3a443c" : "#23292d";
    g.soft(0.46, 0.09, 0.5, c, 0, 0.06, 0, 0, 0, 0, 0.25); g.soft(0.36, 0.05, 0.32, "#2c2f28", 0, 0.1, 0.02, 0, 0, 0, 0.2);
    for (const x of [-0.12, 0, 0.12]) g.soft(0.1, 0.06, 0.14, c, x, 0.125, 0.12, 0, 0, 0, 0.25);
    for (const x of [-0.15, 0.15]) g.box(0.07, 0.03, 0.16, c, x, 0.07, -0.3);
    if (kind !== "vest1") g.soft(0.3, 0.05, 0.12, kind === "vest3" ? "#b98a3c" : "#4d5748", 0, 0.13, -0.08, 0, 0, 0, 0.2);
  } else if (kind.startsWith("helmet")) {
    const c = kind === "helmet1" ? "#857c55" : kind === "helmet2" ? "#323a35" : "#1f2427";
    g.add(new THREE.SphereGeometry(0.15, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.54), c, 0, 0.05, 0, 0, 0, 0, new THREE.Vector3(1, 0.98, 1.16));
    g.add(new THREE.TorusGeometry(0.15, 0.01, 5, 22), "#2c2f28", 0, 0.036, 0, Math.PI / 2, 0, 0, new THREE.Vector3(1, 1.16, 1));
    g.soft(0.05, 0.05, 0.03, "#23251f", 0, 0.15, -0.16, -0.4, 0, 0, 0.3);
    if (kind === "helmet3") { g.soft(0.25, 0.13, 0.07, "#2a3034", 0, 0.03, -0.15, 0.08, 0, 0, 0.4); g.soft(0.22, 0.036, 0.03, "#0c0f11", 0, 0.078, -0.182, 0, 0, 0, 0.3); g.soft(0.018, 0.016, 0.28, "#b98a3c", 0, 0.196, 0, 0, 0, 0, 0.3); }
    if (kind !== "helmet1") { for (const x of [-1, 1]) g.soft(0.03, 0.09, 0.13, "#2f362f", x * 0.148, 0.075, 0.01, 0, 0, 0, 0.35); g.soft(0.13, 0.05, 0.03, "#4d5748", 0, 0.13, 0.155, 0.3, 0, 0, 0.3); }
  } else if (kind === "ghillie") {
    // a rolled-up suit with strips of cloth and grass hanging off it
    g.soft(0.5, 0.2, 0.3, "#5c5f38", 0, 0.1, 0, 0, 0, 0, 0.45);
    let seed = 7; const r = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 150; i++) {
      const a = r() * Math.PI, x = (r() - 0.5) * 0.5, up = Math.sin(a), out = Math.cos(a), l = 0.07 + r() * 0.09;
      g.box(0.016, l, 0.004, ["#7a7c42", "#969a55", "#5a6433", "#a08d57", "#6b5b38"][Math.floor(r() * 5)], x, 0.1 + up * 0.11, out * 0.17, out * 1.3 + (r() - 0.5), r() * 3, (r() - 0.5) * 1.4);
    }
    for (const x of [-0.14, 0.14]) g.box(0.03, 0.215, 0.315, "#3c3a26", x, 0.105, 0);
  } else if (kind === "flare" || kind === "flare-held") {
    // a short, fat pistol in signal orange, lying on its side with a spare cartridge
    const o = "#d9581c";
    g.cyl(0.03, 0.03, 0.17, o, -0.04, 0.035, 0, 0, 0, Math.PI / 2, 16); g.cyl(0.034, 0.034, 0.022, DRK, -0.125, 0.035, 0, 0, 0, Math.PI / 2, 16); g.cyl(0.021, 0.021, 0.004, "#120f0c", -0.137, 0.035, 0, 0, 0, Math.PI / 2, 14);
    g.soft(0.1, 0.045, 0.06, DRK, 0.075, 0.035, 0.005, 0, 0, 0, 0.3); g.soft(0.045, 0.04, 0.13, o, 0.1, 0.034, 0.08, 0, 0.22, 0, 0.35); g.add(new THREE.TorusGeometry(0.024, 0.004, 6, 16), DRK, 0.045, 0.034, 0.05, Math.PI / 2, 0, 0); g.box(0.02, 0.018, 0.03, STL, 0.118, 0.04, -0.03);
    if (kind === "flare") { g.cyl(0.019, 0.019, 0.07, "#b3261c", -0.07, 0.02, 0.1, 0, 0.5, Math.PI / 2, 14); g.cyl(0.021, 0.021, 0.016, "#c79a4a", -0.038, 0.02, 0.083, 0, 0.5, Math.PI / 2, 14); }
  } else if (kind === "knife") {
    // a combat knife, held at the middle of its grip, point ahead
    g.soft(0.024, 0.032, 0.115, DRK, 0, 0, 0, 0, 0, 0, 0.35); for (const z of [-0.03, 0, 0.03]) g.box(0.026, 0.034, 0.006, "#3a3d38", 0, 0, z); g.box(0.022, 0.056, 0.01, STL, 0, 0, -0.062); g.cyl(0.011, 0.011, 0.012, STL, 0, 0, 0.062, Math.PI / 2);
    g.box(0.005, 0.03, 0.13, CHROME, 0, 0, -0.13); g.box(0.007, 0.006, 0.1, STL, 0, 0.012, -0.12); g.box(0.0045, 0.021, 0.021, CHROME, 0, 0, -0.195, Math.PI / 4);
  } else if (kind === "stone") {
    g.soft(0.085, 0.06, 0.07, "#8d8a80", 0, 0.03, 0, 0.2, 0.4, 0.1, 0.4); g.soft(0.06, 0.05, 0.075, "#7d7a71", 0.012, 0.032, 0.004, 0, 1.1, 0.3, 0.4);
  } else if (kind === "frag") {
    g.add(new THREE.SphereGeometry(0.034, 14, 10), "#4c5636", 0, 0.036, 0, 0, 0, 0, new THREE.Vector3(1, 1.12, 1)); g.cyl(0.011, 0.013, 0.02, STL, 0, 0.08, 0); g.box(0.012, 0.004, 0.05, STL, 0, 0.088, 0.018, 0.25); g.box(0.012, 0.05, 0.004, STL, 0, 0.062, 0.043, -0.1);
    g.add(new THREE.TorusGeometry(0.012, 0.0018, 5, 14), CHROME, -0.018, 0.084, 0, 0, Math.PI / 2, 0); g.box(0.07, 0.006, 0.07, "#d1a63f", 0, 0.05, 0, 0, 0.78, 0);
  } else if (kind === "smoke") {
    g.cyl(0.028, 0.028, 0.105, "#8b9290", 0, 0.0525, 0, 0, 0, 0, 16); g.cyl(0.0285, 0.0285, 0.02, "#e4e1d4", 0, 0.07, 0, 0, 0, 0, 16); g.cyl(0.011, 0.013, 0.02, STL, 0, 0.115, 0); g.box(0.012, 0.004, 0.046, STL, 0, 0.123, 0.016, 0.25); g.box(0.012, 0.07, 0.004, STL, 0, 0.088, 0.038, -0.06); g.add(new THREE.TorusGeometry(0.012, 0.0018, 5, 14), CHROME, -0.018, 0.119, 0, 0, Math.PI / 2, 0);
  } else if (kind === "fuelcan") {
    // jerrycan with the pressed cross, three handles and a spout
    g.soft(0.34, 0.42, 0.16, "#9c3324", 0, 0.21, 0, 0, 0, 0, 0.14); for (const z of [-0.081, 0.081]) for (const r of [0.9, -0.9]) g.box(0.26, 0.016, 0.004, "#7a2519", 0, 0.2, z, 0, 0, r);
    for (const x of [-0.045, 0, 0.045]) g.box(0.014, 0.016, 0.13, "#7a2519", x - 0.03, 0.465, 0, 0, 0, 0); for (const z of [-0.06, 0.06]) g.box(0.13, 0.05, 0.014, "#7a2519", -0.03, 0.445, z); g.cyl(0.024, 0.026, 0.06, DRK, 0.11, 0.44, 0, 0, 0, -0.35, 12); g.box(0.12, 0.05, 0.003, "#e0b13c", 0, 0.32, 0.083);
  } else {
    const c = kind === "ammo50" ? "#2f3238" : kind === "ammo556" ? "#58633a" : kind === "ammo762" ? "#4a5560" : kind === "ammo9" ? "#7a6a45" : "#7c3a2a", t = kind === "ammo556" || kind === "ammo762" ? "#b6893c" : kind === "ammo9" || kind === "ammo50" ? "#c79a4a" : "#c0392b";
    g.soft(0.24, 0.13, 0.15, c, 0, 0.065, 0, 0, 0, 0, 0.08); g.box(0.246, 0.02, 0.156, "#33372a", 0, 0.12, 0);
    for (let i = 0; i < 5; i++) { const r = kind === "shells" ? 0.012 : kind === "ammo762" ? 0.009 : kind === "ammo50" ? 0.0115 : 0.007; g.cyl(r, r, 0.06, t, -0.07 + i * 0.035, 0.15, 0.0, 0, 0, 0, 8); if (kind !== "shells") g.cyl(0.002, r, 0.018, "#8b4a28", -0.07 + i * 0.035, 0.189, 0, 0, 0, 0, 8); }
  }
  return g.build();
}
