"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { BTN, MAX_HP, SIGHTS, WEAPONS } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import { fit, shapeOf, LOOT_WIDTH, type ControlId, type Frame, type Layout, type Place, type Shape } from "@/lib/controls";
import { layoutFor, useControls } from "@/stores/controls";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import { PickupCard } from "./items";

/** how far the knob travels, as a share of the stick's width */
const REACH = 48 / 116;
const DEAD = 0.2, RUN = 0.92, LATCH = 1.9;
/** Eight directions, clockwise from forward: the same set the keyboard can produce, so the server sees no difference. */
const DIRS = [BTN.FWD, BTN.FWD | BTN.RIGHT, BTN.RIGHT, BTN.BACK | BTN.RIGHT, BTN.BACK, BTN.BACK | BTN.LEFT, BTN.LEFT, BTN.FWD | BTN.LEFT];
const MOVE = BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT | BTN.SPRINT;
const setMove = (bits: number) => { input.touchButtons = (input.touchButtons & ~MOVE) | bits; };

const buzz = () => { if (useSettings.getState().haptics) navigator.vibrate?.(8); };

/** The usable part of the screen and the player's layout made to fit it. Follows rotation and browser bars. */
export function useFrame(probe: React.RefObject<HTMLDivElement | null>) {
  const [at, setAt] = useState<{ f: Frame; shape: Shape } | null>(null);
  useEffect(() => {
    const el = probe.current!;
    const read = () => { const f = { w: el.clientWidth, h: el.clientHeight }; if (f.w && f.h) setAt({ f, shape: shapeOf(window.innerWidth, window.innerHeight) }); };
    const o = new ResizeObserver(read); o.observe(el); read();
    return () => o.disconnect();
  }, [probe]);
  return at;
}

/** Drag to turn the camera. One finger owns the drag until it lifts. */
function useLook() {
  const at = useRef<{ id: number; x: number; y: number } | null>(null);
  return {
    down: (e: PointerEvent) => { e.currentTarget.setPointerCapture(e.pointerId); at.current ??= { id: e.pointerId, x: e.clientX, y: e.clientY }; },
    move: (e: PointerEvent) => {
      const a = at.current;
      if (a?.id !== e.pointerId) return;
      input.look(e.clientX - a.x, e.clientY - a.y);
      a.x = e.clientX; a.y = e.clientY;
    },
    up: (e: PointerEvent) => { if (at.current?.id === e.pointerId) at.current = null; },
  };
}

function Look() {
  const l = useLook();
  return <div className="absolute inset-0" onPointerDown={l.down} onPointerMove={l.move} onPointerUp={l.up} onPointerCancel={l.up} />;
}

/** Style that puts a control at its place inside the frame. */
export const spot = (id: ControlId, v: Place): CSSProperties => {
  const w = id === "loot" ? v.size * LOOT_WIDTH : v.size;
  return { [v.side === "l" ? "left" : "right"]: v.x - w / 2, bottom: v.y - v.size / 2, width: w, height: v.size, opacity: v.alpha };
};

