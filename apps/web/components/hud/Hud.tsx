"use client";

import { useEffect, useState } from "react";
import { ARMOR_VALUE, MAPS, MAX_HP, MODES, WEAPONS, type InvMsg } from "@dropzone/shared";
import { input } from "@/game/systems/input";
import { session } from "@/game/systems/session";
import { enterGameView, usePortrait, useTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame, type Feed } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import { SettingsForm } from "../screens/SettingsScreen";
import { Btn, FullscreenBtn, clock } from "../ui";
import { ItemImage, PickupCard, Taken } from "./items";
import MapView from "./MapView";
import { Board, Leaderboard, Progress } from "./Scores";
import { Dot, Scope } from "./Scope";
import TouchControls from "./TouchControls";

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export default function Hud() {
  const hud = useGame((s) => s.hud);
  const inv = useGame((s) => s.inv);
  const phase = useGame((s) => s.lobby?.phase);
  const dead = useGame((s) => s.dead);
  const mapOpen = useGame((s) => s.mapOpen);
  const showFps = useSettings((s) => s.showFps);
  const touch = useTouch();
  const board = useGame((s) => s.board);
  const alive = !dead, mode = MODES[hud.mode], royale = mode.royale;
  return (
    <div className="hud-shadow pointer-events-none absolute inset-0 z-10 font-display">
      {alive && <Scope />}
      {alive && hud.sighted && <Dot sight={hud.sight} hot={hud.onTarget} />}
      {touch && <TouchControls alive={alive} playing={phase === "playing"} />}
      {/* top centre: match */}
      <div className="absolute inset-x-0 top-4 flex flex-col items-center touch:top-[calc(var(--st)+6px)] tall:left-[116px] tall:right-1 tall:top-[calc(var(--st)+62px)]">
        <div className="flex items-center gap-5 bg-ink/60 px-5 py-1.5 text-xl font-semibold tabular-nums touch:gap-3 touch:px-3 touch:py-0.5 touch:text-base tall:gap-2 tall:whitespace-nowrap tall:px-2 tall:text-sm">
          {royale ? (
            <>
              <span data-testid="alive"><b className="text-2xl touch:text-lg">{hud.alive}</b> alive</span>
              <span className={hud.shrinking || hud.outside ? "text-ember" : ""}>{hud.zoneText}{hud.zoneText === "Zone closed" ? "" : ` ${clock(Math.ceil(hud.zoneTime))}`}</span>
              <span className="text-ash">{clock(hud.elapsed)}</span>
            </>
          ) : (
            <>
              <span className="text-ash tall:hidden">{mode.name}</span>
              <b className={`text-2xl touch:text-lg ${hud.timeLeft !== null && hud.timeLeft < 30 ? "text-ember" : ""}`} data-testid="time">{clock(hud.timeLeft === null ? hud.elapsed : Math.ceil(hud.timeLeft))}</b>
              <Progress hud={hud} />
            </>
          )}
        </div>
        <span className="mt-1 text-lg font-semibold tabular-nums touch:hidden">{POINTS[Math.round(hud.heading / 45) % 8]} {hud.heading}°</span>
        {hud.outside && alive && <p className="mt-2 bg-blood/85 px-4 py-1 text-xl font-semibold touch:mt-1 touch:px-3 touch:py-0.5 touch:text-base" role="alert">{!royale ? "You are leaving the arena. Turn back." : touch ? "Outside the safe zone. Follow the dotted line." : "You are outside the safe zone. Follow the dotted line on the map."}</p>}
      </div>

      {/* top right: feed, kills */}
      <div className="absolute right-4 top-4 flex flex-col items-end gap-1.5 touch:right-[calc(var(--sr)+64px)] touch:top-[calc(var(--st)+6px)]">
        {royale && <span className="bg-ink/60 px-4 py-1.5 text-xl font-semibold tabular-nums touch:px-3 touch:py-0.5 touch:text-base"><b className="text-2xl touch:text-lg">{hud.kills}</b> {touch ? (hud.kills === 1 ? "kill" : "kills") : hud.kills === 1 ? "elimination" : "eliminations"}</span>}
        <KillFeed />
      </div>
      {!royale && <div className="absolute left-4 top-4 touch:left-[calc(var(--sl)+120px)] touch:top-[calc(var(--st)+6px)] tall:left-[calc(var(--sl)+8px)] tall:top-[calc(var(--st)+118px)]"><Leaderboard hud={hud} touch={touch} /></div>}
      {showFps && <span className={`absolute left-4 text-base text-ash tabular-nums touch:text-sm ${royale ? "top-3 touch:left-[calc(var(--sl)+122px)] touch:top-[calc(var(--st)+30px)]" : "bottom-3 touch:bottom-auto touch:left-[calc(var(--sl)+10px)] touch:top-[calc(var(--st)+114px)] tall:left-[calc(var(--sl)+122px)] tall:top-[calc(var(--st)+100px)]"}`}>{hud.fps} fps, {hud.ping} ms</span>}

      {touch ? (
        <>
          <button type="button" aria-label="Open map" className="pointer-events-auto absolute left-[calc(var(--sl)+8px)] top-[calc(var(--st)+6px)] touch-none border border-ink/80" onPointerDown={() => useGame.getState().set({ mapOpen: true })}><MapView size={106} span={170} follow /></button>
          <button type="button" aria-label="Menu" className="pointer-events-auto absolute right-[calc(var(--sr)+8px)] top-[calc(var(--st)+6px)] flex size-12 flex-col items-center justify-center gap-1.5 bg-ink/60" onClick={() => input.pauseTouch()}>
            <i className="h-0.5 w-5 bg-bone" /><i className="h-0.5 w-5 bg-bone" /><i className="h-0.5 w-5 bg-bone" />
          </button>
        </>
      ) : <div className="absolute bottom-5 right-5 border border-ink/80"><MapView size={196} span={210} follow /></div>}

      {alive && phase !== "countdown" && hud.altitude === null && !hud.scoped && !hud.sighted && <Crosshair spread={hud.spread} aiming={hud.aiming} blocked={hud.blocked} hot={hud.onTarget} />}
      <HitMark />
      <Hurt />

      {phase === "countdown" && (
        <div className="absolute inset-x-0 top-[30%] text-center">
          <p className="text-2xl font-semibold touch:px-6 touch:text-lg">{royale ? "Steer toward buildings to find weapons" : mode.summary}</p>
          <p className="font-stencil text-[10rem] leading-none touch:text-8xl">{Math.max(1, Math.ceil(hud.zoneTime))}</p>
        </div>
      )}
      {phase === "playing" && alive && hud.safe && <p className="absolute inset-x-0 top-[60%] text-center text-xl font-semibold touch:text-base" data-testid="safe">Protected until you shoot</p>}
      {phase === "playing" && alive && hud.altitude !== null && <p className="absolute left-1/2 top-[64%] -translate-x-1/2 text-3xl font-semibold tabular-nums">{hud.altitude} m</p>}

      {alive && !touch && hud.loot && !hud.heal && (
        <div className="absolute left-1/2 top-[56%] ml-12 flex items-center gap-3 bg-ink/80 pr-5" data-testid="loot"><PickupCard /></div>
      )}
      {alive && (hud.reload > 0 || hud.heal > 0) && (
        <div className="absolute left-1/2 top-[66%] w-52 -translate-x-1/2 text-center text-lg font-semibold">
          {hud.heal > 0 ? "Using med kit" : "Reloading"}
          <div className="mt-1 h-1.5 bg-ink/70"><div className={`h-full ${hud.heal > 0 ? "bg-olive" : "bg-bone"}`} style={{ width: `${Math.min(100, (hud.heal || hud.reload) * 100)}%`, transition: "width 100ms linear" }} /></div>
        </div>
      )}

      {alive && <Taken />}

      {/* bottom: health and weapons */}
      {(alive || hud.watching) && (
        <div className="absolute bottom-5 left-1/2 w-[30rem] -translate-x-1/2 touch:bottom-[calc(var(--sb)+8px)] touch:w-[13rem] tall:w-[calc(100%-32px)] tall:max-w-sm">
          {alive && hud.nextGun && <p className="mb-1 text-center text-lg font-medium touch:text-sm">Next: {hud.nextGun}</p>}
          {alive && inv && <Weapons inv={inv} touch={touch} />}
          {(hud.armor > 0 || hud.helmet > 0) && (
            <div className="mb-1 flex gap-2">
              <Wear label="Helmet" value={hud.helmet} max={ARMOR_VALUE.helmet2} />
              <Wear label="Vest" value={hud.armor} max={ARMOR_VALUE.vest2} />
            </div>
          )}
          <div className="flex items-stretch gap-2">
            {alive && <Stance stance={hud.stance} />}
            <div className="relative h-8 flex-1 touch:h-6 border border-bone/40 bg-ink/65" role="meter" aria-label="Health" aria-valuenow={hud.hp} aria-valuemin={0} aria-valuemax={MAX_HP}>
              <div className={`h-full transition-[width] duration-150 ${hud.hp > MAX_HP * 0.6 ? "bg-bone" : hud.hp > MAX_HP * 0.25 ? "bg-ember" : "bg-blood"}`} style={{ width: `${(hud.hp / MAX_HP) * 100}%` }} />
              <span className="absolute inset-0 flex items-center justify-center text-lg touch:text-sm font-bold tabular-nums text-ink mix-blend-normal [text-shadow:0_0_4px_#e9e6da,0_0_2px_#e9e6da]" data-testid="hp">{hud.hp}</span>
            </div>
          </div>
        </div>
      )}

      {dead && (
        <div className="absolute inset-x-0 top-[16%] px-4 text-center">
          <p className="font-stencil text-7xl leading-none touch:text-5xl">ELIMINATED</p>
          <p className="mt-2 text-2xl font-semibold touch:text-lg">{dead.weapon === "zone" ? "The zone got you" : dead.weapon === "fall" ? "You fell" : dead.by ? `${dead.by} got you with ${dead.weapon in WEAPONS ? WEAPONS[dead.weapon as "rifle"].name : dead.weapon}` : ""}. {dead.place > 0 && <>You placed {ordinal(dead.place)}.</>}</p>
          {dead.back && phase === "playing" && <p className="mt-6 text-3xl font-semibold tabular-nums touch:mt-2 touch:text-xl" data-testid="back">Back in {Math.max(1, Math.ceil(hud.back))}</p>}
          {hud.watching && !dead.back && phase === "playing" && <p className="mt-6 text-xl touch:mt-2 touch:text-lg">Watching <b>{hud.watching}</b>.{!touch && " Press A or D to switch."}</p>}
        </div>
      )}
      {board && !royale && !mapOpen && <Board hud={hud} />}
      {mapOpen && (
        <div className="absolute inset-0 flex items-center justify-center bg-ink/55 touch:pointer-events-auto" onPointerDown={() => touch && useGame.getState().set({ mapOpen: false })}><MapView size={Math.min(window.innerHeight * 0.86, window.innerWidth * (touch ? 0.94 : 0.8))} span={MAPS[session.mapId].radius * 2 + 30} className="border-2 border-ink" /></div>
      )}
      {touch && <Sideways />}
      <Pause touch={touch} />
    </div>
  );
}

