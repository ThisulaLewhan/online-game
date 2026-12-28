import * as THREE from "three";
import { mateColor } from "@/lib/mates";

const made = new Map<string, THREE.CanvasTexture>();
/** A round badge with a number and a tip that points down. Drawn once for each number, red for somebody who is down. */
export function mateBadge(n: number, down: boolean): THREE.CanvasTexture {
  const key = `${n}${down}`; let t = made.get(key);
  if (!t) {
    const cv = document.createElement("canvas"); cv.width = 64; cv.height = 80;
    const c = cv.getContext("2d")!;
    c.beginPath(); c.moveTo(32, 76); c.arc(32, 32, 27, Math.PI * 0.72, Math.PI * 0.28); c.closePath();
    c.fillStyle = down ? "#ff6a4a" : mateColor(n); c.fill(); c.lineWidth = 5; c.strokeStyle = "#14170f"; c.stroke();
    c.font = "700 38px sans-serif"; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#14170f"; c.fillText(String(n), 32, 34);
    t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; made.set(key, t);
  }
  return t;
}
