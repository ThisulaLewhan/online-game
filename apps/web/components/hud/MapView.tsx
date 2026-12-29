"use client";

import { useEffect, useRef, type PointerEvent, type RefObject } from "react";
import { DOOR, PERKS, WEAPONS, type PerkId, FLAG, MODE, clamp, flightAt, rulesOf } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import { session } from "@/game/systems/session";
import { isTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { mateColor } from "@/lib/mates";
import { numberOf, setPin } from "@/game/systems/pins";
import { holderOf, roster } from "@/lib/sides";
import { placeLabels, type Named } from "@/lib/mapLabels";
import { SEA, mapImage } from "./mapImage";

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
    const map = session.world.map, sizes = mapImage(map);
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
      c.fillStyle = SEA; c.fillRect(0, 0, S, S);
      // the smallest picture that still has a pixel for every pixel shown
      let img = sizes[0]; for (const i of sizes) if (i.width >= whole * k) img = i;
      c.drawImage(img, px(-half), pz(-half), whole * k, whole * k);
      // a square is 100 m, or 250 m on the large map seen as a whole
      const sq = !follow && whole > 1000 && zoom < 2.5 ? 250 : 100;
      c.strokeStyle = "rgba(240,236,220,0.16)"; c.lineWidth = dpr; c.beginPath();
      for (let g = Math.ceil((cx - S / 2 / k) / sq) * sq; g < cx + S / 2 / k; g += sq) { c.moveTo(px(g), 0); c.lineTo(px(g), S); }
      for (let g = Math.ceil((cz - S / 2 / k) / sq) * sq; g < cz + S / 2 / k; g += sq) { c.moveTo(0, pz(g)); c.lineTo(S, pz(g)); }
      c.stroke();
      const q = s.zone;
      // everything outside the zone is tinted; an arena has none
      if (rulesOf(s).royale) {
      c.save(); c.beginPath(); c.rect(0, 0, S, S); c.arc(px(q.x), pz(q.z), Math.max(0, q.r * k), 0, Math.PI * 2, true);
      c.fillStyle = "rgba(28,74,150,0.42)"; c.fill("evenodd"); c.restore();
      c.lineWidth = 2.6 * dpr; c.strokeStyle = "#58b4ff"; c.beginPath(); c.arc(px(q.x), pz(q.z), q.r * k, 0, 7); c.stroke();
      if (q.nr < q.r - 0.5) {
        c.strokeStyle = "#fff"; c.lineWidth = 1.6 * dpr; c.beginPath(); c.arc(px(q.nx), pz(q.nz), Math.max(1, q.nr * k), 0, 7); c.stroke();
        // shortest way in
        const dx = q.nx - x, dz = q.nz - z, d = Math.hypot(dx, dz);
        if (d > q.nr) { c.setLineDash([4 * dpr, 4 * dpr]); c.lineWidth = 1.2 * dpr; c.beginPath(); c.moveTo(px(x), pz(z)); c.lineTo(px(x + (dx / d) * (d - q.nr)), pz(z + (dz / d) * (d - q.nr))); c.stroke(); c.setLineDash([]); }
      }
      }
      const h = s.hold;
      if (h?.r > 0) {
        const col = h.fight ? "#fff" : holderOf(roster(s), h.team, net.id)?.color ?? "#e9e6da";
        // Off the edge of the small map it stays on the rim, so there is always a direction to go.
        const lim = S / 2 - 9 * dpr, hx = clamp(px(h.x), S / 2 - lim, S / 2 + lim), hz = clamp(pz(h.z), S / 2 - lim, S / 2 + lim);
        c.beginPath(); c.arc(px(h.x), pz(h.z), h.r * k, 0, 7); c.globalAlpha = 0.45; c.fillStyle = col; c.fill(); c.globalAlpha = 1; c.lineWidth = 2 * dpr; c.strokeStyle = col; c.stroke();
        c.beginPath(); c.moveTo(hx, hz - 6 * dpr); c.lineTo(hx + 6 * dpr, hz); c.lineTo(hx, hz + 6 * dpr); c.lineTo(hx - 6 * dpr, hz); c.closePath(); c.fillStyle = col; c.fill(); c.lineWidth = 1.5 * dpr; c.strokeStyle = "#14170f"; c.stroke();
      }
      // The hospital: gates that are shut, machines, and where the crate stands.
      const site = map.waves;
      if (site && s.wave) {
        const spot = (x: number, z: number, col: string, r: number) => { c.fillStyle = "#14170f"; c.fillRect(px(x) - (r + 1) * dpr, pz(z) - (r + 1) * dpr, (r + 1) * 2 * dpr, (r + 1) * 2 * dpr); c.fillStyle = col; c.fillRect(px(x) - r * dpr, pz(z) - r * dpr, r * 2 * dpr, r * 2 * dpr); }, r = follow ? 2.5 : 5;
        const word = (t: string, x: number, z: number) => { if (follow) return; c.textAlign = "center"; c.font = `600 ${13 * dpr}px ${getComputedStyle(document.body).getPropertyValue("--f-display") || "sans-serif"}`; c.lineWidth = 3 * dpr; c.strokeStyle = "rgba(20,23,15,0.85)"; c.fillStyle = "#f1eee2"; c.strokeText(t, px(x), pz(z) + 18 * dpr); c.fillText(t, px(x), pz(z) + 18 * dpr); };
        for (const g of site.gates) if (session.world.doors[g.door] !== DOOR.GONE) { const d = map.doors[g.door]; spot(d.x, d.z, "#d9813a", r); word(`Gate ${g.price}`, d.x, d.z); }
        for (const q of site.stations) {
          if (q.k === "perk") { spot(q.x, q.z, "#8fe3ea", r); word(PERKS[q.what as PerkId].name, q.x, q.z); }
          else if (q.k === "bench" || (q.k === "power" && !s.wave.power)) { spot(q.x, q.z, "#ffb35c", r); word(q.k === "bench" ? "Workbench" : "Main switch", q.x, q.z); }
          else if (q.k === "gun" && !follow && zoom > 1.6) { spot(q.x, q.z, "#c8c4b2", 3); word(WEAPONS[q.what as "rifle"].name, q.x, q.z); }
          else if (q.k === "crate" && Number(q.what) === s.wave.crate) { spot(q.x, q.z, "#ffe08a", r + 1); word("Supply crate", q.x, q.z); }
        }
      }
      // The big and the special places first, then the rest as far as there is room. The small map only names what is special.
      const phone = isTouch(), f1 = (follow ? (phone ? 9 : 12) : phone ? 12 : 16) * dpr, f2 = (follow ? f1 / dpr : phone ? 10.5 : 13) * dpr, near = zoom > 1.9 || whole < 1000;
      const names: Named[] = [];
      const put = (text: string, p: { x: number; z: number; r: number }, size: number, tone: Named["tone"], must = false) => {
        const at = { x: px(p.x), y: pz(p.z), r: p.r * k };
        if (!follow || (at.x > 0 && at.x < S && at.y > 0 && at.y < S)) names.push({ text, ...at, size, tone, must });
      };
      s.towers?.forEach((t) => put("Recall", { x: t.x, z: t.z, r: 0 }, f2, "recall", true));
      for (const p of map.pois) if (p.big && p.name) put(p.name, p, f1, "big", !follow);
      for (const p of map.sites) if (SPECIAL[p.kind] && (follow || near)) put(SPECIAL[p.kind], p, f2, "site");
      if (!follow) {
        for (const p of map.pois) if (!p.big && p.name) put(p.name, p, phone ? f2 : f1 * 0.94, "town");
        if (near) for (const p of map.sites) if (SIGHTS[p.kind]) put(SIGHTS[p.kind], p, f2, "site");
      }
      const family = getComputedStyle(document.body).getPropertyValue("--f-display") || "sans-serif", font = (size: number) => { const v = `600 ${size}px ${family}`; if (c.font !== v) c.font = v; };
      c.textAlign = "center"; c.textBaseline = "middle"; c.lineJoin = "round"; c.strokeStyle = "rgba(20,23,15,0.85)";
      for (const l of placeLabels(names, (t, size) => { const id = `${size}|${t}`; let w = widths.get(id); if (w === undefined) { font(size); w = c.measureText(t).width; widths.set(id, w); } return w; }, 4 * dpr)) {
        // On the small map a name stays inside the frame.
        const tx = follow ? clamp(l.tx, l.w / 2 + 3 * dpr, S - l.w / 2 - 3 * dpr) : l.tx, ty = follow ? clamp(l.ty, l.size, S - l.size) : l.ty;
        font(l.size); c.lineWidth = l.size * 0.24; c.fillStyle = l.tone === "recall" ? "#ff8a78" : l.tone === "big" ? "#ffcf5c" : l.tone === "site" ? "#e6d9a8" : "#f1eee2";
        c.strokeText(l.text, tx, ty); c.fillText(l.text, tx, ty);
      }
      c.textBaseline = "alphabetic"; c.lineJoin = "miter";
      // Recall towers look the same whether they were used or not: that shows only at the tower itself.
      s.towers?.forEach((t) => { c.beginPath(); c.arc(px(t.x), pz(t.z), (follow ? 3.2 : 4.5) * dpr, 0, 7); c.fillStyle = "#ff3322"; c.fill(); c.lineWidth = 1.5 * dpr; c.strokeStyle = "#14170f"; c.stroke(); });
      // the plane's line, until it is through
      const f = s.flight, now = session.serverNow();
      if (f?.ms && now < f.from + f.ms) {
        const p = flightAt(f, Math.max(now, f.from)), r = (follow ? 8 : 12) * dpr;
        c.setLineDash([9 * dpr, 6 * dpr]); for (const [w, col] of [[5, "rgba(20,23,15,0.6)"], [2.4, "#f1eee2"]] as const) { c.lineWidth = w * dpr; c.strokeStyle = col; c.beginPath(); c.moveTo(px(p.x), pz(p.z)); c.lineTo(px(f.bx), pz(f.bz)); c.stroke(); } c.setLineDash([]);
        c.save(); c.translate(px(p.x), pz(p.z)); c.rotate(-p.yaw); c.beginPath();
        for (const [i, [a, b]] of PLANE.entries()) c[i ? "lineTo" : "moveTo"](a * r, b * r);
        c.closePath(); c.fillStyle = "#f1eee2"; c.strokeStyle = "#14170f"; c.lineWidth = 1.5 * dpr; c.fill(); c.stroke(); c.restore();
      }
      const pins = useGame.getState().pins;
      for (const id in pins) {
        const own = id === net.id, p = pins[id], no = numberOf(id), col = mateColor(no); if (!own && !s.players.has(id)) continue;
        const X = px(x), Z = pz(z), dx = px(p.x) - X, dz = pz(p.z) - Z;
        // Past the edge of the small map the mark waits on the rim, in the right direction.
        const lim = S / 2 - 8 * dpr, t = follow ? Math.min(1, lim / Math.max(Math.abs(dx), Math.abs(dz), 1)) : 1, mx = X + dx * t, mz = Z + dz * t;
        if (own && me.alive) for (const [w, ink] of [[5, "rgba(20,23,15,0.75)"], [3, col]] as const) {
          c.lineCap = "round"; c.setLineDash([0.1, 7 * dpr]); c.lineWidth = w * dpr; c.strokeStyle = ink; c.beginPath(); c.moveTo(mx, mz); c.lineTo(X, Z); c.stroke(); c.setLineDash([]); c.lineCap = "butt";
        }
        const r = (follow ? (no ? 6 : 5) : 9) * dpr;
        c.beginPath(); c.moveTo(mx, mz); c.lineTo(mx - r * 0.8, mz - r * 1.35); c.arc(mx, mz - r * 1.8, r, Math.PI * 0.8, Math.PI * 0.2); c.closePath();
        c.fillStyle = col; c.fill(); c.lineWidth = 1.5 * dpr; c.strokeStyle = "#14170f"; c.stroke();
        if (no) digit(c, no, mx, mz - r * 1.8, r * 1.5); else { c.beginPath(); c.arc(mx, mz - r * 1.8, r * 0.36, 0, 7); c.fillStyle = "#14170f"; c.fill(); }
        if (!follow && !own) { c.textAlign = "center"; c.font = `600 ${14 * dpr}px sans-serif`; c.lineWidth = 3 * dpr; c.fillStyle = "#f1eee2"; const n = s.players.get(id)!.name; c.strokeText(n, mx, mz + 15 * dpr); c.fillText(n, mx, mz + 15 * dpr); }
      }
      if (rulesOf(s).teams) for (const p of s.players.values()) if (p.team === me.team && p.id !== me.id && p.inMatch && p.alive && !(p.flags & FLAG.PLANE)) {
        // Off the edge of the small map a team mate waits on the rim, smaller, in the right direction.
        const X = px(x), Z = pz(z), dx = px(p.x) - X, dz = pz(p.z) - Z, big = (follow ? 7.5 : 11) * dpr, lim = S / 2 - big - dpr, t = follow ? Math.min(1, lim / Math.max(Math.abs(dx), Math.abs(dz), 1)) : 1;
        const no = numberOf(p.id), down = p.flags & FLAG.DOWN, r = t < 1 ? big * 0.86 : big, mx = X + dx * t, mz = Z + dz * t, yaw = session.sample(p.id)?.yaw ?? p.yaw;
        // where they look, or the way to them from the rim
        const a = t < 1 ? Math.atan2(dz, dx) : -yaw - Math.PI / 2;
        c.fillStyle = down ? "#ff6a4a" : mateColor(no);
        c.beginPath(); c.moveTo(mx + Math.cos(a) * r * 1.6, mz + Math.sin(a) * r * 1.6); c.arc(mx, mz, r, a + 0.7, a - 0.7 + Math.PI * 2); c.closePath(); c.lineWidth = 4 * dpr; c.strokeStyle = "#14170f"; c.stroke(); c.lineWidth = 1.8 * dpr; c.strokeStyle = "#fff"; c.stroke(); c.fill();
        digit(c, no, mx, mz, r * 1.5);
      }
      if (session.cur.mode === MODE.PLANE && me.alive) return;
      c.save(); c.translate(px(x), pz(z)); c.rotate(-input.yaw);
      const r = (follow ? 7 : 9) * dpr, cone = r * 5.5, light = c.createRadialGradient(0, 0, r * 0.6, 0, 0, cone);
      light.addColorStop(0, "rgba(255,255,255,0.4)"); light.addColorStop(1, "rgba(255,255,255,0)"); c.fillStyle = light; c.beginPath(); c.moveTo(0, 0); c.arc(0, 0, cone, -Math.PI / 2 - 0.55, -Math.PI / 2 + 0.55); c.closePath(); c.fill();
      c.beginPath(); c.moveTo(0, -r); c.lineTo(r * 0.72, r * 0.8); c.lineTo(0, r * 0.4); c.lineTo(-r * 0.72, r * 0.8); c.closePath();
      c.fillStyle = "#fff"; c.strokeStyle = "#14170f"; c.lineWidth = 1.5 * dpr; c.fill(); c.stroke(); c.restore();
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [size, span, follow, look, ready]);
  return <canvas ref={ref} style={{ width: size, height: size }} className={className} aria-label="Map" />;
}

