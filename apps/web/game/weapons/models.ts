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

const BLK = "#25272a", DRK = "#17181a", STL = "#4a4d50", POLY = "#34372f", TAN = "#8b7a5a", WOOD = "#6b4526";

function rifle(): Bare {
  const g = new Geo();
  g.profile([[-0.07, 0.035], [0.02, 0.028], [0.17, 0.028], [0.24, 0.045], [0.24, 0.105], [-0.05, 0.108], [-0.08, 0.09]], 0.044, BLK);
  g.profile([[-0.035, 0.035], [0.022, 0.035], [0.006, -0.085], [-0.05, -0.08]], 0.034, POLY, 0.007);
  g.profile([[0.03, 0.03], [0.085, 0.03], [0.08, 0.02], [0.075, -0.004], [0.035, -0.004], [0.027, 0.015]], 0.008, DRK, 0.001);
  // curved magazine
  g.profile([[0.095, 0.03], [0.158, 0.03], [0.168, -0.06], [0.198, -0.155], [0.136, -0.175], [0.105, -0.07]], 0.026, POLY, 0.003);
  g.profile([[0.24, 0.044], [0.47, 0.05], [0.47, 0.1], [0.24, 0.106]], 0.048, TAN, 0.008);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) g.box(0.004, 0.014, 0.024, DRK, s * 0.0245, 0.077, -0.268 - i * 0.034);
  for (let i = 0; i < 15; i++) g.box(0.022, 0.007, 0.011, DRK, 0, 0.113, 0.04 - i * 0.034);
  g.cyl(0.0095, 0.0095, 0.24, STL, 0, 0.077, -0.58, Math.PI / 2, 0, 0, 10);
  g.cyl(0.015, 0.015, 0.065, DRK, 0, 0.077, -0.7, Math.PI / 2, 0, 0, 10);
  g.box(0.012, 0.045, 0.02, BLK, 0, 0.105, -0.5);
  // stock
  g.cyl(0.015, 0.015, 0.12, DRK, 0, 0.082, 0.12, Math.PI / 2, 0, 0, 10);
  g.profile([[-0.13, 0.105], [-0.29, 0.11], [-0.3, -0.03], [-0.275, -0.035], [-0.21, 0.04], [-0.13, 0.055]], 0.036, TAN, 0.007);
  g.box(0.038, 0.14, 0.012, DRK, 0, 0.038, 0.302);
  g.box(0.012, 0.014, 0.05, STL, 0.026, 0.085, -0.1);
  return { g, muzzle: new THREE.Vector3(0, 0.077, -0.74), fore: new THREE.Vector3(0, 0.035, -0.37), mag: new THREE.Vector3(0, -0.09, -0.15), length: 1.05, hold: "under", rail: [0.117, -0.06] };
}
function smg(): Bare {
  const g = new Geo();
  g.profile([[-0.07, 0.03], [0.2, 0.03], [0.24, 0.045], [0.24, 0.098], [-0.05, 0.1], [-0.07, 0.085]], 0.046, BLK, 0.006);
  g.profile([[-0.03, 0.032], [0.024, 0.032], [0.012, -0.085], [-0.044, -0.082]], 0.034, DRK, 0.007);
  g.profile([[0.03, 0.03], [0.08, 0.03], [0.074, -0.004], [0.034, -0.004]], 0.008, DRK, 0.001);
  g.profile([[0.105, 0.032], [0.148, 0.032], [0.158, -0.16], [0.116, -0.165]], 0.024, STL, 0.003);
  g.profile([[0.18, 0.032], [0.225, 0.034], [0.215, -0.05], [0.185, -0.05]], 0.028, POLY, 0.007);
  g.cyl(0.018, 0.018, 0.17, STL, 0, 0.07, -0.315, Math.PI / 2, 0, 0, 12);
  for (let i = 0; i < 4; i++) g.cyl(0.0188, 0.0188, 0.008, DRK, 0, 0.07, -0.27 - i * 0.033, Math.PI / 2, 0, 0, 12);
  for (let i = 0; i < 7; i++) g.box(0.02, 0.006, 0.011, DRK, 0, 0.105, 0.03 - i * 0.032);
  for (const s of [-1, 1]) g.box(0.006, 0.012, 0.2, STL, s * 0.021, 0.078, 0.165);
  g.profile([[-0.255, 0.095], [-0.27, 0.095], [-0.27, -0.03], [-0.255, -0.03]], 0.04, DRK, 0.004);
  return { g, muzzle: new THREE.Vector3(0, 0.07, -0.41), fore: new THREE.Vector3(0, -0.01, -0.205), mag: new THREE.Vector3(0, -0.08, -0.13), length: 0.7, hold: "grip", rail: [0.108, -0.05] };
}
function shotgun(): Bare {
  const g = new Geo();
  g.profile([[-0.05, 0.035], [0.17, 0.03], [0.22, 0.045], [0.22, 0.1], [-0.02, 0.104], [-0.06, 0.08]], 0.042, STL, 0.006);
  g.profile([[0.02, 0.034], [-0.05, 0.075], [-0.12, 0.06], [-0.32, 0.075], [-0.33, -0.045], [-0.3, -0.05], [-0.12, 0.0], [-0.055, -0.045], [-0.02, -0.04]], 0.038, WOOD, 0.009);
  g.box(0.04, 0.125, 0.014, DRK, 0, 0.015, 0.337);
  g.profile([[0.02, 0.03], [0.075, 0.03], [0.068, -0.004], [0.026, -0.004]], 0.008, DRK, 0.001);
  g.cyl(0.0125, 0.0125, 0.52, BLK, 0, 0.085, -0.47, Math.PI / 2, 0, 0, 12); g.cyl(0.0125, 0.0125, 0.44, BLK, 0, 0.054, -0.43, Math.PI / 2, 0, 0, 12);
  g.cyl(0.024, 0.024, 0.18, WOOD, 0, 0.055, -0.36, Math.PI / 2, 0, 0, 14);
  for (let i = 0; i < 6; i++) g.cyl(0.0255, 0.0255, 0.008, "#4c2f18", 0, 0.055, -0.295 - i * 0.026, Math.PI / 2, 0, 0, 14);
  g.box(0.02, 0.052, 0.018, BLK, 0, 0.07, -0.64); g.box(0.005, 0.014, 0.008, "#c9a24a", 0, 0.105, -0.71);
  for (let i = 0; i < 4; i++) g.cyl(0.0095, 0.0095, 0.05, "#8f2f22", -0.029, 0.066, -0.02 - i * 0.026, 0, 0, 0, 8);
  return { g, muzzle: new THREE.Vector3(0, 0.085, -0.74), fore: new THREE.Vector3(0, 0.025, -0.36), mag: new THREE.Vector3(0, 0.02, -0.12), length: 1.05, hold: "under", rail: [0.103, -0.06], front: [-0.71, 0.096] };
}
function pistol(): Bare {
  const g = new Geo();
  g.profile([[-0.045, 0.045], [0.15, 0.045], [0.155, 0.055], [0.155, 0.078], [-0.045, 0.08]], 0.027, STL, 0.004);
  g.profile([[-0.04, 0.045], [0.13, 0.045], [0.125, 0.028], [0.05, 0.026], [0.025, 0.02], [0.012, -0.08], [-0.05, -0.075], [-0.028, 0.02]], 0.026, BLK, 0.005);
  g.profile([[0.025, 0.026], [0.07, 0.026], [0.062, -0.002], [0.03, -0.002]], 0.007, DRK, 0.001);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.box(0.003, 0.024, 0.004, DRK, s * 0.0135, 0.062, 0.032 - i * 0.008);
  g.cyl(0.007, 0.007, 0.02, DRK, 0, 0.064, -0.158, Math.PI / 2, 0, 0, 10);
  g.box(0.004, 0.01, 0.006, DRK, 0, 0.086, -0.145); g.box(0.016, 0.009, 0.008, DRK, 0, 0.085, 0.035);
  return { g, muzzle: new THREE.Vector3(0, 0.064, -0.175), fore: new THREE.Vector3(-0.012, -0.03, -0.012), mag: new THREE.Vector3(0, -0.1, 0.02), length: 0.22, hold: "cup", rail: [0.08, 0.005], iron: 0.0905 };
}