/** How much a vest or helmet can still take. */
function Wear({ label, value, max }: { label: string; value: number; max: number }) {
  return (
    <div className={`flex-1 ${value ? "" : "opacity-40"}`} role="meter" aria-label={label} aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
      <p className="flex justify-between text-sm font-medium leading-4 touch:text-xs touch:leading-3"><span>{label}</span><span className="tabular-nums">{value}</span></p>
      <div className="mt-0.5 h-1.5 bg-ink/70"><div className="h-full bg-[#8fb2c9]" style={{ width: `${Math.min(100, (value / max) * 100)}%` }} /></div>
    </div>
  );
}

const FIGURE = ["M12 3a2 2 0 1 0 .01 0M12 8v8M8 11h8M12 16l-3 6M12 16l3 6", "M13 7a2 2 0 1 0 .01 0M12 11l-2 6h6v5M10 17l-3 5M12 13h5", "M4 15a2 2 0 1 0 .01 0M7 18h7l8 1M8 18l-2 3"];
function Stance({ stance }: { stance: 0 | 1 | 2 }) {
  return (
    <span className="flex w-9 items-center justify-center bg-ink/65 touch:w-7" role="img" aria-label={["Standing", "Crouched", "Lying down"][stance]} data-testid="stance" data-stance={stance}>
      <svg viewBox="0 0 24 24" className="h-7 w-7 touch:h-5 touch:w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d={FIGURE[stance]} /></svg>
    </span>
  );
}
const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

