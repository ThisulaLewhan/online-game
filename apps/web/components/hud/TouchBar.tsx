"use client";

import { useEffect, useState } from "react";
import { AMMO, WEAPONS, spareOf, tunedName, type InvMsg } from "@dropzone/shared";
import { input, type Action } from "@/game/systems/input";
import { session } from "@/game/systems/session";
import { HELD_NAME, throwables, type Held } from "@/lib/throwables";
import { useGame } from "@/stores/game";
import type { Layout } from "@/lib/controls";
import { Moved } from "./TouchControls";
import { ItemImage } from "./items";

const BOX = "pointer-events-auto relative h-[52px] touch-none bg-ink/55 border";
const edge = (on: boolean) => (on ? "border-[#e3c04a]" : "border-transparent");
const Count = ({ n }: { n: number }) => <b className="absolute bottom-0 right-1 text-sm font-bold leading-4 tabular-nums">{n}</b>;

/** On a phone: med kits, both guns with their pictures, and whatever can be thrown. A tap uses it. */
export default function TouchBar({ l, inv, held, riding }: { l: Layout | null; inv: InvMsg; held: Held | null; riding: boolean }) {
  const pick = useGame((s) => s.hud.pick), list = throwables(inv, riding), choice = list.find((o) => o.k === (held ?? pick)) ?? list[0];
  const act = (a: Action) => ({ onPointerDown: () => input.onAction?.(a) }), [, tick] = useState(0);
  // The magazine is predicted locally, ahead of the server's count.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 50); return () => clearInterval(t); }, []);
  return (
    <>
      <Moved id="med" l={l}><button type="button" {...act("heal")} aria-label={`Use med kit, ${inv.medkits} left`} className={`${BOX} w-[44px] border-transparent`}>
        <ItemImage kind="medkit" className={`mx-auto h-[40px] w-[40px] !object-cover ${inv.medkits ? "" : "opacity-35 grayscale"}`} /><Count n={inv.medkits} />
      </button></Moved>
      <Moved id="guns" l={l} className="flex gap-1">      {inv.slots.map((s, i) => {
        const on = inv.active === i && !held, w = s && WEAPONS[s.w], left = spareOf(inv, i);
        return (
          <button key={i} type="button" {...act(i ? "slot1" : "slot0")} aria-label={`Weapon ${i + 1}: ${w ? tunedName(w.name, s?.up) : "empty"}`} aria-pressed={on} className={`${BOX} min-w-0 flex-1 ${edge(on)}`}>
            {on && <i className="absolute left-0 top-0 border-[5px] border-b-transparent border-l-[#e3c04a] border-r-transparent border-t-[#e3c04a]" />}
            {w && w.id !== "fists" && <ItemImage kind={w.id} className={`absolute inset-x-0.5 -top-0.5 h-[40px] w-[calc(100%-4px)] !object-cover ${on ? "brightness-[1.9] contrast-[.9]" : "opacity-70 brightness-[1.6] contrast-[.9]"}`} />}
            {!!s?.up && <span className="absolute right-1 top-0 text-[11px] font-bold leading-4 text-ember">Mk {s.up + 1}</span>}
            {w?.ammo && (
              <span className="absolute inset-x-1 bottom-0 flex items-baseline justify-between whitespace-nowrap leading-4">
                <span className="text-xs font-medium tabular-nums" data-testid={on ? "mag" : undefined}><b className="text-base font-bold leading-4">{session.mags[i]}</b>/{left}</span>
                <span className={`text-[11px] font-medium ${left ? "text-ash" : "text-ember"}`} data-testid={on ? "calibre" : undefined}>{s?.own !== undefined ? "own" : AMMO[w.ammo].name.replace(" mm", "").replace("gauge", "ga")}</span>
              </span>
            )}
          </button>
        );
      })}</Moved>
      {choice && (
        <Moved id="throw" l={l}>        <button type="button" {...act("hand")} data-testid="throw" aria-pressed={!!held} aria-label={held ? `${HELD_NAME[held]} in hand. Tap for the next` : `Take ${HELD_NAME[choice.k].toLowerCase()} in hand, ${choice.n} left`} className={`${BOX} w-[44px] ${edge(!!held)}`}>
          <ItemImage kind={choice.k} className="mx-auto mt-1.5 h-[40px] w-[40px] !object-cover brightness-[1.35]" /><Count n={choice.n} />
          {/* one mark for every kind in the bag, since another tap goes on to the next */}
          {list.length > 1 && <span className="absolute inset-x-0 top-1 flex justify-center gap-1">{list.map((o) => <i key={o.k} className={`h-0.5 w-1.5 ${o.k === choice.k ? "bg-bone" : "bg-bone/35"}`} />)}</span>}
        </button></Moved>
      )}
    </>
  );
}