function ak(): Bare {
  const g = new Geo();
  g.profile([[-0.07, 0.035], [0.2, 0.03], [0.24, 0.045], [0.24, 0.1], [-0.02, 0.115], [-0.08, 0.09]], 0.042, STL);
  g.profile([[-0.035, 0.035], [0.02, 0.035], [0.0, -0.085], [-0.055, -0.08]], 0.033, WOOD, 0.007);
  g.profile([[0.03, 0.03], [0.085, 0.03], [0.075, -0.004], [0.035, -0.004]], 0.008, DRK, 0.001);
  g.profile([[0.095, 0.03], [0.155, 0.03], [0.175, -0.06], [0.235, -0.15], [0.18, -0.185], [0.115, -0.09]], 0.026, BLK, 0.003);
  g.profile([[0.24, 0.042], [0.44, 0.05], [0.44, 0.1], [0.24, 0.104]], 0.046, WOOD, 0.01);
  g.cyl(0.0095, 0.0095, 0.3, BLK, 0, 0.07, -0.58, Math.PI / 2, 0, 0, 10); g.cyl(0.009, 0.009, 0.2, BLK, 0, 0.1, -0.5, Math.PI / 2, 0, 0, 10);
  g.cyl(0.014, 0.012, 0.05, DRK, 0, 0.07, -0.74, Math.PI / 2, 0, 0, 10); g.box(0.01, 0.055, 0.016, BLK, 0, 0.11, -0.68); g.box(0.02, 0.02, 0.03, DRK, 0, 0.12, -0.2);
  g.profile([[-0.06, 0.09], [-0.3, 0.075], [-0.31, -0.05], [-0.28, -0.055], [-0.07, 0.035]], 0.036, WOOD, 0.009);
  g.box(0.038, 0.125, 0.01, DRK, 0, 0.012, 0.312);
  return { g, muzzle: new THREE.Vector3(0, 0.07, -0.77), fore: new THREE.Vector3(0, 0.032, -0.35), mag: new THREE.Vector3(0, -0.09, -0.15), length: 1.08, hold: "under", rail: [0.113, -0.06], front: [-0.68, 0.125] };
}
function pdw(): Bare {
  const g = new Geo();
  g.profile([[-0.24, 0.02], [-0.24, 0.1], [0.2, 0.1], [0.24, 0.075], [0.22, 0.03], [0.04, 0.03], [-0.02, 0.03]], 0.046, POLY, 0.008);
  g.profile([[-0.03, 0.035], [0.024, 0.035], [0.012, -0.08], [-0.042, -0.078]], 0.034, DRK, 0.007);
  g.profile([[0.03, 0.03], [0.09, 0.03], [0.08, -0.03], [0.035, -0.012]], 0.01, DRK, 0.002);
  g.profile([[0.1, 0.035], [0.16, 0.035], [0.15, -0.055], [0.11, -0.05]], 0.03, POLY, 0.008);
  g.box(0.034, 0.02, 0.26, "#7d5c33", 0, 0.112, -0.02);
  g.cyl(0.013, 0.013, 0.09, STL, 0, 0.072, -0.275, Math.PI / 2, 0, 0, 12);
  g.box(0.048, 0.1, 0.012, DRK, 0, 0.055, 0.246);
  return { g, muzzle: new THREE.Vector3(0, 0.072, -0.32), fore: new THREE.Vector3(0, -0.01, -0.13), mag: new THREE.Vector3(0, 0.1, -0.05), length: 0.56, hold: "grip", rail: [0.122, -0.07] };
}
function auto12(): Bare {
  const g = new Geo();
  g.profile([[-0.07, 0.03], [0.22, 0.03], [0.25, 0.045], [0.25, 0.115], [-0.05, 0.12], [-0.08, 0.09]], 0.052, BLK, 0.006);
  g.profile([[-0.035, 0.035], [0.022, 0.035], [0.006, -0.085], [-0.05, -0.08]], 0.036, DRK, 0.007);
  g.profile([[0.03, 0.03], [0.085, 0.03], [0.075, -0.004], [0.035, -0.004]], 0.008, DRK, 0.001);
  g.cyl(0.072, 0.072, 0.058, STL, 0, -0.05, -0.15, Math.PI / 2, 0, 0, 20); g.cyl(0.02, 0.02, 0.064, DRK, 0, -0.05, -0.15, Math.PI / 2, 0, 0, 12);
  g.profile([[0.25, 0.04], [0.46, 0.045], [0.46, 0.105], [0.25, 0.112]], 0.054, POLY, 0.009);
  g.cyl(0.016, 0.016, 0.2, STL, 0, 0.08, -0.55, Math.PI / 2, 0, 0, 12); g.cyl(0.022, 0.022, 0.05, DRK, 0, 0.08, -0.65, Math.PI / 2, 0, 0, 12);
  g.profile([[-0.07, 0.11], [-0.29, 0.105], [-0.3, -0.035], [-0.27, -0.04], [-0.2, 0.035], [-0.07, 0.045]], 0.038, POLY, 0.007);
  g.box(0.012, 0.03, 0.02, BLK, 0, 0.13, -0.42);
  return { g, muzzle: new THREE.Vector3(0, 0.08, -0.69), fore: new THREE.Vector3(0, 0.03, -0.35), mag: new THREE.Vector3(0, -0.08, -0.15), length: 1, hold: "under", rail: [0.118, -0.06], front: [-0.42, 0.13] };
}
function magnum(): Bare {
  const g = new Geo();
  g.profile([[-0.045, 0.05], [0.07, 0.034], [0.075, 0.085], [-0.02, 0.09], [-0.045, 0.075]], 0.024, STL, 0.004);
  g.cyl(0.021, 0.021, 0.046, BLK, 0, 0.058, -0.035, Math.PI / 2, 0, 0, 12);
  g.profile([[-0.025, 0.05], [0.02, 0.04], [0.004, -0.02], [-0.012, -0.085], [-0.062, -0.075], [-0.04, 0.02]], 0.027, WOOD, 0.007);
  g.profile([[0.02, 0.03], [0.065, 0.034], [0.058, 0.002], [0.026, 0.0]], 0.007, DRK, 0.001);
  g.cyl(0.0095, 0.0095, 0.15, STL, 0, 0.07, -0.145, Math.PI / 2, 0, 0, 12); g.box(0.012, 0.018, 0.13, STL, 0, 0.055, -0.135); g.box(0.008, 0.01, 0.14, BLK, 0, 0.084, -0.14);
  g.box(0.004, 0.014, 0.01, DRK, 0, 0.094, -0.205); g.box(0.008, 0.02, 0.012, DRK, 0, 0.092, 0.04, 0.5);
  return { g, muzzle: new THREE.Vector3(0, 0.07, -0.225), fore: new THREE.Vector3(-0.012, -0.03, -0.012), mag: new THREE.Vector3(0, 0.04, -0.03), length: 0.28, hold: "cup", rail: [0.09, -0.02], iron: 0.101 };
}
function lmg(): Bare {
  const g = new Geo();
  g.profile([[-0.08, 0.03], [0.24, 0.025], [0.27, 0.045], [0.27, 0.115], [-0.05, 0.125], [-0.08, 0.1]], 0.058, BLK, 0.005);
  g.profile([[-0.035, 0.035], [0.022, 0.035], [0.006, -0.085], [-0.05, -0.08]], 0.036, DRK, 0.007);
  g.profile([[0.03, 0.03], [0.085, 0.03], [0.075, -0.004], [0.035, -0.004]], 0.008, DRK, 0.001);
  g.soft(0.11, 0.13, 0.12, "#4d5637", 0, -0.045, -0.165, 0, 0, 0, 0.12); g.box(0.112, 0.012, 0.122, DRK, 0, 0.012, -0.165);
  g.profile([[0.27, 0.035], [0.45, 0.045], [0.45, 0.085], [0.27, 0.09]], 0.05, POLY, 0.008);
  g.cyl(0.013, 0.013, 0.42, STL, 0, 0.088, -0.56, Math.PI / 2, 0, 0, 12); g.cyl(0.021, 0.021, 0.12, BLK, 0, 0.088, -0.48, Math.PI / 2, 0, 0, 12); g.cyl(0.018, 0.014, 0.06, DRK, 0, 0.088, -0.79, Math.PI / 2, 0, 0, 12);
  for (const s of [-1, 1]) g.cyl(0.006, 0.006, 0.25, STL, s * 0.022, 0.045, -0.55, Math.PI / 2, 0, 0, 8);
  g.box(0.01, 0.03, 0.11, DRK, 0, 0.158, -0.22); for (const z of [-0.17, -0.27]) g.box(0.01, 0.035, 0.01, DRK, 0, 0.138, z);
  g.profile([[-0.08, 0.11], [-0.31, 0.1], [-0.32, -0.05], [-0.28, -0.055], [-0.19, 0.03], [-0.08, 0.04]], 0.042, POLY, 0.008);
  g.box(0.012, 0.055, 0.016, BLK, 0, 0.12, -0.72);
  return { g, muzzle: new THREE.Vector3(0, 0.088, -0.83), fore: new THREE.Vector3(0, 0.025, -0.36), mag: new THREE.Vector3(0, -0.08, -0.16), length: 1.15, hold: "under", rail: [0.122, -0.05], front: [-0.72, 0.13] };
}
function dmr(): Bare {
  const g = new Geo();
  g.profile([[-0.07, 0.035], [0.22, 0.03], [0.25, 0.045], [0.25, 0.1], [-0.05, 0.104], [-0.08, 0.085]], 0.044, BLK);
  g.profile([[-0.035, 0.035], [0.022, 0.035], [0.006, -0.085], [-0.05, -0.08]], 0.034, DRK, 0.007);
  g.profile([[0.03, 0.03], [0.085, 0.03], [0.075, -0.004], [0.035, -0.004]], 0.008, DRK, 0.001);
  g.profile([[0.1, 0.03], [0.17, 0.03], [0.178, -0.085], [0.112, -0.09]], 0.026, STL, 0.003);
  g.profile([[0.25, 0.042], [0.54, 0.052], [0.54, 0.094], [0.25, 0.1]], 0.046, "#5b5f49", 0.008);
  g.cyl(0.011, 0.011, 0.3, STL, 0, 0.076, -0.68, Math.PI / 2, 0, 0, 10); g.cyl(0.017, 0.017, 0.09, DRK, 0, 0.076, -0.86, Math.PI / 2, 0, 0, 10);
  g.profile([[-0.07, 0.1], [-0.3, 0.115], [-0.31, -0.04], [-0.28, -0.045], [-0.2, 0.02], [-0.07, 0.045]], 0.038, "#5b5f49", 0.008); g.box(0.04, 0.15, 0.01, DRK, 0, 0.038, 0.312);
  return { g, muzzle: new THREE.Vector3(0, 0.076, -0.91), fore: new THREE.Vector3(0, 0.032, -0.39), mag: new THREE.Vector3(0, -0.05, -0.14), length: 1.22, hold: "under", rail: [0.103, -0.06] };
}
function bolt(stock: string, barrel: number, heavy: boolean): Bare {
  const g = new Geo(), r = heavy ? 0.015 : 0.011, end = -0.36 - barrel;
  g.profile([[0.42, 0.05], [0.42, 0.075], [-0.02, 0.08], [-0.1, 0.06], [-0.31, 0.085], [-0.32, -0.045], [-0.28, -0.05], [-0.12, 0.0], [-0.055, -0.07], [-0.01, -0.065], [0.02, 0.022], [0.2, 0.015], [0.4, 0.03]], 0.044, stock, 0.009);
  g.box(0.042, 0.125, 0.014, DRK, 0, 0.02, 0.325); g.cyl(0.019, 0.019, 0.26, BLK, 0, 0.09, -0.07, Math.PI / 2, 0, 0, 14);
  g.cyl(r, r * 1.2, barrel + 0.16, STL, 0, 0.09, -0.2 - (barrel + 0.16) / 2, Math.PI / 2, 0, 0, 12);
  if (heavy) { g.box(0.05, 0.03, 0.06, DRK, 0, 0.09, end - 0.02); g.box(0.03, 0.06, 0.09, BLK, 0, 0.0, -0.13); }
  g.cyl(0.006, 0.006, 0.055, STL, 0.042, 0.082, 0.02, 0, 0, 1.2, 8); g.cyl(0.011, 0.011, 0.018, DRK, 0.068, 0.073, 0.02, 0, 0, 1.2, 10);
  g.profile([[0.0, 0.024], [0.055, 0.024], [0.05, -0.008], [0.006, -0.008]], 0.008, DRK, 0.001);
  return { g, muzzle: new THREE.Vector3(0, 0.09, end - (heavy ? 0.06 : 0.01)), fore: new THREE.Vector3(0, 0.018, -0.31), mag: new THREE.Vector3(0, 0.0, -0.12), length: 0.7 + barrel, hold: "under", rail: [0.107, -0.06] };
}

