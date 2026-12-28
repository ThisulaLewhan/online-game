"use client";

import { useEffect, useMemo, useRef, useState, type PointerEvent } from "react";
import { createPortal } from "react-dom";
import { ALPHA, CONTROL_IDS, CONTROL_NAMES, HUD_SIZE, SIZE, clashes, defaultLayout, boxOf, fit, isHud, isStrip, mirror, placeAt, reserved, settle, type ControlId, type Layout, type Place } from "@/lib/controls";
import { layoutFor, useControls } from "@/stores/controls";
import { Face, spot, useFrame } from "../hud/TouchControls";
import { Btn, Choice, TurnPhone } from "../ui";
import { usePortrait } from "@/lib/device";


/** Names that fit into the small boxes. */
const SHORT: Partial<Record<ControlId, string>> = { med: "Med", throw: "Throw", progress: "Reload and heal" };

/** Everything on the play screen can be dragged where the player wants it, up to the edge of the glass. The game is played sideways, so upright it only asks to turn. */
export default function ControlsEditor({ onClose }: { onClose: () => void }) {
  const frame = useRef<HTMLDivElement>(null), at = useFrame(frame);
  const saved = useControls(), portrait = usePortrait();
  const [left, setLeft] = useState(saved.left);
  /** null means untouched since opening or resetting */
  const [edit, setEdit] = useState<{ shape: string; l: Layout } | null>(null);
  const [plain, setPlain] = useState(false);
  const [sel, setSel] = useState<ControlId | null>(null);
  /** the panel folded up, to reach controls underneath it */
  const [folded, setFolded] = useState(false);
  const [drag, setDrag] = useState<{ id: ControlId; pointer: number; dx: number; dy: number; v: Place; bad: boolean } | null>(null);

  const start = useMemo(() => {
    if (!at) return null;
    const l = plain ? defaultLayout(at.shape, left, at.f) : left === saved.left ? layoutFor(at.shape, left, saved.moved, at.f) : mirror(layoutFor(at.shape, saved.left, saved.moved, at.f));
    return fit(l, at.f);
  }, [at, plain, left, saved.left, saved.moved]);
  const l = edit && edit.shape === at?.shape ? edit.l : start;
  const no = useMemo(() => (at ? reserved(at.f) : []), [at]);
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
    const r = frame.current!.getBoundingClientRect(), v = placeAt(drag.id, drag.v, e.clientX - r.left + drag.dx, e.clientY - r.top + drag.dy, at.f);
    setDrag({ ...drag, v, bad: clashes(drag.id, v, l, at.f, no) });
  };
  const up = (e: PointerEvent) => {
    if (!at || !l || drag?.pointer !== e.pointerId) return;
    const v = settle(drag.id, drag.v, l, at.f, no);
    if (v && (v.x !== l[drag.id].x || v.y !== l[drag.id].y || v.side !== l[drag.id].side || v.top !== l[drag.id].top)) change(drag.id, v);
    setDrag(null);
  };
  const resize = (size: number) => {
    if (!at || !l) return;
    if (sel) { const v = settle(sel, { ...l[sel], size }, l, at.f, no); if (v) change(sel, v); return; }
    const d = defaultLayout(at.shape, left, at.f);
    const all = Object.fromEntries(CONTROL_IDS.map((k) => [k, { ...l[k], size: Math.round(Math.min(SIZE[k][1], Math.max(SIZE[k][0], (d[k].size * size) / 100))) }])) as Layout;
    setEdit({ shape: at.shape, l: fit(all, at.f) });
  };
  const fade = (alpha: number) => { if (at && l) { if (sel) change(sel, { ...l[sel], alpha }); else setEdit({ shape: at.shape, l: Object.fromEntries(CONTROL_IDS.map((k) => [k, { ...l[k], alpha }])) as Layout }); } };
  const hand = (v: boolean) => { if (v === left) return; if (edit) setEdit({ ...edit, l: mirror(edit.l) }); setLeft(v); };
  const save = () => { if (!at || !l) return; saved.save(at.shape, left, edit && edit.shape === at.shape ? l : plain ? null : (saved.moved[at.shape] ? l : null)); onClose(); };

  const size = !l || !at ? 0 : sel ? Math.round(l[sel].size) : Math.round((CONTROL_IDS.reduce((a, k) => a + l[k].size / defaultLayout(at.shape, left, at.f)[k].size, 0) / CONTROL_IDS.length) * 100);
  const alpha = !l ? 1 : sel ? l[sel].alpha : CONTROL_IDS.reduce((a, k) => a + l[k].alpha, 0) / CONTROL_IDS.length;
  return createPortal(
    <div className="fixed inset-0 z-50 touch-none select-none bg-ink font-text text-bone" data-testid="controls-editor" role="dialog" aria-label="Customize controls" onPointerDown={() => setSel(null)} onContextMenu={(e) => e.preventDefault()}>
      <div ref={frame} className="touch-frame">
        {no.map((b) => <div key="aim" data-testid="zone" className="flex items-center justify-center text-sm text-ash" style={{ position: "absolute", left: b.x, top: b.y, width: b.w, height: b.h, pointerEvents: "none" }} aria-hidden><svg viewBox="0 0 20 20" className="size-8 stroke-ash"><path d="M10 2v5M10 13v5M2 10h5M13 10h5" /></svg></div>)}
        {l && CONTROL_IDS.map((id) => {
          const mine = drag?.id === id, v = mine ? drag.v : l[id];
          return (
            <div key={id} role="button" aria-label={CONTROL_NAMES[id]} data-control={id} aria-pressed={sel === id} onPointerDown={down(id)} onPointerMove={move} onPointerUp={up} onPointerCancel={up}
              className={`${isHud(id) ? "flex items-center justify-center overflow-hidden border border-bone/40 bg-steel/80 px-0.5 text-center" : isStrip(id) ? "touch-card justify-center !bg-steel/80" : id === "stick" ? "touch-base flex items-center justify-center" : `touch-pad ${id === "fire" ? "touch-pad-big" : ""}`} cursor-move`}
              style={{ ...spot(id, v), position: "absolute", outline: mine && drag.bad ? "3px solid #c8432f" : sel === id ? "3px solid #d9813a" : undefined, outlineOffset: 2, zIndex: mine ? 2 : 1 }}>
              {isHud(id) ? <span className="font-semibold leading-tight" style={{ fontSize: Math.max(10, Math.min(14, (v.size / HUD_SIZE[id][1]) * 13)) }}>{SHORT[id] ?? CONTROL_NAMES[id]}</span> : isStrip(id) ? <span className="text-sm font-semibold">{id === "use" ? "Use" : "Pick up"}</span> : id === "stick" ? <span className="touch-knob" /> : <Face id={id} size={v.size} />}
            </div>
          );
        })}
      </div>

      {folded && !drag && <button type="button" className="btn absolute left-1/2 top-1/2 z-10 !h-9 -translate-x-1/2 -translate-y-1/2 !px-3 !text-base" onPointerDown={(e) => e.stopPropagation()} onClick={() => setFolded(false)}>{sel ? CONTROL_NAMES[sel] : "Size, reset, save"}</button>}
      {/* In the middle, where nothing can be placed anyway. It gets out of the way while something is dragged. */}
      <div data-scroll className={`panel absolute left-1/2 top-1/2 z-10 w-[min(26rem,calc(100vw-var(--sl)-var(--sr)-250px))] -translate-x-1/2 -translate-y-1/2 space-y-1.5 px-3 py-2 ${folded ? "hidden" : ""} ${drag ? "pointer-events-none opacity-0" : ""}`}
        style={{ touchAction: "auto" }} onPointerDown={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between gap-3">
          <p className="truncate font-display text-base font-semibold leading-tight" data-testid="selected">{sel ? CONTROL_NAMES[sel] : "Drag anything. All sizes:"}</p>
          <button type="button" className="h-8 shrink-0 px-2 text-sm text-ash underline underline-offset-4" onClick={() => setFolded(true)}>Hide panel</button>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex min-w-0 flex-1 gap-3">
            <Range label="Size" value={size} min={sel ? SIZE[sel][0] : 70} max={sel ? SIZE[sel][1] : 150} step={1} show={sel ? `${size}` : `${size}%`} onChange={resize} />
            <Range label="Opacity" value={alpha} min={ALPHA[0]} max={ALPHA[1]} step={0.05} show={`${Math.round(alpha * 100)}%`} onChange={fade} />
          </div>
        </div>
        <div className={"flex flex-wrap items-stretch gap-2"}>
          <div className={`[&_button]:h-9 [&_button]:text-base [&_button]:whitespace-nowrap [&_button]:px-1 [&_legend]:hidden basis-full`}><Choice<"r" | "l"> label="Hand" value={left ? "l" : "r"} options={[{ id: "r", name: "Right-handed" }, { id: "l", name: "Left-handed" }]} onChange={(v) => hand(v === "l")} /></div>
          <Btn className="!h-9 flex-1 !px-2 !text-base" onClick={() => { setPlain(true); setEdit(null); setSel(null); }}>Reset</Btn>
          <Btn className="!h-9 flex-1 !px-2 !text-base" onClick={onClose}>Cancel</Btn>
          <Btn main className="!h-9 flex-1 !px-2 !text-base" onClick={save}>Save</Btn>
        </div>
      </div>
      {portrait && <TurnPhone text="The controls are laid out for playing sideways."><Btn onClick={onClose}>Back</Btn></TurnPhone>}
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
