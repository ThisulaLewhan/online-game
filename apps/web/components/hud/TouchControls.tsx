"use client";

import { useEffect, useRef, type CSSProperties, type PointerEvent, type ReactNode } from "react";
import { BTN } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import { useGame } from "@/stores/game";
import { PickupCard } from "./items";

const REACH = 48; // how far the knob travels, in CSS pixels
const DEAD = 0.2, RUN = 0.92, LATCH = 1.9;
/** Eight directions, clockwise from forward: the same set the keyboard can produce, so the server sees no difference. */
const DIRS = [BTN.FWD, BTN.FWD | BTN.RIGHT, BTN.RIGHT, BTN.BACK | BTN.RIGHT, BTN.BACK, BTN.BACK | BTN.LEFT, BTN.LEFT, BTN.FWD | BTN.LEFT];
const MOVE = BTN.FWD | BTN.BACK | BTN.LEFT | BTN.RIGHT | BTN.SPRINT;
const setMove = (bits: number) => { input.touchButtons = (input.touchButtons & ~MOVE) | bits; };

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

/** Floating stick: it centres wherever the thumb lands. Push far up to keep running after letting go. */
function Stick() {
  const base = useRef<HTMLDivElement>(null), knob = useRef<HTMLDivElement>(null), lock = useRef<HTMLDivElement>(null);
  const at = useRef<{ id: number; x: number; y: number; latch: boolean } | null>(null);
  const draw = (x: number, y: number, run: boolean, latch: boolean) => {
    knob.current!.style.transform = `translate(${x}px, ${y}px)`;
    knob.current!.style.background = run ? "rgb(217 129 58 / 0.85)" : "";
    lock.current!.style.opacity = latch ? "1" : run ? "0.75" : "0";
  };
  const down = (e: PointerEvent<HTMLDivElement>) => {
    if (at.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const r = e.currentTarget.getBoundingClientRect(), m = REACH + 14;
    const x = Math.max(r.left + m, e.clientX), y = Math.min(r.bottom - m, e.clientY);
    at.current = { id: e.pointerId, x, y, latch: false };
    Object.assign(base.current!.style, { left: `${x - r.left}px`, top: `${y - r.top}px`, bottom: "auto" });
    setMove(0); move(e);
  };
  const move = (e: PointerEvent) => {
    const a = at.current;
    if (a?.id !== e.pointerId) return;
    const dx = e.clientX - a.x, dy = e.clientY - a.y, d = Math.hypot(dx, dy) / REACH;
    if (d < DEAD) { a.latch = false; setMove(0); draw(dx, dy, false, false); return; }
    const sector = (Math.round(Math.atan2(dx, -dy) / (Math.PI / 4)) + 8) % 8;
    const run = d > RUN && !!(DIRS[sector] & BTN.FWD);
    a.latch = sector === 0 && d > LATCH;
    setMove(DIRS[sector] | (run ? BTN.SPRINT : 0));
    const k = Math.min(1, 1 / d);
    draw(dx * k, dy * k, run, a.latch);
  };
  const up = (e: PointerEvent) => {
    const a = at.current;
    if (a?.id !== e.pointerId) return;
    at.current = null;
    Object.assign(base.current!.style, { left: "", top: "", bottom: "" });
    if (a.latch) { setMove(BTN.FWD | BTN.SPRINT); draw(0, -REACH, true, true); } else { setMove(0); draw(0, 0, false, false); }
  };
  return (
    <div className="touch-stick" data-testid="stick" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <div ref={base} className="touch-base">
        <div ref={lock} className="absolute -top-13 left-1/2 -translate-x-1/2 bg-ember px-2 text-base font-bold leading-6 text-ink opacity-0 [text-shadow:none]">RUN</div>
        <div ref={knob} className="touch-knob" />
      </div>
    </div>
  );
}

const ICON: Record<string, ReactNode> = {
  fire: <path d="M9 27V13q0-5 3-9 3 4 3 9v14zM19 27V13q0-5 3-9 3 4 3 9v14z" transform="translate(-1 1)" fill="currentColor" stroke="none" />,
  aim: <><circle cx="16" cy="16" r="9" /><path d="M16 3v8M16 21v8M3 16h8M21 16h8" /></>,
  jump: <path d="M7 17l9-9 9 9M7 26l9-9 9 9" />,
  crouch: <path d="M7 6l9 9 9-9M6 25h20" />,
  prone: <><circle cx="7" cy="17" r="3" /><path d="M12 19l8-2 8 4M3 26h26" /></>,
  reload: <><path d="M25 12a10 10 0 1 0 1 6" /><path d="M26 5v8h-8" /></>,
};
function Pad({ icon, label, at, big, active, drag, onDown, onUp }: {
  icon: string; label: string; at: CSSProperties; big?: boolean; active?: boolean; drag?: boolean; onDown: () => void; onUp?: () => void;
}) {
  const l = useLook(), held = useRef<number | null>(null);
  const up = (e: PointerEvent) => { l.up(e); if (held.current === e.pointerId) { held.current = null; onUp?.(); } };
  // A control that disappears mid-press (death, menu) must not stay pressed.
  useEffect(() => () => { if (held.current !== null) onUp?.(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div role="button" aria-label={label} aria-pressed={active} className={`touch-pad ${active ? "touch-pad-on" : ""} ${big ? "touch-pad-big" : ""}`} style={at}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); if (held.current !== null) return; held.current = e.pointerId; if (drag) l.down(e); onDown(); }}
      onPointerMove={drag ? l.move : undefined} onPointerUp={up} onPointerCancel={up}>
      <svg viewBox="0 0 32 32" width="52%" height="52%" fill="none" stroke="currentColor" strokeWidth="2.6" aria-hidden>{ICON[icon]}</svg>
    </div>
  );
}