/** Height of each sight's glass above the rail. */
const RISE: Record<SightId, number> = { iron: 0.034, reddot: 0.042, holo: 0.038, x2: 0.045, x4: 0.045, x6: 0.05, x8: 0.054 };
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
    const [len, r] = id === "x4" ? [0.2, 0.0165] : id === "x6" ? [0.25, 0.0185] : [0.3, 0.0205];
    g.cyl(r, r, len * 0.7, BLK, 0, y, z, Math.PI / 2, 0, 0, 16);
    // objective bell, eyepiece with its rubber lip, turrets, zoom ring, two clamps
    g.cyl(r, r * 1.5, len * 0.2, BLK, 0, y, z - len * 0.42, Math.PI / 2, 0, 0, 18); ring(g, r * 1.36, r * 1.5, len * 0.14, BLK, y, z - len * 0.58, 18); g.cyl(r * 1.38, r * 1.38, 0.004, LENS, 0, y, z - len * 0.56, Math.PI / 2, 0, 0, 18);
    g.cyl(r * 1.3, r, len * 0.12, BLK, 0, y, z + len * 0.4, Math.PI / 2, 0, 0, 18); ring(g, r * 1.1, r * 1.3, len * 0.12, DRK, y, z + len * 0.5, 18); g.cyl(r * 1.12, r * 1.12, 0.004, LENS, 0, y, z + len * 0.5, Math.PI / 2, 0, 0, 18);
    g.cyl(0.0095, 0.0095, 0.024, DRK, 0, y + r + 0.007, z, 0, 0, 0, 12); g.cyl(0.0095, 0.0095, 0.024, DRK, r + 0.007, y, z, 0, 0, Math.PI / 2, 12); g.cyl(r * 1.12, r * 1.12, 0.014, STL, 0, y, z + len * 0.27, Math.PI / 2, 0, 0, 16);
    for (const s of [-1, 1]) { ring(g, r, r * 1.22, 0.016, DRK, y, z + s * len * 0.19, 16); g.box(0.018, RISE[id] - r * 0.6, 0.016, DRK, 0, rail + (RISE[id] - r * 0.6) / 2, z + s * len * 0.19); }
  }
}

