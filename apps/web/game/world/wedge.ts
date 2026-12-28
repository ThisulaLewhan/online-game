import * as THREE from "three";

const d = new THREE.Vector3();

/** The part of the land that can be on screen, seen from above: a wedge that opens from the camera. What stands outside need not be sent to the graphics card. */
export class Wedge {
  private x = 0; private z = 0; private fx = 0; private fz = -1; private cos = -1; private sin = 0; private all = true;
  /** `spare` (radians) keeps things to the sides, for as far as the view may turn before the next look. */
  aim(cam: THREE.PerspectiveCamera, spare: number) {
    cam.getWorldDirection(d);
    const flat = Math.hypot(d.x, d.z), up = Math.tan((cam.fov * Math.PI) / 360), ahead = flat - Math.abs(d.y) * up;
    this.x = cam.position.x; this.z = cam.position.z;
    // Looking steeply up or down, the corners of the screen reach all the way round.
    const half = ahead > 0.05 ? Math.atan2(up * cam.aspect, ahead) + spare : Math.PI;
    this.all = half > 2.8;
    if (this.all) return;
    this.fx = d.x / flat; this.fz = d.z / flat; this.cos = Math.cos(half); this.sin = Math.sin(half);
  }
  /** Whether something this large (radius in metres) may be on screen. */
  sees(x: number, z: number, r: number) {
    const dx = x - this.x, dz = z - this.z;
    return this.all || Math.abs(dx * this.fz - dz * this.fx) * this.cos - (dx * this.fx + dz * this.fz) * this.sin <= r;
  }
}
