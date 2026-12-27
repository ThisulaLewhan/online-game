"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { SIGHTS, type SightId } from "@dropzone/shared";
import { glass } from "@/game/systems/glass";
import { useGame } from "@/stores/game";

const RED = "#ff4a2e";
const posts = (from: number) => <path strokeWidth="2.6" d={`M-100 0H${-from}M${from} 0H100M0 100V${from}`} />;
/** Marks at even steps along a line, `long` every fifth. */
const ticks = (n: number, step: number, long: number, short: number, down: boolean) =>
  Array.from({ length: n }, (_, i) => { const a = (i + 1) * step, h = (i + 1) % 5 ? short : long; return down ? `M${-h} ${a}H${h}` : `M${a} ${-h}V${h}M${-a} ${-h}V${h}`; }).join("");

/** Drawn in a 200 by 200 box whose edge is the edge of the glass. */
const RETICLE: Partial<Record<SightId, { r: number; dark: ReactNode; lit: ReactNode; dot: number }>> = {
  // a lit horseshoe, quick to find at close range
  x2: { r: 47, dot: 0.9, dark: <>{posts(46)}<path strokeWidth="0.7" d="M-46 0H-16M16 0H46M0 46V16" /></>, lit: <path strokeWidth="1.5" d="M-6.4 7.7A10 10 0 1 1 6.4 7.7" /> },
  // chevron with holdover bars for longer shots
  x4: { r: 43, dot: 0, dark: <>{posts(62)}<path strokeWidth="0.6" d="M-62 0H-9M9 0H62M0 62V9M-7 16H7M-5.4 24H5.4M-4 33H4M-2.8 43H2.8" /></>, lit: <path strokeWidth="1.3" d="M-5 6L0 0L5 6" /> },
  // mil dots
  x6: { r: 42, dot: 0.55, dark: <>{posts(56)}<path strokeWidth="0.45" d="M-56 0H-1.6M1.6 0H56M0 -100V-1.6M0 1.6V56" /><g fill="#0b0d09" stroke="none">{[10, 20, 30, 40, 50].flatMap((a) => [[a, 0], [-a, 0], [0, a], [0, -a]]).map(([x, y]) => <circle key={`${x},${y}`} cx={x} cy={y} r="1.05" />)}</g></>, lit: null },
  // fine hash marks, with rows for wind and drop below the centre
  x8: { r: 42, dot: 0.4, dark: <>{posts(76)}<path strokeWidth="0.32" d={`M-76 0H-1.4M1.4 0H76M0 -100V-1.4M0 1.4V76${ticks(17, 4, 2.6, 1.3, false)}${ticks(17, 4, 2.6, 1.3, true)}`} />
    <g fill="#0b0d09" stroke="none">{[20, 40, 60].flatMap((y, i) => Array.from({ length: 2 + i * 2 }, (_, k) => k + 1).flatMap((k) => [k * 6, -k * 6]).map((x) => <circle key={`${x},${y}`} cx={x} cy={y} r="0.45" />))}</g>
    <g fill="#0b0d09" stroke="none" fontSize="4" fontWeight="600">{[20, 40, 60].map((a) => <text key={a} x="4.6" y={a + 1.4}>{a / 4}</text>)}</g></>, lit: null },
};

/**
 * View through a magnified sight. The glass fades in as the eye reaches it, and the dark rim slides a little
 * against turns and shots, the way it does when an eye is not quite centred.
 */