/** Floating stick: it centres wherever the thumb lands. Push far up to keep running after letting go. */
function Stick({ v }: { v: Place }) {
  const base = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null), lock = useRef<HTMLDivElement>(null);
  const at = useRef<{ id: number; x: number; y: number; latch: boolean } | null>(null);
  const reach = v.size * REACH, half = v.size / 2, edge = v.side === "l" ? "left" : "right";
  const rest = { left: "auto", right: "auto", top: "auto", [edge]: `calc(var(--s${v.side}) + ${v.x - half}px)`, bottom: `calc(var(--lift) + ${v.y - half}px)` };
  const draw = (x: number, y: number, run: boolean, latch: boolean) => {
    knob.current!.style.transform = `translate(${x}px, ${y}px)`;
    knob.current!.style.background = run ? "rgb(217 129 58 / 0.85)" : "";
    lock.current!.style.opacity = latch ? "1" : run ? "0.75" : "0";
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (at.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect(), m = reach + 14;
    const x = Math.min(window.innerWidth - m, Math.max(m, e.clientX)), y = Math.min(r.bottom - m, e.clientY);
    at.current = { id: e.pointerId, x, y, latch: false };
    Object.assign(base.current!.style, { left: `${x - r.left - half}px`, top: `${y - r.top - half}px`, right: "auto", bottom: "auto" });
    setMove(0); move(e);
  };
  const move = (e: PointerEvent) => {
    const a = at.current;
    if (a?.id !== e.pointerId) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y, d = Math.hypot(dx, dy) / reach;
    if (d < DEAD) { a.latch = false; setMove(0); draw(dx, dy, false, false); return; }
    const sector = (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
    const run = d > RUN && !!(DIRS[sector] & BTN.FWD), latch = sector === 0 && d > LATCH;
    if (latch && !a.latch) buzz();
    a.latch = latch;
    setMove(DIRS[sector] | (run ? BTN.SPRINT : 0));
    const k = Math.min(1, 1 / d);
    draw(dx * k, dy * k, run, latch);
  };
  const up = (e: PointerEvent) => {
    const a = at.current;
    if (a?.id !== e.pointerId) return;
    at.current = null;
    Object.assign(base.current!.style, rest);
    if (a.latch) { setMove(BTN.FWD | BTN.SPRINT); draw(0, -reach, true, true); } else { setMove(0); draw(0, 0, false, false); }
  };
  // The thumb may land anywhere in a generous area around the drawn stick, out to the corner of the screen.
  return (
    <div className="absolute" data-testid="stick" style={{ [edge]: 0, bottom: 0, width: `calc(var(--s${v.side}) + min(46vw, ${v.x + v.size * 2.1}px))`, height: `calc(var(--lift) + ${v.y + v.size * 0.85}px)` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div ref={base} className="touch-base" style={{ ...rest, width: v.size, height: v.size, opacity: v.alpha }}>
        <div ref={lock} className="absolute -top-13 left-1/2 -translate-x-1/2 bg-ember px-2 text-base font-bold leading-6 text-ink opacity-0 [text-shadow:none]">RUN</div>
        <div ref={knob} className="touch-knob" />
      </div>
    </div>
  );
}

const FIRE = <path d="M9 27V13q0-5 3-9 3 4 3 9v14zM19 27V13q0-5 3-9 3 4 3 9v14z" transform="translate(-1 1)" fill="currentColor" stroke="none" />;
export const ICON: Partial<Record<ControlId, ReactNode>> = {
  fire: FIRE, fire2: FIRE,
  aim: <><circle cx="16" cy="16" r="9" /><path d="M16 3v8M16 21v8M3 16h8M21 16h8" /></>,
  jump: <path d="M7 17l9-9 9 9M7 26l9-9 9 9" />,
  crouch: <path d="M7 6l9 9 9-9M6 25h20" />,
  prone: <><circle cx="7" cy="17" r="3" /><path d="M12 19l8-2 8 4M3 26h26" /></>,
  reload: <><path d="M25 12a10 10 0 1 0 1 6" /><path d="M26 5v8h-8" /></>,
  swap: <path d="M5 11h20M20 5l6 6-6 6M27 22H7M12 16l-6 6 6 6" />,
  heal: <path d="M13 5h6v8h8v6h-8v8h-6v-8H5v-6h8z" fill="currentColor" stroke="none" />,
  zoom: <><circle cx="14" cy="14" r="8" /><path d="M20 20l8 8M10 14h8M14 10v8" /></>,
  breath: <path d="M3 12q4-6 7 0t7 0M3 21h26" />,
};
function Pad({ id, v, label, text, active, look, onDown, onUp }: {
  id: ControlId; v: Place; label: string; /** shown in place of the icon */ text?: string; active?: boolean; /** dragging from here also turns the view */ look?: boolean; onDown: () => void; onUp?: () => void;
}) {
  const l = useLook(), held = useRef<number | null>(null);
  const up = (e: PointerEvent) => { l.up(e); if (held.current === e.pointerId) { held.current = null; onUp?.(); } };
  // A control that disappears mid-press (death, menu) must not stay pressed.
  useEffect(() => () => { if (held.current !== null) onUp?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="button" aria-label={label} aria-pressed={active} className={`touch-pad ${active ? "touch-pad-on" : ""} ${id === "fire" ? "touch-pad-big" : ""}`} style={spot(id, v)}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (held.current !== null) return; held.current = e.pointerId; if (look) l.down(e); buzz(); onDown(); }}
      onPointerMove={look ? l.move : undefined} onPointerUp={up} onPointerCancel={up}>
      <Face id={id} size={v.size} text={text} />
    </div>
  );
}
export function Face({ id, size, text }: { id: ControlId; size: number; text?: string }) {
  if (text) return <span className="font-bold leading-none" style={{ fontSize: size * 0.36 }}>{text}</span>;
  return <svg viewBox="0 0 32 32" width="52%" height="52%" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>{ICON[id]}</svg>;
}

const press = { onDown: () => { input.fire = input.clicked = true; }, onUp: () => { input.fire = false; } };
function toggleAim(down: boolean) {
  if (useSettings.getState().aimHold) input.aim = down; else if (down) input.aim = !input.aim;
}

/** Everything a match needs from two thumbs. It writes to the same `input` object the mouse and keyboard use. */
export default function TouchControls({ alive, playing }: { alive: boolean; playing: boolean }) {
  const layer = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const at = useFrame(frame), left = useControls((s) => s.left), moved = useControls((s) => s.moved);
  const l = useMemo(() => at && fit(layoutFor(at.shape, left, moved), at.f, at.shape), [at, left, moved]);
  const air = useGame((s) => s.hud.altitude !== null);
  const watching = useGame((s) => s.hud.watching);
  const paused = useGame((s) => s.paused);

  useEffect(() => {
    const el = layer.current!, stop = (e: Event) => e.preventDefault();
    // Pinch zoom, rubber banding, the text loupe and the synthetic mouse clicks all start from these.
    const move = (e: TouchEvent) => { if (!(e.target as Element).closest?.("[data-scroll]")) e.preventDefault(); };
    el.addEventListener("touchstart", stop, { passive: false });
    document.addEventListener("touchmove", move, { passive: false });
    document.addEventListener("gesturestart", stop, { passive: false });
    // The back gesture opens the menu instead of throwing the player out of the match.
    const back = () => { window.history.pushState(null, "", window.location.href); input.pauseTouch(); };
    window.history.pushState(null, "", window.location.href);
    window.addEventListener("popstate", back);
    return () => {
      el.removeEventListener("touchstart", stop); document.removeEventListener("touchmove", move); document.removeEventListener("gesturestart", stop);
      window.removeEventListener("popstate", back);
      input.touchButtons = 0; input.fire = input.touchSteady = false;
    };
  }, []);

  const live = alive && playing && !paused && l;
  return (
    <div ref={layer} className="touch-layer" onContextMenu={(e) => e.preventDefault()}>
      <Look />
      {live && <Stick v={l.stick} />}
      <div ref={frame} className="touch-frame">{live && !air && <Pads l={l} />}</div>
      {!alive && watching && playing && (
        <div className="absolute inset-x-0 flex justify-center gap-3" style={{ bottom: "calc(var(--lift) + 76px)" }}>
          <button type="button" className="touch-take static" onPointerDown={() => input.onAction?.("prev")}>Previous</button>
          <button type="button" className="touch-take static" onPointerDown={() => input.onAction?.("next")}>Next</button>
        </div>
      )}
    </div>
  );
}

function Pads({ l }: { l: Layout }) {
  const aiming = useGame((s) => s.hud.aiming), scoped = useGame((s) => s.hud.scoped), sight = useGame((s) => s.hud.sight), stance = useGame((s) => s.hud.stance);
  const loot = useGame((s) => s.hud.loot), busy = useGame((s) => s.hud.heal > 0), hurt = useGame((s) => s.hud.hp < MAX_HP), holding = useGame((s) => s.hud.holding), inv = useGame((s) => s.inv);
  const gun = inv?.slots[inv.active]?.w, act = (a: "reload" | "swap" | "heal" | "sight" | "pickup") => () => input.onAction?.(a);
  // Buttons under the looking thumb also turn the view, so it never has to lift. The moving thumb does not.
  const looks = (id: ControlId) => l[id].side !== l.stick.side;
  const pad = (id: ControlId, label: string, onDown: () => void, more: { onUp?: () => void; active?: boolean; text?: string } = {}) => <Pad key={id} id={id} v={l[id]} label={label} look={looks(id)} onDown={onDown} {...more} />;
  return (
    <>
      {pad("fire", "Shoot", press.onDown, { onUp: press.onUp })}
      {pad("fire2", "Shoot with the other thumb", press.onDown, { onUp: press.onUp })}
      {pad("aim", "Aim", () => toggleAim(true), { onUp: () => toggleAim(false), active: aiming })}
      {pad("jump", "Jump", () => input.jumpPad(true), { onUp: () => input.jumpPad(false) })}
      {/* Both latch, since the thumb is needed elsewhere. Pressing the lit one, or jump, stands you up. */}
      {pad("crouch", "Crouch", () => input.toggle(1), { active: stance === 1 })}
      {pad("prone", "Lie down", () => input.toggle(2), { active: stance === 2 })}
      {pad("reload", "Reload", act("reload"))}
      {inv?.slots[0] && inv.slots[1] && pad("swap", "Switch weapon", act("swap"))}
      {hurt && !!inv?.medkits && !busy && pad("heal", "Use med kit", act("heal"))}
      {aiming && gun && WEAPONS[gun].sights.length > 1 && pad("zoom", "Change sight", act("sight"), { text: SIGHTS[sight].short.replace("1x ", "") })}
      {scoped && SIGHTS[sight].zoom >= 4 && pad("breath", "Hold breath", () => { input.touchSteady = true; }, { onUp: () => { input.touchSteady = false; }, active: holding })}
      {loot && !busy && <button type="button" className="touch-card" data-testid="loot" style={spot("loot", l.loot)} onPointerDown={() => { buzz(); act("pickup")(); }}><PickupCard touch /></button>}
    </>
  );
}
