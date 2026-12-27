"use client";

import { useEffect, useRef, type PointerEvent, type RefObject } from "react";
import { FLAG, MODES, clamp } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import { session } from "@/game/systems/session";
import { isTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { TEAM_COLORS } from "../screens/MatchSetup";
import { mapImage, mapSea } from "./mapImage";

/** Middle of the full map in metres, and how far it is zoomed in. */
interface Look { x: number; z: number; zoom: number }
/** `span` is how many metres the view covers. The minimap follows the player; the full map goes where `look` says. */
export default function MapView({ size, span, follow, look, className = "" }: { size: number; span: number; follow?: boolean; look?: RefObject<Look>; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const ready = useGame((s) => s.mapReady);
  useEffect(() => {
    if (!ready) return;
    const cv = ref.current!, c = cv.getContext("2d")!, dpr = Math.min(2, window.devicePixelRatio), S = size * dpr;
    cv.width = cv.height = S;
    const map = session.world.map, img = mapImage(map), sea = mapSea(map);
    const { half, span: whole } = map.grid;
    let raf = 0, last = 0;
    const draw = (t: number) => {
      raf = requestAnimationFrame(draw);
      if (t - last < (look ? 15 : isTouch() ? 110 : 60)) return;
      last = t;
      const s = net.state, me = s?.players?.get(net.id);
      if (!s?.zone || !me) return;
      let x = session.cur.x, z = session.cur.z;
      if (!me.alive) { const w = [...s.players.values()].find((p) => p.name === watchName()); if (w) { x = w.x; z = w.z; } }
      const v = look?.current, zoom = v?.zoom ?? 1, cx = follow ? x : v?.x ?? 0, cz = follow ? z : v?.z ?? 0, k = (S / span) * zoom;
      const px = (v: number) => (v - cx) * k + S / 2, pz = (v: number) => (v - cz) * k + S / 2;
      c.fillStyle = sea; c.fillRect(0, 0, S, S);
      c.drawImage(img, px(-half), pz(-half), whole * k, whole * k);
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
        for (const p of map.pois) if (p.name) { c.strokeText(p.name, px(p.x), pz(p.z - p.r * 0.72)); c.fillText(p.name, px(p.x), pz(p.z - p.r * 0.72)); }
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
  }, [size, span, follow, look, ready]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} aria-label="Map" />;
}

const CLOSEST = 8;
/** The whole map: wheel or pinch to zoom, drag to move. */
export function FullMap({ touch }: { touch: boolean }) {
  const span = session.world.map.radius * 2 + 30, size = Math.round(Math.min(window.innerHeight * (touch ? 0.94 : 0.86), window.innerWidth * (touch ? 0.7 : 0.74)));
  const look = useRef<Look>({ x: 0, z: 0, zoom: 1 }), box = useRef<HTMLDivElement>(null), held = useRef(new Map<number, { x: number; y: number }>());
  /** Metres per CSS pixel. */
  const per = () => span / size / look.current.zoom;
  const go = (x: number, z: number, zoom = look.current.zoom) => {
    const lim = (span / 2) * (1 - 1 / zoom);
    look.current = { x: clamp(x, -lim, lim), z: clamp(z, -lim, lim), zoom };
  };
  /** Zooms by a factor and keeps the ground under (`x`, `y`) where it is. Those are pixels from the middle. */
  const zoomBy = (f: number, x = 0, y = 0) => {
    const v = look.current, zoom = clamp(v.zoom * f, 1, CLOSEST), was = per(), now = span / size / zoom;
    go(v.x + x * (was - now), v.z + y * (was - now), zoom);
  };
  const from = (x: number, y: number): [number, number] => { const r = box.current!.getBoundingClientRect(); return [x - r.left - r.width / 2, y - r.top - r.height / 2]; };
  useEffect(() => {
    const el = box.current!, wheel = (e: WheelEvent) => { e.preventDefault(); zoomBy(Math.exp(-clamp(e.deltaMode ? e.deltaY * 40 : e.deltaY, -240, 240) * 0.0022), ...from(e.clientX, e.clientY)); };
    // React listens passively, which would let the page scroll or zoom along.
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  });
  const down = (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); held.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: PointerEvent) => {
    const a = held.current.get(e.pointerId); if (!a) return;
    const other = [...held.current].find(([id]) => id !== e.pointerId)?.[1], v = look.current, dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (other) {
      const was = Math.hypot(a.x - other.x, a.y - other.y), now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      go(v.x - (dx / 2) * per(), v.z - (dy / 2) * per());
      if (was > 8) zoomBy(now / was, ...from((e.clientX + other.x) / 2, (e.clientY + other.y) / 2));
    } else go(v.x - dx * per(), v.z - dy * per());
    held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: PointerEvent) => held.current.delete(e.pointerId);
  const close = () => useGame.getState().set({ mapOpen: false });
  const button = "flex h-12 items-center justify-center border border-line bg-steel px-3 font-display text-lg font-semibold hover:bg-line active:bg-ember active:text-ink";
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center gap-4 bg-ink/70 touch:gap-3" data-testid="full-map">
      <div ref={box} className="cursor-grab touch-none select-none overflow-hidden border-2 border-ink active:cursor-grabbing" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><MapView size={size} span={span} look={look} /></div>
      <div className="flex w-40 flex-col gap-2 [text-shadow:none] touch:w-28">
        <div className="grid grid-cols-2 gap-2">
          <button type="button" aria-label="Zoom in" className={`${button} text-3xl`} onClick={() => zoomBy(1.6)}>+</button>
          <button type="button" aria-label="Zoom out" className={`${button} text-3xl`} onClick={() => zoomBy(1 / 1.6)}>{"\u2212"}</button>
        </div>
        <button type="button" className={button} onClick={() => go(session.cur.x, session.cur.z, Math.max(look.current.zoom, 3.2))}>Find me</button>
        <button type="button" className={button} onClick={() => go(0, 0, 1)}>Whole map</button>
        <button type="button" className={button} onClick={close}>Close</button>
        <p className="mt-2 text-base leading-snug text-ash">{touch ? "Drag to move, pinch to zoom." : "Drag to move, wheel to zoom. M closes. W A S D still walks."}</p>
      </div>
    </div>
  );
}
const watchName = () => useGame.getState().hud.watching;
