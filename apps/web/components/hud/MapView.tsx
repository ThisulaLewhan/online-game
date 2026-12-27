"use client";

import { useEffect, useRef } from "react";
import { FLAG, MAP_HALF, MAP_SIZE, MODES, clamp } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import { session } from "@/game/systems/session";
import { isTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { TEAM_COLORS } from "../screens/MatchSetup";
import { mapImage, mapSea } from "./mapImage";

/** `span` is how many metres the view covers. The minimap follows the player; the full map is fixed. */
export default function MapView({ size, span, follow, className = "" }: { size: number; span: number; follow?: boolean; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ready = useGame((s) => s.mapReady);
  useEffect(() => {
    if (!ready) return;
    const cv = ref.current!, c = cv.getContext("2d")!, dpr = Math.min(2, window.devicePixelRatio), S = size * dpr;
    cv.width = cv.height = S;
    const map = session.world.map, img = mapImage(map), sea = mapSea(map);
    let raf = 0, last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < (isTouch() ? 110 : 60)) return;
      last = t;
      const s = net.state, me = s?.players?.get(net.id);
      if (!s?.zone || !me) return;
      let x = session.cur.x, z = session.cur.z;
      if (!me.alive) { const w = [...s.players.values()].find((p) => p.name === watchName()); if (w) { x = w.x; z = w.z; } }
      const cx = follow ? x : 0, cz = follow ? z : 0, k = S / span;
      const px = (v: number) => (v - cx) * k + S / 2, pz = (v: number) => (v - cz) * k + S / 2;
      c.fillStyle = sea; c.fillRect(0, 0, S, S);
      c.drawImage(img, px(-MAP_HALF), pz(-MAP_HALF), MAP_SIZE * k, MAP_SIZE * k);
      const q = s.zone;
      // everything outside the zone is tinted
      c.save(); c.beginPath(); c.rect(0, 0, S, S); c.arc(px(q.x), pz(q.z), Math.max(0, q.r * k), 0, Math.PI * 2, true);
      c.fillStyle = "rgba(28,74,150,0.42)"; c.fill("evenodd"); c.restore();
      c.lineWidth = 2.6 * dpr; c.strokeStyle = "#58b4ff"; c.beginPath(); c.arc(px(q.x), pz(q.z), q.r * k, 0, 7); c.stroke();
      if (q.nr < q.r - 0.5) {
        c.strokeStyle = "#fff"; c.lineWidth = 1.6 * dpr; c.beginPath(); c.arc(px(q.nx), pz(q.nz), Math.max(1, q.nr * k), 0, 7); c.stroke();
        // shortest way in
        const dx = q.nx - x, dz = q.nz - z, d = Math.hypot(dx, dz);
        if (d > q.nr) { c.setLineDash([4 * dpr, 4 * dpr]); c.lineWidth = 1.2 * dpr; c.beginPath(); c.moveTo(px(x), pz(z)); c.lineTo(px(x + (dx / d) * (d - q.nr)), pz(z + (dz / d) * (d - q.nr))); c.stroke(); c.setLineDash([]); }
      }
      const h = s.hold;
      if (h?.r > 0) {
        const col = h.fight ? "#fff" : h.team >= 0 ? TEAM_COLORS[h.team] : "#e9e6da";
        // Off the edge of the small map it stays on the rim, so there is always a direction to go.
        const lim = S / 2 - 9 * dpr, hx = clamp(px(h.x), S / 2 - lim, S / 2 + lim), hz = clamp(pz(h.z), S / 2 - lim, S / 2 + lim);
        c.beginPath(); c.arc(px(h.x), pz(h.z), h.r * k, 0, 7); c.globalAlpha = 0.45; c.fillStyle = col; c.fill(); c.globalAlpha = 1; c.lineWidth = 2 * dpr; c.strokeStyle = col; c.stroke();
        c.beginPath(); c.moveTo(hx, hz - 6 * dpr); c.lineTo(hx + 6 * dpr, hz); c.lineTo(hx, hz + 6 * dpr); c.lineTo(hx - 6 * dpr, hz); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 1.5 * dpr; c.strokeStyle = "#14170f"; c.stroke();
      }
      if (!follow) {
        c.textAlign = "center"; c.font = `600 ${17 * dpr}px ${getComputedStyle(document.body).getPropertyValue("--f-display") || "sans-serif"}`; c.lineWidth = 4 * dpr; c.strokeStyle = "rgba(20,23,15,0.8)"; c.fillStyle = "#f1eee2";
        for (const p of map.pois) { c.strokeText(p.name, px(p.x), pz(p.z - p.r * 0.72)); c.fillText(p.name, px(p.x), pz(p.z - p.r * 0.72)); }
      }
      // vehicles that still run
      for (const v of s.vehicles.values()) if (!v.wreck) {
        const w = (follow ? 2.6 : 3) * dpr; c.save(); c.translate(px(v.x), pz(v.z)); c.rotate(-v.yaw);
        c.fillStyle = "#f3d27a"; c.strokeStyle = "#14170f"; c.lineWidth = dpr; c.fillRect(-w * 0.75, -w * 1.5, w * 1.5, w * 3); c.strokeRect(-w * 0.75, -w * 1.5, w * 1.5, w * 3); c.restore();
      }
      if (MODES[s.mode].teams) for (const p of s.players.values()) if (p.team === me.team && p.id !== me.id && p.alive) {
        const X = px(p.x), Z = pz(p.z), down = p.flags & FLAG.DOWN;
        c.fillStyle = down ? "#ff6a4a" : "#a9d06a"; c.beginPath(); c.arc(X, Z, (down ? 5.5 : 3.5) * dpr, 0, 7); c.fill();
        if (down) { const q = 3 * dpr; c.strokeStyle = "#fff"; c.lineWidth = 1.8 * dpr; c.beginPath(); c.moveTo(X - q, Z); c.lineTo(X + q, Z); c.moveTo(X, Z - q); c.lineTo(X, Z + q); c.stroke(); }
      }
      c.save(); c.translate(px(x), pz(z)); c.rotate(-input.yaw);
      const r = (follow ? 7 : 9) * dpr;
      c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.72, r * 0.8); c.lineTo(0, r * 0.4); c.lineTo(-r * 0.72, r * 0.8); c.closePath();
      c.fillStyle = "#fff"; c.strokeStyle = "#14170f"; c.lineWidth = 1.5 * dpr; c.fill(); c.stroke(); c.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, span, follow, ready]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} aria-label="Map" />;
}
const watchName = () => useGame.getState().hud.watching;