function Weapons({ inv, touch }: { inv: InvMsg; touch: boolean }) {
  const act = (a: "slot0" | "slot1" | "heal") => touch ? { onPointerDown: () => input.onAction?.(a), role: "button" } : {};
  const [, tick] = useState(0);
  // The magazine is predicted locally, ahead of the server's count.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 50); return () => clearInterval(t); }, []);
  return (
    <div className="mb-2 flex items-end gap-2 touch:pointer-events-auto touch:mb-1 touch:touch-none touch:gap-1">
      {inv.slots.map((s, i) => {
        const on = inv.active === i, w = s && WEAPONS[s.w];
        return (
          <div key={i} {...act(i ? "slot1" : "slot0")} aria-label={touch ? `Weapon ${i + 1}: ${w?.name ?? "empty"}` : undefined} className={`flex-1 px-3 py-1 touch:min-w-0 touch:px-2 touch:py-0.5 ${on ? "border-b-2 border-ember bg-ink/75" : "border-b-2 border-transparent bg-ink/45 text-ash"}`}>
            <p className="flex justify-between text-base font-medium touch:text-sm"><span className="truncate">{w?.name ?? "Empty"}</span><span className="text-ash touch:hidden">{i + 1}</span></p>
            <div className="flex h-8 items-center justify-between touch:h-6">
              <p className="whitespace-nowrap text-3xl font-bold leading-8 tabular-nums touch:text-xl touch:leading-6" data-testid={on ? "mag" : undefined}>{w?.ammo ? <>{session.mags[i]}<span className="text-xl font-medium text-ash touch:text-sm"> / {inv.ammo[w.ammo]}</span></> : ""}</p>
              {w && w.id !== "fists" && <ItemImage kind={w.id} className={`h-8 w-14 min-w-0 touch:hidden ${on ? "" : "opacity-60"}`} />}
            </div>
          </div>
        );
      })}
      <div {...act("heal")} aria-label={touch ? "Use med kit" : undefined} className={`w-20 bg-ink/60 px-3 py-1 touch:w-11 touch:px-2 touch:py-0.5 ${inv.medkits ? "" : "text-ash"}`}><p className="flex justify-between text-base font-medium touch:text-sm"><span>Med</span><span className="text-ash touch:hidden">H</span></p><p className="h-8 text-3xl font-bold leading-8 tabular-nums touch:h-6 touch:text-xl touch:leading-6">{inv.medkits}</p></div>
    </div>
  );
}