const bare = (): Record<GunId, () => Bare> => ({ rifle, ak, smg, pdw, shotgun, auto12, pistol, magnum, lmg, dmr, scout: () => bolt(WOOD, 0.42, false), sniper: () => bolt("#4b5239", 0.6, true) });
const cache = new Map<string, GunModel>();
/** A gun with one of its sights on the rail. */
export function gunWith(id: GunId, sight: SightId): GunModel {
  const key = `${id}:${sight}`, hit = cache.get(key);
  if (hit) return hit;
  const { g, rail: [y, z], iron, front, ...rest } = bare()[id]();
  mount(g, sight, y, z, front);
  const made = { ...rest, geo: g.build(), eye: new THREE.Vector3(0, sight === "iron" && iron ? iron : y + RISE[sight], z) };
  cache.set(key, made);
  return made;
}
let all: Record<GunId, GunModel> | null = null;
/** Every gun the way it lies on the ground. */
export const guns = () => (all ??= Object.fromEntries((Object.keys(bare()) as GunId[]).map((k) => [k, gunWith(k, WEAPONS[k].sight)])) as Record<GunId, GunModel>);
export const gunMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.45, envMapIntensity: 1.2 });

/** Pickups that are not guns. */
export function itemGeo(kind: string): THREE.BufferGeometry {
  const g = new Geo();
  if (kind === "medkit") {
    g.soft(0.36, 0.15, 0.25, "#5d6a42", 0, 0.075, 0, 0, 0, 0, 0.12); g.box(0.365, 0.012, 0.255, "#3f492c", 0, 0.085, 0);
    g.box(0.03, 0.006, 0.12, "#eeeadb", 0, 0.153, 0); g.box(0.12, 0.006, 0.03, "#eeeadb", 0, 0.153, 0); g.box(0.1, 0.02, 0.02, DRK, 0, 0.09, 0.14);
  } else if (kind === "vest1" || kind === "vest2") {
    const c = kind === "vest1" ? "#77724f" : "#3a4238";
    g.soft(0.46, 0.09, 0.5, c, 0, 0.06, 0, 0, 0, 0, 0.25); g.soft(0.36, 0.05, 0.32, "#2c2f28", 0, 0.1, 0.02, 0, 0, 0, 0.2);
    for (const x of [-0.12, 0, 0.12]) g.soft(0.1, 0.06, 0.14, c, x, 0.125, 0.12, 0, 0, 0, 0.25);
    for (const x of [-0.15, 0.15]) g.box(0.07, 0.03, 0.16, c, x, 0.07, -0.3);
    if (kind === "vest2") g.soft(0.3, 0.05, 0.12, "#4d5748", 0, 0.13, -0.08, 0, 0, 0, 0.2);
  } else if (kind === "helmet1" || kind === "helmet2") {
    const c = kind === "helmet1" ? "#6f6b4a" : "#39423a";
    g.add(new THREE.SphereGeometry(0.15, 18, 9, 0, Math.PI * 2, 0, Math.PI * 0.54), c, 0, 0.05, 0, 0, 0, 0, new THREE.Vector3(1, 0.98, 1.16));
    g.add(new THREE.TorusGeometry(0.15, 0.01, 5, 22), "#2c2f28", 0, 0.036, 0, Math.PI / 2, 0, 0, new THREE.Vector3(1, 1.16, 1));
    g.soft(0.05, 0.05, 0.03, "#23251f", 0, 0.15, -0.16, -0.4, 0, 0, 0.3);
    if (kind === "helmet2") { for (const x of [-1, 1]) g.soft(0.03, 0.09, 0.13, "#2f362f", x * 0.148, 0.075, 0.01, 0, 0, 0, 0.35); g.soft(0.13, 0.05, 0.03, "#4d5748", 0, 0.13, 0.155, 0.3, 0, 0, 0.3); }
  } else {
    const c = kind === "ammo556" ? "#58633a" : kind === "ammo762" ? "#4a5560" : kind === "ammo9" ? "#7a6a45" : "#7c3a2a", t = kind === "ammo556" || kind === "ammo762" ? "#b6893c" : kind === "ammo9" ? "#c79a4a" : "#c0392b";
    g.soft(0.24, 0.13, 0.15, c, 0, 0.065, 0, 0, 0, 0, 0.08); g.box(0.246, 0.02, 0.156, "#33372a", 0, 0.12, 0);
    for (let i = 0; i < 5; i++) { const r = kind === "shells" ? 0.012 : kind === "ammo762" ? 0.009 : 0.007; g.cyl(r, r, 0.06, t, -0.07 + i * 0.035, 0.15, 0.0, 0, 0, 0, 8); if (kind !== "shells") g.cyl(0.002, r, 0.018, "#8b4a28", -0.07 + i * 0.035, 0.189, 0, 0, 0, 0, 8); }
  }
  return g.build();
}
