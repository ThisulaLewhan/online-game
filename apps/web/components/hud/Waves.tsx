"use client";

import { useEffect, useRef, useState } from "react";
import { PERKS, PERK_IDS, hasPerk, isBossWave } from "@dropzone/shared";
import type { Use, WaveInfo } from "@/stores/game";

const PERK_COLORS = { wind: "#8fe3ea", skin: "#ff9b7d", hands: "#ffd873", hard: "#c9ec85" };
/** Points with a gap at the thousands, so that prices can be compared at a glance. */
export const points = (n: number) => n.toLocaleString("en-US");

/** Which wave, how many are left, and what there is to spend. */
export function WaveLine({ w }: { w: WaveInfo }) {
  return (
    <>
      <span data-testid="wave">Wave <b className="text-2xl touch:text-lg">{w.n}</b>{w.goal > 0 && <span className="text-ash"> of {w.goal}</span>}</span>
      {w.wait !== null ? <span className="text-ember" data-testid="wave-wait">starts in <b className="text-2xl touch:text-lg">{Math.max(1, Math.ceil(w.wait))}</b></span> : <span data-testid="wave-left"><b className="text-2xl touch:text-lg">{w.left}</b> left</span>}
      <span className="text-[#ffd873]" data-testid="points"><b className="text-2xl touch:text-lg">{points(w.points)}</b> {w.points === 1 ? "point" : "points"}</span>
    </>
  );
}

/** Under that line: the warden's health, what runs for everybody right now, and the own machines. */
export function WaveState({ w }: { w: WaveInfo }) {
  const runs = ([["Double points", w.double], ["One hit", w.onehit]] as const).filter(([, t]) => t > 0), perks = PERK_IDS.filter((id) => hasPerk(w.perks, id));
  return (
    <>
      {w.boss > 0 && (
        <div className="mt-1 w-[26rem] max-w-[60vw] touch:w-60" role="meter" aria-label="Health of the warden" aria-valuenow={w.boss} aria-valuemin={0} aria-valuemax={100} data-testid="boss">
          <p className="text-center text-xl font-bold leading-tight touch:text-sm">The Warden</p>
          <div className="h-2.5 border border-bone/40 bg-ink/70 touch:h-1.5"><i className="block h-full bg-blood transition-[width] duration-150" style={{ width: `${w.boss}%` }} /></div>
        </div>
      )}
      {(runs.length > 0 || perks.length > 0) && (
        <ul className="mt-1 flex gap-1.5 text-base font-semibold leading-tight touch:gap-1 touch:text-xs" data-testid="running">
          {runs.map(([name, t]) => <li key={name} className="relative bg-ember px-2 pb-1 pt-0.5 text-ink [text-shadow:none]">{name}<i className="absolute bottom-0 left-0 h-[3px] bg-ink" style={{ width: `${t * 100}%` }} /></li>)}
          {perks.map((id) => <li key={id} className="border-b-[3px] bg-ink/70 px-2 pt-0.5" style={{ borderColor: PERK_COLORS[id] }}>{PERKS[id].name}</li>)}
        </ul>
      )}
    </>
  );
}

/** Says for a moment that a wave begins or is over. */
export function WaveCall({ w }: { w: WaveInfo }) {
  const fight = w.wait === null, was = useRef(fight), [say, setSay] = useState<[string, string] | null>(null);
  useEffect(() => {
    if (was.current === fight) return;
    was.current = fight;
    setSay(fight ? [`WAVE ${w.n}`, isBossWave(w.n) ? "The Warden is with them" : ""] : [`WAVE ${w.n - 1} SURVIVED`, "Buy, open gates and board up the windows"]);
  }, [fight, w.n]);
  useEffect(() => { if (!say) return; const t = setTimeout(() => setSay(null), 3200); return () => clearTimeout(t); }, [say]);
  if (!say) return null;
  return (
    <div className="slide-in absolute inset-x-0 top-[21%] text-center touch:top-[36%]" role="status" data-testid="wave-call">
      <p className="font-stencil text-7xl leading-none touch:text-4xl">{say[0]}</p>
      {say[1] && <p className="mt-1 text-2xl font-semibold touch:text-base">{say[1]}</p>}
    </div>
  );
}

/** Points that were just earned, beside the crosshair. Quick hits add up to one number. */
export function Gain({ total }: { total: number }) {
  const was = useRef(total), [sum, setSum] = useState(0);
  useEffect(() => {
    const more = total - was.current; was.current = total;
    if (more > 0) setSum((n) => n + more); else if (more < 0) setSum(0);
  }, [total]);
  useEffect(() => { if (!sum) return; const t = setTimeout(() => setSum(0), 900); return () => clearTimeout(t); }, [sum]);
  return sum ? <b className="absolute left-1/2 top-[45%] ml-12 text-2xl tabular-nums text-[#ffd873] touch:ml-9 touch:text-lg" data-testid="gain">+{points(sum)}</b> : null;
}

/** What the use key does here, and what it costs or why it cannot be done. */
export function UseText({ u }: { u: Use }) {
  return (
    <>
      <span className={u.why || u.poor ? "opacity-70" : ""}>{u.text}</span>
      {u.why ? <span className="ml-2 text-ash touch:ml-0 touch:block">{u.why}</span> : !!u.price && <span className={`ml-2 whitespace-nowrap tabular-nums touch:ml-0 touch:block ${u.poor ? "text-[#ff7a5c]" : "text-[#ffd873]"}`}>{points(u.price)} points</span>}
    </>
  );
}