function Crosshair({ spread, aiming, blocked, hot }: { spread: number; aiming: boolean; blocked: boolean; hot: boolean }) {
  const g = Math.max(aiming ? 3 : 5, Math.min(90, spread)), l = aiming ? 6 : 9, col = hot ? "#e0402a" : "#fff";
  return (
    <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" width="240" height="240" viewBox="-120 -120 240 240" data-testid="crosshair" data-hot={hot} aria-hidden>
      {[["#000", 3.4, 0.45], [col, 1.7, 0.95]].map(([c, w, o]) => (
        <g key={String(c)} stroke={String(c)} strokeWidth={w} opacity={o}><path d={`M0 ${-g - l}V${-g}M0 ${g}V${g + l}M${-g - l} 0H${-g}M${g} 0H${g + l}`} /></g>
      ))}
      {/* something close by is in the way of the shot */}
      {blocked && !hot ? <path d="M-4 -4L4 4M-4 4L4 -4" stroke={col} strokeWidth="1.5" opacity="0.7" /> : <circle r="1.3" fill={col} />}
    </svg>
  );
}

function HitMark() {
  const hit = useGame((s) => s.hit);
  if (!hit) return null;
  // Never red: red at the crosshair means "you are on a player".
  const col = hit.killed ? "#ffd24a" : hit.head ? "#ffb45e" : "#fff";
  return (
    <svg key={hit.key} className="hit-pop absolute left-1/2 top-1/2" width="46" height="46" viewBox="-23 -23 46 46" aria-hidden>
      <path d="M0 -20V-8M0 8V20M-20 0H-8M8 0H20" stroke={col} strokeWidth={hit.killed ? 4 : 2.6} />
    </svg>
  );
}