const right = (r: number, b: number, size: number): CSSProperties => ({ right: `calc(var(--sr) + ${r}px)`, bottom: `calc(var(--lift) + ${b}px)`, width: size, height: size });

/** Everything a match needs from two thumbs. It writes to the same `input` object the mouse and keyboard use. */
export default function TouchControls({ alive, playing }: { alive: boolean; playing: boolean }) {
  const layer = useRef<HTMLDivElement>(null);
  const aiming = useGame((s) => s.hud.aiming);
  const loot = useGame((s) => s.hud.loot);
  const busy = useGame((s) => s.hud.heal > 0);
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
      input.touchButtons = 0; input.fire = false;
    };
  }, []);

  const shoot = { onDown: () => { input.fire = input.clicked = true; }, onUp: () => { input.fire = false; } };
  return (
    <div ref={layer} className="touch-layer" onContextMenu={(e) => e.preventDefault()}>
      <Look />
      {alive && playing && !paused && (
        <>
          <Stick />
          {!air && (
            <>
              <Pad icon="fire" label="Shoot" big drag at={right(84, 52, 80)} {...shoot} />
              <Pad icon="fire" label="Shoot with left thumb" at={{ left: "calc(var(--sl) + 18px)", bottom: "calc(var(--lift) + 176px)", width: 56, height: 56 }} {...shoot} />
              <Pad icon="aim" label="Aim" drag active={aiming} at={right(18, 110, 62)} onDown={() => { input.aim = !input.aim; }} />
              <Pad icon="jump" label="Jump" drag at={right(12, 34, 60)} onDown={() => input.jumpPad(true)} onUp={() => input.jumpPad(false)} />
              <Stances />
              <Pad icon="reload" label="Reload" at={right(176, 82, 52)} onDown={() => input.onAction?.("reload")} />
              {loot && !busy && (
                <button type="button" className="touch-card" data-testid="loot" style={{ right: "calc(var(--sr) + 96px)", bottom: "calc(var(--lift) + 196px)" }} onPointerDown={() => input.onAction?.("pickup")}><PickupCard touch /></button>
              )}
            </>
          )}
        </>
      )}
      {!alive && watching && playing && (
        <div className="absolute inset-x-0 flex justify-center gap-3" style={{ bottom: "calc(var(--lift) + 76px)" }}>
          <button type="button" className="touch-take static" onPointerDown={() => input.onAction?.("prev")}>Previous</button>
          <button type="button" className="touch-take static" onPointerDown={() => input.onAction?.("next")}>Next</button>
        </div>
      )}
    </div>
  );
}

/** Both latch, since the thumb is needed elsewhere. Pressing the lit one, or jump, stands you up. */
function Stances() {
  const stance = useGame((s) => s.hud.stance);
  return (
    <>
      <Pad icon="crouch" label="Crouch" active={stance === 1} at={right(168, 18, 52)} onDown={() => input.toggle(1)} />
      <Pad icon="prone" label="Lie down" active={stance === 2} at={right(168, 146, 52)} onDown={() => input.toggle(2)} />
    </>
  );
}
