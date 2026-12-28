import type { GameMap } from "./map";
import type { World } from "./physics";

/** Metres from one cell to the next, and how wide somebody who walks there is. */
const CELL = 0.5, WIDE = 0.36, FAR = 1e9;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DZ = [0, 0, 1, -1, 1, -1, 1, -1];

/**
 * The ground of the zombie waves as a grid that knows, from every place, the shortest way to the nearest of some people. It is
 * worked out once for everybody instead of searching a way for every single one of the dead.
 */
export class Flow {
  readonly nx: number; readonly nz: number;
  private x0: number; private z0: number;
  /** height somebody stands at in a cell, or NaN where there is no room */
  readonly y: Float32Array;
  /** which gate stands on a cell, counted from 1 */
  private gate: Uint8Array;
  /** steps to the nearest target (5 along a row, 7 across), and which target that is */
  readonly cost: Int32Array; readonly who: Uint8Array;
  private open: boolean[];
  private ring: number[][] = Array.from({ length: 8 }, () => []);

  constructor(world: World) {
    const map: GameMap = world.map, areas = map.waves!.areas, gates = map.waves!.gates;
    this.x0 = Math.min(...areas.map((a) => a[0])); this.z0 = Math.min(...areas.map((a) => a[1]));
    this.nx = Math.round((Math.max(...areas.map((a) => a[2])) - this.x0) / CELL) + 1; this.nz = Math.round((Math.max(...areas.map((a) => a[3])) - this.z0) / CELL) + 1;
    const n = this.nx * this.nz, w = world.fork();
    this.y = new Float32Array(n).fill(NaN); this.gate = new Uint8Array(n); this.cost = new Int32Array(n).fill(FAR); this.who = new Uint8Array(n);
    this.open = gates.map(() => false);
    for (const g of gates) w.setDoor(g.door, 2);
    for (let iz = 0; iz < this.nz; iz++) for (let ix = 0; ix < this.nx; ix++) {
      const x = this.x0 + ix * CELL, z = this.z0 + iz * CELL, i = iz * this.nx + ix, y = w.groundAt(x, z, map.height(x, z) + 0.5, 0.1);
      if (w.clear(x, z, WIDE, y + 0.46, y + 1.6)) this.y[i] = y;
      gates.forEach((g, k) => { const d = map.doors[g.door], dx = x - d.x, dz = z - d.z, c = Math.cos(d.yaw), s = Math.sin(d.yaw); if (Math.abs(dx * c - dz * s) < d.w / 2 + 0.3 && Math.abs(dx * s + dz * c) < 0.5) this.gate[i] = k + 1; });
    }
  }
  setOpen(gate: number) { this.open[gate] = true; }
  private at(x: number, z: number) { const ix = Math.round((x - this.x0) / CELL), iz = Math.round((z - this.z0) / CELL); return ix < 0 || iz < 0 || ix >= this.nx || iz >= this.nz ? -1 : iz * this.nx + ix; }
  private free(i: number) { return this.y[i] === this.y[i] && (!this.gate[i] || this.open[this.gate[i] - 1]); }
  /** The nearest cell with room to stand, up to 2.5 m away, or -1. */
  cell(x: number, z: number) {
    const c = this.at(x, z); if (c >= 0 && this.free(c)) return c;
    let best = -1, near = 2.5;
    for (let j = -5; j <= 5; j++) for (let k = -5; k <= 5; k++) { const i = this.at(x + j * CELL, z + k * CELL); if (i < 0 || !this.free(i)) continue; const [cx, cz] = this.place(i), d = Math.hypot(cx - x, cz - z); if (d < near) { near = d; best = i; } }
    return best;
  }
  place(i: number): [number, number] { return [this.x0 + (i % this.nx) * CELL, this.z0 + Math.floor(i / this.nx) * CELL]; }

  /** Works out all ways to these people anew. */
  aim(people: readonly { x: number; z: number }[]) {
    const { cost, who, ring, nx, nz } = this; cost.fill(FAR);
    let todo = 0;
    people.forEach((p, k) => { const i = this.cell(p.x, p.z); if (i >= 0 && cost[i]) { cost[i] = 0; who[i] = k; ring[0].push(i); todo++; } });
    // Costs only grow by 5 or 7, so eight lists taken in turns keep them in order.
    for (let d = 0; todo; d++) {
      const list = ring[d % 8]; ring[d % 8] = [];
      todo -= list.length;
      for (const i of list) {
        if (cost[i] !== d) continue;
        const ix = i % nx, iz = (i - ix) / nx;
        for (let k = 0; k < 8; k++) {
          const jx = ix + DX[k], jz = iz + DZ[k]; if (jx < 0 || jz < 0 || jx >= nx || jz >= nz) continue;
          const j = jz * nx + jx, c = d + (k < 4 ? 5 : 7);
          if (cost[j] <= c || !this.free(j) || Math.abs(this.y[j] - this.y[i]) > 0.45) continue;
          // Not across a corner.
          if (k > 3 && (!this.free(iz * nx + jx) || !this.free(jz * nx + ix))) continue;
          cost[j] = c; who[j] = who[i]; ring[c % 8].push(j); todo++;
        }
      }
    }
  }
  /** Metres to walk from here to the nearest of them, or Infinity. */
  far(x: number, z: number) { const i = this.cell(x, z); return i < 0 || this.cost[i] >= FAR ? Infinity : (this.cost[i] / 5) * CELL; }
  /** Which of them that is, or -1. */
  whom(x: number, z: number) { const i = this.cell(x, z); return i < 0 || this.cost[i] >= FAR ? -1 : this.who[i]; }
  /** The next places on the way from here, `n` at most. */
  way(x: number, z: number, n: number) {
    const out: { x: number; y: number; z: number }[] = []; let i = this.cell(x, z);
    if (i < 0 || this.cost[i] >= FAR) return out;
    for (; n > 0; n--) {
      const ix = i % this.nx, iz = (i - ix) / this.nx; let best = i;
      for (let k = 0; k < 8; k++) {
        const jx = ix + DX[k], jz = iz + DZ[k]; if (jx < 0 || jz < 0 || jx >= this.nx || jz >= this.nz) continue;
        const j = jz * this.nx + jx; if (this.cost[j] >= this.cost[best] || (k > 3 && (!this.free(iz * this.nx + jx) || !this.free(jz * this.nx + ix)))) continue; best = j;
      }
      if (best === i) break;
      i = best; const [px, pz] = this.place(i); out.push({ x: px, y: this.y[i], z: pz });
    }
    return out;
  }
}
