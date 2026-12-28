import { AMMO, MAIN_GUNS, SIDEARMS, SIGHTS, WEAPONS, shown, type GunId, type Loadout } from "@dropzone/shared";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import { sfx } from "@/game/audio";
import { Btn } from "../ui";
import { ItemImage } from "./items";

/**
 * Main gun and sidearm, in the modes where everybody picks their own. It opens by itself before the match, with the weapons of last time already chosen, and
 * again on request. Every tap counts at once, so running out of time loses nothing.
 */
export default function LoadoutPanel({ start, back, touch }: { /** seconds until the match starts */ start: number | null; /** seconds until this player returns */ back: number | null; touch: boolean }) {
  const kit = useSettings((s) => s.kit), left = start ?? back;
  const choose = (next: Loadout) => { sfx.ui(); useSettings.getState().set({ kit: next }); net.send("kit", next); };
  const done = () => { if (start !== null) net.send("kitReady"); useGame.getState().set({ kitOpen: false }); };
  const card = (g: GunId, on: boolean, next: Loadout) => (
    <button key={g} type="button" role="radio" aria-checked={on} onClick={() => choose(next)} data-gun={g}
      className={`flex min-h-0 min-w-0 flex-col items-center justify-center border-2 px-2 py-1 ${on ? "border-ember bg-steel" : "border-transparent bg-coal hover:bg-steel active:bg-steel"}`}>
      <ItemImage kind={g} className="min-h-0 w-full flex-1 desk:max-h-20" />
      <span className="w-full truncate text-center font-display text-lg font-semibold leading-tight desk:text-xl">{WEAPONS[g].name}</span>
      <span className="w-full truncate text-center text-sm leading-tight text-ash short:hidden">{WEAPONS[g].kind}</span>
    </button>
  );
  const w = WEAPONS[kit[0]];
  const facts = [["Damage", w.pellets > 1 ? `${w.pellets} x ${shown(w.damage)}` : shown(w.damage)], ["Rounds a minute", Math.round(60000 / w.interval)], ["Magazine", w.mag], ["Sight", SIGHTS[w.sight].name], ["Bullets", w.ammo ? AMMO[w.ammo].name : ""]];
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex items-center justify-center bg-ink/80 font-text [text-shadow:none]" role="dialog" aria-label="Choose your weapons" data-testid="loadout">
      <div className="flex h-full w-full max-w-6xl flex-col gap-2 pb-[calc(var(--sb)+8px)] pl-[calc(var(--sl)+12px)] pr-[calc(var(--sr)+12px)] pt-[calc(var(--st)+8px)] desk:h-auto desk:gap-4 desk:p-6">
        <header className="flex items-baseline justify-between gap-4">
          <h2 className="font-display text-2xl font-bold uppercase leading-none desk:text-4xl">Choose your weapons</h2>
          <p className="font-display text-xl font-semibold leading-none tabular-nums desk:text-2xl" data-testid="kit-time">{left === null ? "For your next life" : <>{start !== null ? "Starts in" : "Back in"} <b className={left < 5 ? "text-ember" : ""}>{Math.max(1, Math.ceil(left))}</b></>}</p>
        </header>
        <div className="flex min-h-0 flex-1 gap-2 desk:gap-4">
          <div role="radiogroup" aria-label="Main gun" className="grid min-h-0 flex-1 grid-cols-4 grid-rows-3 gap-1.5 desk:auto-rows-[8.5rem] desk:grid-rows-none desk:gap-2">
            {MAIN_GUNS.map((g) => card(g, kit[0] === g, [g, kit[1]]))}
          </div>
          <div className="flex w-40 shrink-0 flex-col gap-1.5 desk:w-64 desk:gap-2">
            <div role="radiogroup" aria-label="Sidearm" className="grid min-h-0 flex-1 grid-rows-2 gap-1.5 desk:flex-none desk:auto-rows-[8.5rem] desk:grid-rows-none desk:gap-2">
              {SIDEARMS.map((g) => card(g, kit[1] === g, [kit[0], g]))}
            </div>
            {!touch && <dl className="flex-1 bg-coal px-4 py-2 text-base" data-testid="facts">{facts.map(([k, v]) => <div key={k} className="flex justify-between gap-3 leading-snug"><dt className="text-ash">{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}</dl>}
          </div>
        </div>
        <div className="flex justify-end"><Btn main className="h-12 w-40 text-2xl desk:h-14 desk:w-64" onClick={done}>{start !== null ? "Ready" : "Done"}</Btn></div>
      </div>
    </div>
  );
}
