"use client";

import { useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent } from "react";
import { BTN, DIAL, MAX_HP, SIGHTS } from "@dropzone/shared";
import { dial } from "@/game/systems/glass";
import { input, type Action } from "@/game/systems/input";
import { fit, shapeOf, widthOf, type ControlId, type Frame, type Layout, type Place, type Shape } from "@/lib/controls";
import { layoutFor, useControls } from "@/stores/controls";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import { HELD_NAME, throwables } from "@/lib/throwables";
import { CONTROL_ICON, Icon, type IconId } from "./icons";
import { PickupCard } from "./items";

/** how far the knob travels, as a share of the stick's width */
const REACH = 48 / 116;
const DEAD = 0.2, RUN = 0.92, LATCH = 2.2;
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
  return <div className="absolute inset-0" onPointerDown={l.down} onPointerMove={l.move} onPointerUp={l.up} onPointerCancel={l.up} onLostPointerCapture={l.up} />;
}

/** Style that puts a control at its place inside the frame. */
export const spot = (id: ControlId, v: Place): CSSProperties => {
  const w = widthOf(id, v.size);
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
  const drop = () => { at.current = null; Object.assign(base.current!.style, rest); setMove(0); draw(0, 0, false, false); };
  const calm = useRef(drop);
  useEffect(() => { calm.current = drop; });
  // The menu, a notification, death or a vehicle can all interrupt a run: the drawn stick and the movement always stop together.
  useEffect(() => { input.onRest = () => calm.current(); return () => { input.onRest = null; input.auto = false; setMove(0); }; }, []);
  const down = (e: PointerEvent<HTMLDivElement>) => {
    // A thumb the browser lost track of must not block the next one.
    if (at.current && e.currentTarget.hasPointerCapture(at.current.id)) return;
    input.auto = false;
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
    drop();
    // Only a thumb that was lifted on purpose locks the run, not one the system took away.
    if (a.latch && e.type === "pointerup") { input.auto = true; setMove(BTN.FWD | BTN.SPRINT); draw(0, -reach, true, true); }
  };
  // The thumb may land anywhere in a generous area around the drawn stick, out to the corner of the screen.
  return (
    <div className="absolute" data-testid="stick" style={{ [edge]: 0, bottom: 0, width: `calc(var(--s${v.side}) + min(46vw, ${v.x + v.size * 2.1}px))`, height: `calc(var(--lift) + ${v.y + v.size * 0.85}px)` }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <div ref={base} className="touch-base" style={{ ...rest, width: v.size, height: v.size, opacity: v.alpha }}>
        <div ref={lock} className="absolute -top-13 left-1/2 -translate-x-1/2 bg-ember px-2 text-base font-bold leading-6 text-ink opacity-0 [text-shadow:none]">RUN</div>
        <div ref={knob} className="touch-knob" />
      </div>
    </div>
  );
}

function Pad({ id, v, label, text, icon, count, active, look, onDown, onUp }: {
  id: ControlId; v: Place; label: string; /** shown in place of the icon */ text?: string; /** another picture than the usual one */ icon?: IconId; /** how many are left */ count?: number; active?: boolean; /** dragging from here also turns the view */ look?: boolean; onDown: () => void; onUp?: () => void;
}) {
  const l = useLook(), held = useRef<number | null>(null);
  const up = (e: PointerEvent) => { l.up(e); if (held.current === e.pointerId) { held.current = null; onUp?.(); } };
  // A control that disappears mid-press (death, menu) must not stay pressed.
  useEffect(() => () => { if (held.current !== null) onUp?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="button" aria-label={label} aria-pressed={active} className={`touch-pad ${active ? "touch-pad-on" : ""} ${id === "fire" ? "touch-pad-big" : ""}`} style={spot(id, v)}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (held.current !== null) return; held.current = e.pointerId; if (look) l.down(e); buzz(); onDown(); }}
      onPointerMove={look ? l.move : undefined} onPointerUp={up} onPointerCancel={up} onLostPointerCapture={up}>
      <Face id={id} size={v.size} text={text} icon={icon} />
      {count !== undefined && <span className="absolute -right-0.5 -top-0.5 min-w-[18px] bg-ink px-1 text-center text-bone text-sm font-bold leading-[18px] tabular-nums">{count}</span>}
    </div>
  );
}
export function Face({ id, size, text, icon }: { id: ControlId; size: number; text?: string; icon?: IconId }) {
  if (text) return <span className="font-bold leading-none" style={{ fontSize: size * 0.36 }}>{text}</span>;
  const shape = icon ?? CONTROL_ICON[id];
  return shape ? <Icon id={shape} size="60%" /> : null;
}

const press = { onDown: () => { input.stopRun(); input.fire = input.clicked = true; }, onUp: () => { input.fire = false; } };
function toggleAim(down: boolean) {
  if (down) input.stopRun();
  if (useSettings.getState().aimHold) input.aim = down; else if (down) input.aim = !input.aim;
}

