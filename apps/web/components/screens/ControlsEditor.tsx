"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ALPHA, CONTROL_IDS, CONTROL_NAMES, SIZE, clashes, defaultLayout, boxOf, fit, mirror, placeAt, reserved, settle, type ControlId, type Layout, type Place } from "@/lib/controls";
import { layoutFor, useControls } from "@/stores/controls";
import { useGame } from "@/stores/game";
import { Face, spot, useFrame } from "../hud/TouchControls";
import { Btn, Choice } from "../ui";

const ZONES = ["Map", "Menu", "Clock", "Weapons and health", "Aim point"], ZONES_TALL = ["Map", "Menu", "Clock", "Aim point"];

/** Drag controls where the thumbs want them. Works on the shape the screen has now; turn the phone for the other one. */
export default function ControlsEditor({ onClose }: { onClose: () => void }) {
  const frame = useRef<HTMLDivElement>(null), at = useFrame(frame);
  const saved = useControls();
  const [left, setLeft] = useState(saved.left);
  /** null means untouched since opening or resetting */
  const [edit, setEdit] = useState<{ shape: string; l: Layout } | null>(null);
  const [plain, setPlain] = useState(false);
  const [sel, setSel] = useState<ControlId | null>(null);
  /** the panel folded up, to reach controls underneath it */
  const [folded, setFolded] = useState(false);
  const [drag, setDrag] = useState<{ id: ControlId; pointer: number; dx: number; dy: number; v: Place; bad: boolean } | null>(null);
  const inMatch = useGame((g) => g.screen === "lobby" && g.lobby?.phase === "playing");

  const start = useMemo(() => {
    if (!at) return null;
    const l = plain ? defaultLayout(at.shape, left) : left === saved.left ? layoutFor(at.shape, left, saved.moved) : mirror(layoutFor(at.shape, saved.left, saved.moved));
    return fit(l, at.f, at.shape);
  }, [at, plain, left, saved.left, saved.moved]);
  const l = edit && edit.shape === at?.shape ? edit.l : start;
  const no = useMemo(() => (at ? reserved(at.f, at.shape) : []), [at]);
  useEffect(() => { setSel(null); setDrag(null); }, [at?.shape]);

  const change = (id: ControlId, v: Place) => { if (at && l) setEdit({ shape: at.shape, l: { ...l, [id]: v } }); };
  const down = (id: ControlId) => (e: PointerEvent<HTMLDivElement>) => {
    if (!at || !l || drag) return;
    e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId);
    const b = boxOf(id, l[id], at.f), r = frame.current!.getBoundingClientRect();
    setSel(id); setDrag({ id, pointer: e.pointerId, dx: b.x + b.w / 2 - (e.clientX - r.left), dy: b.y + b.h / 2 - (e.clientY - r.top), v: l[id], bad: false });
  };
  const move = (e: PointerEvent) => {
    if (!at || !l || drag?.pointer !== e.pointerId) return;
    const r = frame.current!.getBoundingClientRect(), v = placeAt(drag.v, e.clientX - r.left + drag.dx, e.clientY - r.top + drag.dy, at.f);
    setDrag({ ...drag, v, bad: clashes(drag.id, v, l, at.f, no) });
  };
  const up = (e: PointerEvent) => {
    if (!at || !l || drag?.pointer !== e.pointerId) return;
    const v = settle(drag.id, drag.v, l, at.f, no);
    if (v && (v.x !== l[drag.id].x || v.y !== l[drag.id].y || v.side !== l[drag.id].side)) change(drag.id, v);
    setDrag(null);
  };
  const resize = (size: number) => {
    if (!at || !l) return;
    if (sel) { const v = settle(sel, { ...l[sel], size }, l, at.f, no); if (v) change(sel, v); return; }
    const d = defaultLayout(at.shape, left);
    const all = Object.fromEntries(CONTROL_IDS.map((k) => [k, { ...l[k], size: Math.round(Math.min(SIZE[k][1], Math.max(SIZE[k][0], (d[k].size * size) / 100))) }])) as Layout;
    setEdit({ shape: at.shape, l: fit(all, at.f, at.shape) });
  };
  const fade = (alpha: number) => { if (at && l) { if (sel) change(sel, { ...l[sel], alpha }); else setEdit({ shape: at.shape, l: Object.fromEntries(CONTROL_IDS.map((k) => [k, { ...l[k], alpha }])) as Layout }); } };
  const hand = (v: boolean) => { if (v === left) return; if (edit) setEdit({ ...edit, l: mirror(edit.l) }); setLeft(v); };
  const save = () => { if (!at || !l) return; saved.save(at.shape, left, edit && edit.shape === at.shape ? l : plain ? null : (saved.moved[at.shape] ? l : null)); onClose(); };

  const tall = !!at?.shape.endsWith("tall"), names = tall ? ZONES_TALL : ZONES;
  const size = !l || !at ? 0 : sel ? l[sel].size : Math.round((CONTROL_IDS.reduce((a, k) => a + l[k].size / defaultLayout(at.shape, left)[k].size, 0) / CONTROL_IDS.length) * 100);
  const alpha = !l ? 1 : sel ? l[sel].alpha : CONTROL_IDS.reduce((a, k) => a + l[k].alpha, 0) / CONTROL_IDS.length;
  return createPortal(
    <div className="fixed inset-0 z-50 touch-none select-none bg-ink font-text text-bone" data-testid="controls-editor" role="dialog" aria-label="Customize controls" onPointerDown={() => setSel(null)} onContextMenu={(e) => e.preventDefault()}>
      <div ref={frame} className="touch-frame">
        {no.map((b, i) => <div key={names[i]} data-testid="zone" className="flex items-center justify-center border border-dashed border-line p-1 text-center text-sm leading-tight text-ash" style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, pointerEvents: "none" }}>{names[i]}</div>)}
        {l && CONTROL_IDS.map((id) => {
          const mine = drag?.id === id, v = mine ? drag.v : l[id];
          return (
            <div key={id} role="button" aria-label={CONTROL_NAMES[id]} data-control={id} aria-pressed={sel === id} onPointerDown={down(id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              className={`${id === "loot" ? "touch-card justify-center" : id === "stick" ? "touch-base flex items-center justify-center" : `touch-pad ${id === "fire" ? "touch-pad-big" : ""}`} cursor-move`}
              style={{ ...spot(id, v), outline: mine && drag.bad ? "3px solid #c8432f" : sel === id ? "3px solid #d9813a" : undefined, outlineOffset: 2, zIndex: mine ? 2 : 1 }}>
              {id === "loot" ? <span className="text-base font-semibold">Pick up</span> : id === "stick" ? <span className="touch-knob" /> : <Face id={id} size={v.size} />}
            </div>
          );
        })}
      </div>

      <div data-scroll className={`panel absolute z-10 transition-opacity ${drag ? "pointer-events-none opacity-15" : ""} ${tall ? "inset-x-3 space-y-3 p-3" : "left-1/2 w-[min(30rem,calc(100vw-var(--sl)-var(--sr)-200px))] -translate-x-1/2 space-y-1.5 px-3 py-2"}`}
        style={{ top: tall ? "calc(var(--st) + 122px)" : "calc(var(--st) + 4px)", touchAction: "auto" }} onPointerDown={(e) => e.stopPropagation()}>
        <div className={`flex gap-3 ${tall ? "flex-col" : "items-center"}`}>
          <p className={`shrink-0 font-display text-lg font-semibold leading-tight ${tall ? "" : "w-24"}`} data-testid="selected">{sel ? CONTROL_NAMES[sel] : "All controls"}</p>
          <div className={`flex min-w-0 flex-1 gap-3 ${folded ? "hidden" : ""}`}>
            <Range label="Size" value={size} min={sel ? SIZE[sel][0] : 70} max={sel ? SIZE[sel][1] : 150} step={1} show={sel ? `${size}` : `${size}%`} onChange={resize} />
            <Range label="Opacity" value={alpha} min={ALPHA[0]} max={ALPHA[1]} step={0.05} show={`${Math.round(alpha * 100)}%`} onChange={fade} />
          </div>
        </div>
        <button type="button" className={`absolute right-0 h-9 px-3 text-base text-ash underline underline-offset-4 ${tall ? "top-1" : "top-full bg-ink"}`} onClick={() => setFolded(!folded)}>{folded ? "Show panel" : "Hide panel"}</button>
        <div className={`flex gap-2 ${folded ? "hidden" : ""} ${tall ? "flex-wrap" : "items-stretch"}`}>
          <div className={`[&_button]:h-9 [&_button]:text-base [&_button]:whitespace-nowrap [&_button]:px-1 [&_legend]:hidden ${tall ? "w-full" : "flex-[2.6]"}`}><Choice<"r" | "l"> label="Hand" value={left ? "l" : "r"} options={[{ id: "r", name: "Right-handed" }, { id: "l", name: "Left-handed" }]} onChange={(v) => hand(v === "l")} /></div>
          <Btn className="!h-9 flex-1 !px-2 !text-base" onClick={() => { setPlain(true); setEdit(null); setSel(null); }}>Reset</Btn>
          <Btn className="!h-9 flex-1 !px-2 !text-base" onClick={onClose}>Cancel</Btn>
          <Btn main className="!h-9 flex-1 !px-2 !text-base" onClick={save}>Save</Btn>
        </div>
        {tall && !folded && <p className="text-sm leading-snug text-ash">Drag a control to move it. Turn the phone sideways to set up that layout separately.{inMatch ? " The match keeps running." : ""}</p>}
      </div>
    </div>, document.body);
}

function Range({ label, value, min, max, step, show, onChange }: { label: string; value: number; min: number; max: number; step: number; show: string; onChange: (v: number) => void }) {
  return (
    <label className="block min-w-0 flex-1 text-sm">
      <span className="flex justify-between text-ash"><span>{label}</span><span className="text-bone tabular-nums">{show}</span></span>
      <input type="range" className="h-6 w-full accent-ember" aria-label={label} value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