export function Scope() {
  const on = useGame((s) => s.hud.scoped), sight = useGame((s) => s.hud.sight), hot = useGame((s) => s.hud.onTarget);
  const breath = useGame((s) => Math.round(s.hud.breath * 20) / 20), holding = useGame((s) => s.hud.holding);
  const rim = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!on) return;
    let raf = 0;
    const move = () => { raf = requestAnimationFrame(move); if (rim.current) rim.current.style.transform = `translate(${glass.x.toFixed(2)}vmin, ${glass.y.toFixed(2)}vmin) scale(${(1 + glass.kick).toFixed(3)})`; };
    move();
    return () => cancelAnimationFrame(raf);
  }, [on]);
  const last = useRef<SightId>("x4");
  if (on) last.current = sight;
  const id = on ? sight : last.current, look = RETICLE[id];
  if (!look) return null;
  const { r } = look, lit = hot ? RED : "#d8442c";
  return (
    <div className="scope absolute inset-0 overflow-hidden" data-testid={on ? "scope" : undefined} data-on={on} data-sight={id} aria-hidden>
      {/* tint and falloff of the glass itself */}
      <div className="absolute inset-0" style={{ background: `radial-gradient(circle at center, transparent 0, transparent ${r * 0.62}vmin, rgb(20 34 38 / 0.16) ${r * 0.86}vmin, rgb(6 9 8 / 0.62) ${r}vmin)` }} />
      <div ref={rim} className="absolute -inset-[30vmax]" style={{ background: `radial-gradient(circle at center, transparent 0, transparent ${r - 3.2}vmin, rgb(4 5 4 / 0.55) ${r - 1.4}vmin, #040504 ${r + 0.4}vmin)` }} />
      {/* the tube: a machined edge that catches some light at the top */}
      <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ width: `${r * 2 + 5}vmin`, height: `${r * 2 + 5}vmin`, boxShadow: "inset 0 0.35vmin 0.5vmin rgb(150 160 150 / 0.3), inset 0 0 0 1.1vmin #121411, inset 0 0 1vmin 1.6vmin #050605, 0 0 0 100vmax #050605" }} />
      <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full" style={{ width: `${r * 2}vmin`, height: `${r * 2}vmin` }} viewBox="-100 -100 200 200">
        <g fill="none" stroke="#e8ecdf" strokeOpacity="0.16" strokeWidth="1.2">{id !== "x2" && <path d="M-60 0H60M0 -60V60" />}</g>
        <g fill="none" stroke="#0b0d09">{look.dark}</g>
        <g fill="none" stroke={lit}>{look.lit}</g>
        {look.dot > 0 && <circle r={look.dot * (hot ? 1.5 : 1)} fill={lit} />}
        {hot && <Hot at={13} />}
      </svg>
      <div className="absolute flex flex-col items-start gap-1.5 text-2xl font-semibold leading-none text-bone/85 touch:text-base" style={{ left: `calc(50% + ${r * 0.8}vmin)`, top: `calc(50% + ${r * 0.72}vmin)` }}>
        <span data-testid="zoom">{SIGHTS[id].short}</span>
        {SIGHTS[id].zoom >= 4 && breath < 1 && <span className="h-1 w-16 bg-ink/70"><i className={`block h-full ${holding ? "bg-bone" : "bg-ember"}`} style={{ width: `${breath * 100}%` }} /></span>}
      </div>
    </div>
  );
}
const Hot = ({ at }: { at: number }) => <path d={`M${-at} ${-at + 5}V${-at}H${-at + 5}M${at - 5} ${-at}H${at}V${-at + 5}M${at} ${at - 5}V${at}H${at - 5}M${-at + 5} ${at}H${-at}V${at - 5}`} fill="none" stroke={RED} strokeWidth="1.6" />;

/** Reticle of the small sights. The sight itself is the 3D model on the gun. Red corners mean an opponent is under it. */
export function Dot({ sight, hot }: { sight: SightId; hot: boolean }) {
  return (
    <svg className="absolute left-1/2 top-1/2 h-[14vmin] w-[14vmin] -translate-x-1/2 -translate-y-1/2" viewBox="-50 -50 100 100" data-testid="dot" data-sight={sight} data-hot={hot} aria-hidden>
      {sight === "holo" && <><circle r="13" fill="none" stroke="#000" strokeOpacity="0.25" strokeWidth="3" /><circle r="13" fill="none" stroke={RED} strokeWidth="1.5" /><path d="M0 -17V-11M0 17V11M-17 0H-11M17 0H11" stroke={RED} strokeWidth="1.5" /></>}
      {sight !== "iron" && <circle r={sight === "holo" ? 2.8 : 5.4} fill={RED} fillOpacity="0.25" />}
      <circle r={sight === "holo" ? 1.5 : sight === "reddot" ? 3 : 0.9} fill={sight === "iron" ? (hot ? RED : "#fff") : RED} />
      {hot && <Hot at={22} />}
    </svg>
  );
}
