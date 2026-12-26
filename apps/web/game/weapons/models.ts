import * as THREE from "three";
import type { WeaponId } from "@dropzone/shared";
import { Geo } from "../world/geo";

/** Barrel points along -z, right hand sits at the origin. */
export interface GunModel { geo: THREE.BufferGeometry; muzzle: THREE.Vector3; fore: THREE.Vector3; mag: THREE.Vector3; length: number }

const BLK = "#25272a", DRK = "#17181a", STL = "#4a4d50", POLY = "#34372f", TAN = "#8b7a5a", WOOD = "#6b4526";

function rifle(): GunModel {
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
  // optic
  g.box(0.03, 0.02, 0.07, DRK, 0, 0.125, -0.06);
  g.cyl(0.021, 0.021, 0.085, BLK, 0, 0.155, -0.06, Math.PI / 2, 0, 0, 14); g.cyl(0.017, 0.017, 0.088, "#5a2f22", 0, 0.155, -0.06, Math.PI / 2, 0, 0, 14);
  g.box(0.012, 0.014, 0.05, STL, 0.026, 0.085, -0.1);
  return { geo: g.build(), muzzle: new THREE.Vector3(0, 0.077, -0.74), fore: new THREE.Vector3(0, 0.035, -0.37), mag: new THREE.Vector3(0, -0.09, -0.15), length: 1.05 };
}
function smg(): GunModel {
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
  g.box(0.03, 0.03, 0.045, BLK, 0, 0.125, -0.05); g.box(0.022, 0.02, 0.047, "#33434d", 0, 0.128, -0.05);
  return { geo: g.build(), muzzle: new THREE.Vector3(0, 0.07, -0.41), fore: new THREE.Vector3(0, -0.01, -0.205), mag: new THREE.Vector3(0, -0.08, -0.13), length: 0.7 };
}
function shotgun(): GunModel {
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
  return { geo: g.build(), muzzle: new THREE.Vector3(0, 0.085, -0.74), fore: new THREE.Vector3(0, 0.025, -0.36), mag: new THREE.Vector3(0, 0.02, -0.12), length: 1.05 };
}
function pistol(): GunModel {
  const g = new Geo();
  g.profile([[-0.045, 0.045], [0.15, 0.045], [0.155, 0.055], [0.155, 0.078], [-0.045, 0.08]], 0.027, STL, 0.004);
  g.profile([[-0.04, 0.045], [0.13, 0.045], [0.125, 0.028], [0.05, 0.026], [0.025, 0.02], [0.012, -0.08], [-0.05, -0.075], [-0.028, 0.02]], 0.026, BLK, 0.005);
  g.profile([[0.025, 0.026], [0.07, 0.026], [0.062, -0.002], [0.03, -0.002]], 0.007, DRK, 0.001);
  for (let i = 0; i < 5; i++) for (const s of [-1, 1]) g.box(0.003, 0.024, 0.004, DRK, s * 0.0135, 0.062, 0.032 - i * 0.008);
  g.cyl(0.007, 0.007, 0.02, DRK, 0, 0.064, -0.158, Math.PI / 2, 0, 0, 10);
  g.box(0.004, 0.01, 0.006, DRK, 0, 0.086, -0.145); g.box(0.016, 0.009, 0.008, DRK, 0, 0.085, 0.035);
  return { geo: g.build(), muzzle: new THREE.Vector3(0, 0.064, -0.175), fore: new THREE.Vector3(-0.012, -0.03, -0.012), mag: new THREE.Vector3(0, -0.1, 0.02), length: 0.22 };
}

let cache: Record<Exclude<WeaponId, "fists">, GunModel> | null = null;
export const guns = () => (cache ??= { rifle: rifle(), smg: smg(), shotgun: shotgun(), pistol: pistol() });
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
  } else {
    const c = kind === "ammo556" ? "#58633a" : kind === "ammo9" ? "#7a6a45" : "#7c3a2a", t = kind === "ammo556" ? "#b6893c" : kind === "ammo9" ? "#c79a4a" : "#c0392b";
    g.soft(0.24, 0.13, 0.15, c, 0, 0.065, 0, 0, 0, 0, 0.08); g.box(0.246, 0.02, 0.156, "#33372a", 0, 0.12, 0);
    for (let i = 0; i < 5; i++) { const r = kind === "shells" ? 0.012 : 0.007; g.cyl(r, r, 0.06, t, -0.07 + i * 0.035, 0.15, 0.0, 0, 0, 0, 8); if (kind !== "shells") g.cyl(0.002, r, 0.018, "#8b4a28", -0.07 + i * 0.035, 0.189, 0, 0, 0, 0, 8); }
  }
  return g.build();
}
