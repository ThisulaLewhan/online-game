"use client";

import { useEffect, useState } from "react";
import { sfx } from "@/game/audio";
import { ZOMBIE_GUIDE, ZOMBIE_HOURS } from "@/lib/zombieGuide";
import { WAVE_GUIDE } from "@/lib/waveGuide";
import ZombieKinds from "../ZombieKinds";

const SHOWN_MS = 20000;

/** In the lobby while zombies are switched on: a short guide that closes by itself, and a button that brings it back. */
export default function NightGuide({ waves }: { waves: boolean }) {
  const [open, setOpen] = useState(true), [asked, setAsked] = useState(false), [tips, setTips] = useState(false);
  useEffect(() => {
    if (!open || asked) return;
    const t = setTimeout(() => setOpen(false), SHOWN_MS);
    return () => clearTimeout(t);
  }, [open, asked]);
  const turn = () => { sfx.ui(); setAsked(true); setOpen(!open); };
  const show = (t: boolean) => { sfx.ui(); setAsked(true); setTips(t); };
  return (
    <>
      <button type="button" aria-expanded={open} aria-controls="night-guide" onClick={turn} className={`flex h-12 min-w-14 flex-col items-center justify-center px-2 desk:h-14 desk:flex-row desk:gap-2.5 desk:px-4 ${open ? "bg-steel" : "bg-ink/75 hover:bg-steel active:bg-steel"}`}>
        <svg viewBox="0 0 24 24" className="size-[1.375rem]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M20 14.500A8.500 8.500 0 0 1 9.500 4 8.500 8.500 0 1 0 20 14.500z" /></svg>
        <span className="text-xs leading-tight desk:font-display desk:text-lg desk:font-semibold">Guide</span>
      </button>
      {open && (
        <aside id="night-guide" data-testid="night-guide" className="absolute right-0 top-full z-20 mt-1.5 w-[20rem] border-l-4 border-ember bg-ink/90 pb-2 pl-3 desk:w-[23rem] desk:pb-4 desk:pl-4">
          <h2 className="hidden pt-3 font-display text-2xl font-bold leading-tight desk:block">{waves ? "Zombie waves" : ZOMBIE_HOURS}</h2>
          <div className="mb-1.5 flex desk:mb-3">
            {[false, true].map((k) => <button key={String(k)} type="button" aria-pressed={tips === k} onClick={() => show(k)} className={`h-11 flex-1 border-b-2 font-display text-base font-semibold desk:text-lg ${tips === k ? "border-ember" : "border-steel text-ash hover:bg-steel active:bg-steel"}`}>{k ? "How to survive" : "The zombies"}</button>)}
            <button type="button" aria-label="Close the guide" onClick={turn} className="flex size-11 shrink-0 items-center justify-center hover:bg-steel active:bg-steel"><svg viewBox="0 0 20 20" className="size-5" fill="none" stroke="currentColor" strokeWidth="2.500" aria-hidden><path d="M4 4l12 12M16 4L4 16" /></svg></button>
          </div>
          {!tips ? <ZombieKinds small waves={waves} /> : <ul className="space-y-0.5 pr-3 text-sm leading-tight desk:space-y-2 desk:text-base desk:leading-snug [&>li:nth-child(n+7)]:hidden touch:[&>li:nth-child(n+5)]:hidden max-[740px]:[&>li:nth-child(n+4)]:hidden">
            {(waves ? WAVE_GUIDE : ZOMBIE_GUIDE).map(([what, why]) => <li key={what}><b className="font-display text-base font-semibold desk:text-lg">{what}.</b> <span className="text-ash">{why}</span></li>)}
          </ul>}
        </aside>
      )}
    </>
  );
}