/** Everything a match needs from two thumbs. It writes to the same `input` object the mouse and keyboard use. */
export default function TouchControls({ alive, playing }: { alive: boolean; playing: boolean }) {
  const layer = useRef<HTMLDivElement>(null), frame = useRef<HTMLDivElement>(null);
  const at = useFrame(frame), left = useControls((s) => s.left), moved = useControls((s) => s.moved);
  const l = useMemo(() => at && fit(layoutFor(at.shape, left, moved), at.f), [at, left, moved]);
  const air = useGame((s) => s.hud.altitude !== null);
  const watching = useGame((s) => s.hud.watching), ride = useGame((s) => s.hud.ride);
  const paused = useGame((s) => s.paused), knocked = useGame((s) => s.hud.down), seat = ride?.seat;
  useEffect(() => input.stopRun(), [seat, knocked]);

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
      <div ref={frame} className="touch-frame">{live && !air && (ride?.seat === 0 ? <Driving l={l} /> : <Pads l={l} riding={!!ride} />)}</div>
      {!alive && watching && playing && (
        <div className="absolute inset-x-0 flex justify-center gap-3" style={{ bottom: "calc(var(--lift) + 76px)" }}>
          <button type="button" className="touch-take static" onPointerDown={() => input.onAction?.("prev")}>Previous</button>
          <button type="button" className="touch-take static" onPointerDown={() => input.onAction?.("next")}>Next</button>
        </div>
      )}
    </div>
  );
}

const USE_ICON: Record<string, IconId> = { door: "door", ride: "ride", revive: "heal", refuel: "fuel", stab: "knife" };
/** Says what it does in words, since it does something else at every door, car and friend. */
function UseStrip({ l }: { l: Layout }) {
  const use = useGame((s) => s.hud.use), also = useGame((s) => s.hud.also), riding = useGame((s) => !!s.hud.ride);
  if (!use && !also) return null;
  return (
    <div className="pointer-events-none absolute flex flex-col-reverse gap-1.5" style={{ ...spot("use", l.use), height: "auto" }}>
      {([[use, "use"], [also, "also"]] as const).map(([u, a]) => u && (
        <button key={a} type="button" data-testid={a} className="touch-card pointer-events-auto !static w-full" style={{ height: l.use.size }} onPointerDown={() => { buzz(); input.onAction?.(a); }}>
          <Icon id={riding ? "leave" : USE_ICON[u.k] ?? "use"} className="size-7 shrink-0" /><span className="text-left text-sm font-semibold leading-tight">{u.text}</span>
        </button>
      ))}
    </div>
  );
}

/** Zoom of a sniper scope: slide up for more and down for less, or tap for the next mark. */
const TRAVEL = 21;
function ZoomRing({ v }: { v: Place }) {
  const at = useRef<{ id: number; y: number; from: number; moved: boolean } | null>(null), [mark, setMark] = useState(dial.to), [held, setHeld] = useState(false), top = DIAL[DIAL.length - 1];
  const down = (e: PointerEvent<HTMLButtonElement>) => { e.currentTarget.setPointerCapture(e.pointerId); at.current = { id: e.pointerId, y: e.clientY, from: dial.to, moved: false }; setHeld(true); buzz(); };
  const move = (e: PointerEvent) => {
    const a = at.current; if (a?.id !== e.pointerId) return;
    const dy = a.y - e.clientY; if (Math.abs(dy) > 7) a.moved = true;
    if (!a.moved) return;
    const to = Math.round(Math.min(top, Math.max(DIAL[0], a.from + dy / TRAVEL)) * 10) / 10;
    if (Math.floor(to) !== Math.floor(dial.to)) buzz();
    dial.to = to; setMark(to);
  };
  const up = (e: PointerEvent) => { const a = at.current; if (a?.id !== e.pointerId) return; at.current = null; setHeld(false); if (!a.moved && e.type === "pointerup") input.onAction?.("sight"); setMark(dial.to); };
  return (
    <button type="button" className={`touch-pad flex-col leading-none ${held ? "touch-pad-on" : ""}`} data-testid="pad-zoom" aria-label="Zoom. Slide up or down, or tap" style={spot("zoom", v)} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <svg viewBox="0 0 12 5" className="w-3" fill="none" stroke="currentColor" strokeWidth="1.800" aria-hidden><path d="M1 4.500l5-3.500 5 3.500" /></svg>
      <b className="font-display text-lg font-bold leading-none">{+mark.toFixed(1)}x</b>
      <svg viewBox="0 0 12 5" className="w-3" fill="none" stroke="currentColor" strokeWidth="1.800" aria-hidden><path d="M1 .500l5 3.500 5-3.500" /></svg>
      {held && (
        <span className="pointer-events-none absolute bottom-1/2 right-full mr-3 h-36 w-14 translate-y-1/2 bg-ink/80 text-bone" aria-hidden>
          {DIAL.map((d) => <i key={d} className="absolute left-2 flex translate-y-1/2 items-center gap-1.5 text-sm font-semibold not-italic" style={{ bottom: `${8 + ((d - DIAL[0]) / (top - DIAL[0])) * 84}%` }}><u className="block h-0.5 w-2.5 bg-ash" />{d}x</i>)}
          <i className="absolute left-0 h-1 w-5 translate-y-1/2 bg-ember" style={{ bottom: `${8 + ((mark - DIAL[0]) / (top - DIAL[0])) * 84}%` }} />
        </span>
      )}
    </button>
  );
}