/** The number of a team mate, dark on their colour. */
function digit(c: CanvasRenderingContext2D, n: number, x: number, y: number, size: number) {
  c.font = `700 ${size}px sans-serif`; c.textAlign = "center"; c.textBaseline = "middle"; c.fillStyle = "#14170f"; c.fillText(String(n), x, y + size * 0.06); c.textBaseline = "alphabetic";
}
/** Small places with something to discover, as the map calls them. They have names closer in; the special ones on the small map too. */
const SPECIAL: Record<string, string> = { temple: "Old temple", arena: "Amphitheatre", underground: "Bunker", wreck: "Crash site" };
const SIGHTS: Record<string, string> = { cave: "Cave", ruins: "Ruins", stones: "Standing stones" };
/** How wide every name is, by size and text. */
const widths = new Map<string, number>();
/** Outline of the plane on the map, nose up. */
const PLANE: [number, number][] = [[0, -1], [0.14, -0.75], [0.16, -0.25], [1, 0.05], [1, 0.25], [0.16, 0.2], [0.12, 0.7], [0.42, 0.9], [0.42, 1.03], [0, 0.95], [-0.42, 1.03], [-0.42, 0.9], [-0.12, 0.7], [-0.16, 0.2], [-1, 0.25], [-1, 0.05], [-0.16, -0.25], [-0.14, -0.75]];
const CLOSEST = 8;
/** The whole map: wheel or pinch to zoom, drag to move. */
export function FullMap({ touch }: { touch: boolean }) {
  const span = Math.min(session.world.map.grid.span, session.world.map.radius * 2 + 30), size = Math.round(Math.min(window.innerHeight * (touch ? 0.94 : 0.86), window.innerWidth * (touch ? 0.7 : 0.74)));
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
  const tap = useRef<{ x: number; y: number } | null>(null), marked = useGame((s) => !!s.pins[net.id]);
  const down = (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); tap.current = held.current.size || e.button ? null : { x: e.clientX, y: e.clientY }; held.current.set(e.pointerId, { x: e.clientX, y: e.clientY }); };
  const move = (e: PointerEvent) => {
    const a = held.current.get(e.pointerId); if (!a) return;
    // A finger is never quite still: a tap may wander a little without dragging the map.
    if (tap.current) { if (Math.hypot(e.clientX - tap.current.x, e.clientY - tap.current.y) < 7) return; tap.current = null; }
    const other = [...held.current].find(([id]) => id !== e.pointerId)?.[1], v = look.current, dx = e.clientX - a.x, dy = e.clientY - a.y;
    if (other) {
      const was = Math.hypot(a.x - other.x, a.y - other.y), now = Math.hypot(e.clientX - other.x, e.clientY - other.y);
      go(v.x - (dx / 2) * per(), v.z - (dy / 2) * per());
      if (was > 8) zoomBy(now / was, ...from((e.clientX + other.x) / 2, (e.clientY + other.y) / 2));
    } else go(v.x - dx * per(), v.z - dy * per());
    held.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const up = (e: PointerEvent) => {
    held.current.delete(e.pointerId);
    if (!tap.current || e.type !== "pointerup") return;
    const [x, y] = from(tap.current.x, tap.current.y), v = look.current, at = { x: v.x + x * per(), z: v.z + y * per() }, old = useGame.getState().pins[net.id];
    tap.current = null;
    // Tapping the mark takes it away. Its head stands a little above the place itself.
    if (old && Math.hypot((old.x - at.x) / per(), (old.z - at.z) / per() - 10) < 20) setPin(null);
    else if (Math.max(Math.abs(at.x), Math.abs(at.z)) <= session.world.map.radius) setPin(at);
  };
  const close = () => useGame.getState().set({ mapOpen: false });
  const team = numberOf(net.id) ? " for your team" : "";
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
        <button type="button" className={`${button} disabled:pointer-events-none disabled:opacity-40`} disabled={!marked} onClick={() => setPin(null)}>Remove mark</button>
        <button type="button" className={button} onClick={close}>Close</button>
        <p className="mt-2 text-base leading-snug text-ash">{touch ? `Tap to mark a place${team}. Drag to move, pinch to zoom.` : `Click to mark a place${team}. Drag to move, wheel to zoom. M closes. W A S D still walks.`}</p>
      </div>
    </div>
  );
}
const watchName = () => useGame.getState().hud.watching;