function Hurt() {
  const hurt = useGame((s) => s.hurt);
  if (!hurt) return null;
  return (
    <div key={hurt.key} className="absolute inset-0" style={{ animation: "fade-out 900ms ease-out forwards" }}>
      <div className="absolute inset-0" style={{ background: `radial-gradient(ellipse at center, transparent 52%, rgb(150 26 14 / ${Math.min(0.62, 0.22 + hurt.dmg / 70)}))` }} />
      {hurt.angle !== null && (
        <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" width="380" height="380" viewBox="-190 -190 380 380" style={{ rotate: `${(hurt.angle * 180) / Math.PI}deg` }} aria-hidden>
          <path d="M-46 -150A157 157 0 0 1 46 -150L0 -172Z" fill="#c8432f" opacity="0.9" />
        </svg>
      )}
    </div>
  );
}

function KillFeed() {
  const feed = useGame((s) => s.feed);
  const me = useGame((s) => s.me);
  const line = (f: Feed) => f.weapon === "zone" ? "died outside the zone" : f.weapon === "fall" ? "fell" : f.weapon === "left" ? "left the match" : null;
  return (
    <ul className="flex flex-col items-end gap-1" aria-live="polite">
      {feed.map((f) => (
        <li key={f.key} className={`px-3 py-0.5 text-lg font-medium touch:px-2 touch:py-0 touch:text-sm ${f.killerId === me || f.victimId === me ? "bg-ember/85 text-ink [text-shadow:none]" : "bg-ink/60"}`}>
          {f.killer && !line(f) ? <><b>{f.killer}</b> <span className="opacity-75">{f.weapon in WEAPONS ? WEAPONS[f.weapon as "rifle"].name : ""}{f.head ? " headshot" : ""}</span> <b>{f.victim}</b></> : <><b>{f.victim}</b> {line(f)}</>}
        </li>
      ))}
    </ul>
  );
}

/** Landscape gives both thumbs room. Browsers that allow it rotate by themselves; the rest get asked. */
function Sideways() {
  const portrait = usePortrait();
  const [stay, setStay] = useState(false);
  if (!portrait || stay) return null;
  return (
    <div className="pointer-events-auto absolute inset-0 z-20 flex flex-col items-center justify-center gap-5 bg-ink/85 px-8 text-center font-text [text-shadow:none]" data-testid="sideways">
      <svg width="96" height="72" viewBox="0 0 96 72" fill="none" stroke="#e9e6da" strokeWidth="3" aria-hidden><rect x="6" y="20" width="72" height="40" rx="5" /><path d="M66 36v8" /><path d="M58 8a30 30 0 0 1 32 20M90 14v14H76" stroke="#d9813a" /></svg>
      <h2 className="font-display text-3xl font-bold uppercase">Turn your phone sideways</h2>
      <p className="text-ash">The match has started. Landscape gives your thumbs room and shows more of the map.</p>
      <Btn onClick={() => { setStay(true); void enterGameView(); }}>Keep playing upright</Btn>
    </div>
  );
}

function Pause({ touch }: { touch: boolean }) {
  const paused = useGame((s) => s.paused);
  const [settings, setSettings] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!paused) { setSettings(false); setSure(false); } }, [paused]);
  if (!paused) return null;
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center bg-ink/60 touch:justify-center font-text [text-shadow:none]">
      <div className="panel ml-10 max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto p-7 touch:mx-4 touch:max-h-[94dvh] touch:overscroll-contain touch:p-5 short:space-y-2" data-scroll>
        <h2 className="mb-4 font-display text-4xl font-bold uppercase short:mb-2 short:text-2xl">{settings ? "Settings" : "Menu"}</h2>
        {settings ? <><SettingsForm /><Btn className="mt-4 w-full" onClick={() => setSettings(false)}>Back</Btn></> : (
          <>
            <Btn main className="h-14 w-full text-2xl" onClick={() => input.lock()}>{touch ? "Resume" : "Click to play"}</Btn>
            <p className="pb-2 text-ash">The match keeps running while this is open.</p>
            <Btn className="w-full" onClick={() => setSettings(true)}>Settings</Btn>
            <FullscreenBtn className="w-full" />
            {sure ? <Btn className="w-full !border-blood !bg-blood" onClick={() => void net.leave()}>Leave for good? You will be eliminated</Btn> : <Btn className="w-full" onClick={() => setSure(true)}>Leave match</Btn>}
          </>
        )}
      </div>
    </div>
  );
}