const bit = (b: number) => ({ onDown: () => { input.touchButtons |= b; }, onUp: () => { input.touchButtons &= ~b; } });
/** Behind the wheel. The stick steers and drives by itself; the pads let the other thumb do the pedals. */
function Driving({ l }: { l: Layout }) {
  const seats = useGame((s) => s.hud.ride?.taken);
  return (
    <>
      <Pad id="fire" v={l.fire} label="Accelerate" icon="gas" {...bit(BTN.FWD)} />
      <Pad id="aim" v={l.aim} label="Brake and reverse" icon="brake" {...bit(BTN.BACK)} />
      <Pad id="jump" v={l.jump} label="Handbrake" icon="handbrake" {...bit(BTN.JUMP)} />
      {seats?.includes(false) && <Pad id="crouch" v={l.crouch} label="Change seat" icon="seat" onDown={() => input.onAction?.("seat")} />}
      <UseStrip l={l} />
    </>
  );
}

function Pads({ l, riding }: { l: Layout; riding: boolean }) {
  const aiming = useGame((s) => s.hud.aiming), scoped = useGame((s) => s.hud.scoped), sight = useGame((s) => s.hud.sight), stance = useGame((s) => s.hud.stance), down = useGame((s) => s.hud.down);
  const loot = useGame((s) => s.hud.loot), busy = useGame((s) => s.hud.heal > 0 || !!s.hud.busy), hurt = useGame((s) => s.hud.hp < MAX_HP), holding = useGame((s) => s.hud.holding), inv = useGame((s) => s.inv), cook = useGame((s) => s.hud.cook?.k), held = useGame((s) => s.hud.held);
  const pick = useGame((s) => s.hud.pick), list = throwables(inv, riding), choice = list.find((o) => o.k === (held ?? pick)) ?? list[0];
  const shoot = held ? { icon: held as IconId } : {}, verb = held === "flare" ? "Fire the flare gun" : held ? "Hold to aim, let go to throw" : "Shoot";
  const act = (a: Action) => () => input.onAction?.(a);
  // Buttons under the looking thumb also turn the view, so it never has to lift. The moving thumb does not.
  const looks = (id: ControlId) => l[id].side !== l.stick.side;
  const pad = (id: ControlId, label: string, onDown: () => void, more: { onUp?: () => void; active?: boolean; text?: string; icon?: IconId; count?: number } = {}) => <Pad key={id} id={id} v={l[id]} label={label} look={looks(id)} onDown={onDown} {...more} />;
  if (down) return pad("fire", "Call for help", act("use"), { icon: "help" });
  return (
    <>
      {pad("fire", verb, press.onDown, { onUp: press.onUp, ...shoot })}
      {pad("fire2", "Shoot with the other thumb", press.onDown, { onUp: press.onUp, ...shoot })}
      {pad("aim", cook ? "Cancel throw" : "Aim", () => toggleAim(true), { onUp: () => toggleAim(false), active: aiming, text: cook ? "X" : undefined })}
      {!riding && pad("jump", "Jump", () => input.jumpPad(true), { onUp: () => input.jumpPad(false) })}
      {/* Both latch, since the thumb is needed elsewhere. Pressing the lit one, or jump, stands you up. */}
      {riding ? pad("crouch", "Change seat", act("seat"), { icon: "seat" }) : pad("crouch", "Crouch", () => input.toggle(1), { active: stance === 1 })}
      {!riding && pad("prone", "Lie down", () => input.toggle(2), { active: stance === 2 })}
      {pad("reload", "Reload", act("reload"))}
      {inv?.slots[0] && inv.slots[1] && pad("swap", "Switch weapon", act("swap"))}
      {hurt && !!inv?.medkits && !busy && pad("heal", "Use med kit", act("heal"), { count: inv.medkits })}
      {/* Takes one in hand, tap again for the next. The fire control then aims and throws it. */}
      {choice && pad("frag", held ? `${HELD_NAME[held]} in hand. Tap for the next` : "Take a grenade, stone or flare gun", act("hand"), { active: !!held, icon: choice.k, count: choice.n })}
      {scoped && SIGHTS[sight].max && <ZoomRing v={l.zoom} />}
      {scoped && (SIGHTS[sight].max ?? SIGHTS[sight].zoom) >= 4 && pad("breath", "Hold breath", () => { input.touchSteady = true; }, { onUp: () => { input.touchSteady = false; }, active: holding })}
      {loot && !busy && <button type="button" className="touch-card" data-testid="loot" style={spot("loot", l.loot)} onPointerDown={() => { buzz(); act("pickup")(); }}><PickupCard touch /></button>}
      <UseStrip l={l} />
    </>
  );
}
