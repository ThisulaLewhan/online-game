"use client";

import { useEffect, useRef, useState } from "react";
import { Vector3 } from "three";
import { AMMO, ARMOR_VALUE, BREATH_S, DOWN_HP, MAX_CANS, MAX_FLARES, MAX_FRAGS, MAX_HP, MAX_MEDKITS, MAX_SMOKES, MAX_STONES, REJOIN_MS, carryMax, spareOf, hasZombies, tunedName, mayDrop, rulesOf, isAmmo, lootLabel, shown, WEAPONS, Z_NOTICE, type DropWhat, type InvMsg, type KillMsg } from "@dropzone/shared";
import { eye } from "@/game/systems/glass";
import { BAG, BAG_KEYS, input } from "@/game/systems/input";
import { numberOf } from "@/game/systems/pins";
import { mateColor } from "@/lib/mates";
import { session } from "@/game/systems/session";
import { usePortrait, useTouch } from "@/lib/device";
import { HINTS } from "@/lib/controlsHelp";
import { HELD_NAME, throwables, type Held } from "@/lib/throwables";
import { net } from "@/lib/net";
import { useGame, type Feed, type Hud as HudState } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import { SettingsForm } from "../screens/SettingsScreen";
import { sfx } from "@/game/audio";
import { ZOMBIE_GUIDE, ZOMBIE_HOURS } from "@/lib/zombieGuide";
import { holderOf } from "@/lib/sides";
import { BackBtn, Btn, FullscreenBtn, TurnPhone, clock } from "../ui";
import { Icon } from "./icons";
import { ItemImage, PickupCard, Taken } from "./items";
import LoadoutPanel from "./LoadoutPanel";
import MapView, { FullMap } from "./MapView";
import { Board, Leaderboard, Progress } from "./Scores";
import { Gain, UseText, WaveCall, WaveLine, WaveState } from "./Waves";
import { Dot, Scope } from "./Scope";
import TouchBar from "./TouchBar";
import TouchControls, { Moved, useLayout } from "./TouchControls";

/** The key map: always one line in the corner that says K opens it, and above that what the keys do right now. */
function Keys({ of, open, loadout, dark, team }: { of: keyof typeof HINTS; open: boolean; loadout?: boolean; dark?: boolean; /** jumps with others */ team?: boolean }) {
  const rows = [...HINTS[of], ...(team && of === "air" ? [["F", "Lead the jump"]] : []), ...(loadout && of === "foot" ? [["L", "Next guns"]] : []), ...(dark ? [["V", of === "driver" ? "Headlights" : "Head lamp"]] : [])], half = rows.length > 8 ? Math.ceil(rows.length / 2) : rows.length;
  return (
    <div className="absolute bottom-4 right-4 flex flex-col items-end gap-1.5">
    {open && <dl className="grid grid-flow-col gap-x-4 bg-ink/45 px-2.5 py-2 text-sm font-medium leading-none" style={{ gridTemplateRows: `repeat(${half}, auto)` }} data-testid="keys">
      {rows.map(([key, does]) => (
        <div key={key} className="flex items-center gap-2 py-[2.5px]"><dt className="min-w-[1.6rem] bg-bone/15 px-1 py-0.5 text-center text-[0.8125rem]">{key}</dt><dd className="whitespace-nowrap">{does}</dd></div>
      ))}
    </dl>}
    <p className="flex items-stretch bg-ink/70 text-base font-semibold leading-none" data-testid="key-map"><kbd className="flex w-8 items-center justify-center bg-bone font-bold text-ink [text-shadow:none]">K</kbd><span className="px-2.5 py-2">Key map</span></p>
    </div>
  );
}

const POINTS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

/** An hour before the zombies come. It stands for as long as the clock shows seven, ten to fifteen seconds. */
function Dusk() {
  useEffect(() => sfx.zone(true), []);
  return (
    <div className="mt-2 max-w-xl border-l-4 border-ember bg-ink/80 px-4 py-2 touch:mt-1 touch:px-2.5 touch:py-0.5" role="alert" data-testid="dusk">
      <b className="block text-2xl font-bold leading-tight text-ember touch:text-base touch:leading-tight">{ZOMBIE_HOURS}</b>
      <ul className="flex flex-wrap gap-x-4 text-lg font-medium leading-snug touch:gap-x-3 touch:text-sm touch:leading-tight">{ZOMBIE_GUIDE.slice(0, 3).map(([what]) => <li key={what}>{what}</li>)}</ul>
    </div>
  );
}

export default function Hud() {
  const hud = useGame((s) => s.hud);
  const inv = useGame((s) => s.inv), me = useGame((s) => s.me);
  const phase = useGame((s) => s.lobby?.phase), haunted = useGame((s) => !!s.lobby && hasZombies(s.lobby));
  const dead = useGame((s) => s.dead);
  const mapOpen = useGame((s) => s.mapOpen), kitOpen = useGame((s) => s.kitOpen), crew = useGame((s) => s.lobby?.players);
  const showFps = useSettings((s) => s.showFps), keyHints = useSettings((s) => s.keyHints);
  const touch = useTouch(), portrait = usePortrait();
  const board = useGame((s) => s.board), bag = useGame((s) => s.bag);
  const probe = useRef<HTMLDivElement>(null), l = useLayout(probe, touch && !portrait);
  const alive = !dead, mode = rulesOf(hud), royale = mode.royale;
  if (touch && portrait) return <TurnPhone text="DropZone is played in landscape. The match is running." />;
  const follows = !!hud.jump?.lead && !hud.jump.mine;
  const driving = hud.ride?.seat === 0, holder = hud.hold && holderOf({ mode: hud.mode, squad: hud.squad, players: hud.ranks }, hud.hold.team, me ?? "");
  const top = (
    <>
        <div className="flex items-center gap-5 bg-ink/60 px-5 py-1.5 text-xl font-semibold tabular-nums touch:gap-3 touch:px-3 touch:py-0.5 touch:text-base">
          {royale ? (
            <>
              <span data-testid="alive"><b className="text-2xl touch:text-lg">{hud.alive}</b> alive</span>
              <span className={hud.shrinking ? "text-[#7cc4ff]" : hud.zoneTime <= 30 && hud.zoneText !== "Zone closed" ? "text-ember" : ""}>{hud.zoneText}{hud.zoneText === "Zone closed" ? "" : ` ${clock(Math.ceil(hud.zoneTime))}`}</span>
              <span className="text-ash">{clock(hud.elapsed)}</span>
            </>
          ) : hud.wave ? <WaveLine w={hud.wave} /> : (
            <>
              <span className="text-ash">{mode.name}</span>
              {hud.mode !== "hold" && <b className={`text-2xl touch:text-lg ${hud.timeLeft !== null && hud.timeLeft < 30 ? "text-ember" : ""}`} data-testid="time">{clock(hud.timeLeft === null ? hud.elapsed : Math.ceil(hud.timeLeft))}</b>}
              <Progress hud={hud} />
            </>
          )}
        </div>
        {hud.wave && <WaveState w={hud.wave} />}
        {hud.hold && (
          <p className="mt-1 flex items-center gap-2 bg-ink/70 py-0.5 pl-1 pr-3 text-lg font-semibold tabular-nums touch:text-sm" data-testid="hold">
            <i className="h-5 w-2 touch:h-4" style={{ background: hud.hold.fight ? "#fff" : holder?.color ?? "#6b705f" }} />
            {hud.hold.fight ? "Contested" : holder ? `${holder.name} ${holder.name === "You" ? "hold" : "holds"} it` : "Nobody holds it"}
            {hud.hold.far > 0 && <span className="flex items-center gap-1"><svg viewBox="0 0 12 12" className="size-3.5" style={{ rotate: `${-hud.hold.turn}rad` }} aria-hidden><path d="M6 0l4.500 11L6 8.500 1.500 11z" fill="currentColor" /></svg>{hud.hold.far} m</span>}
            <span className="font-medium text-ash">moves in {hud.hold.left} {hud.hold.left === 1 ? "point" : "points"}</span>
          </p>
        )}
        <span className="mt-1 text-lg font-semibold tabular-nums touch:hidden">{POINTS[Math.round(hud.heading / 45) % 8]} {hud.heading}°</span>
        {hud.outside && alive && <p className="mt-2 bg-blood/85 px-4 py-1 text-xl font-semibold touch:mt-1 touch:px-3 touch:py-0.5 touch:text-base" role="alert">Outside the safe zone<svg viewBox="0 0 12 12" className="ml-3 mr-1.5 inline size-4 touch:size-3.5" style={{ rotate: `${-hud.way.turn}rad` }} aria-hidden><path d="M6 0l4.500 11L6 8.500 1.500 11z" fill="currentColor" /></svg>{hud.way.far} m</p>}
        {haunted && phase === "playing" && hud.day?.clock === "7:00 PM" && <Dusk />}
        {hud.fallen.map((p) => <p key={p.name} className="mt-1 flex items-center gap-2 bg-ink/70 px-3 py-0.5 text-lg font-semibold text-ember touch:text-sm" data-testid="fallen"><Icon id="heal" className="size-5 touch:size-4" />{p.name} is down, {p.far} m away</p>)}
        {touch && alive && hud.ride && !driving && <div className="mt-1 w-60"><Dash hud={hud} touch /></div>}
        {touch && alive && hud.nextGun && <p className="mt-1 text-sm font-medium">Next: {hud.nextGun}</p>}
    </>
  );
  const news = (
    <>
        {royale && <span className="bg-ink/60 px-4 py-1.5 text-xl font-semibold tabular-nums touch:px-3 touch:py-0.5 touch:text-base"><b className="text-2xl touch:text-lg">{hud.kills}</b> {touch ? (hud.kills === 1 ? "kill" : "kills") : hud.kills === 1 ? "elimination" : "eliminations"}</span>}
        <KillFeed />
    </>
  );
  const corner = (
    <>
        {touch ? <button type="button" aria-label="Open map" className="pointer-events-auto block touch-none border border-ink/80" onPointerDown={() => useGame.getState().set({ mapOpen: true })}><MapView size={106} span={royale ? 250 : 120} follow /></button> : <div className="border border-ink/80"><MapView size={210} span={royale ? 330 : 150} follow /></div>}
        {hud.day && !hud.wave && <p className="bg-ink/60 px-2 text-base font-medium leading-7 tabular-nums touch:px-1.5 touch:text-sm touch:leading-5" data-testid="clock">{hud.day.clock}</p>}
        <Leaderboard hud={hud} touch={touch} />
    </>
  );
  const vitals = (
    <>
          {!(touch && hud.ride) && (hud.armor > 0 || hud.helmet > 0) && (
            <div className="mb-1 flex gap-2">
              <Wear label="Helmet" value={hud.helmet} max={hud.lidLevel > 2 ? ARMOR_VALUE.helmet3 : ARMOR_VALUE.helmet2} />
              <Wear label="Vest" value={hud.armor} max={hud.vestLevel > 2 ? ARMOR_VALUE.vest3 : ARMOR_VALUE.vest2} />
            </div>
          )}
          <div className="relative flex items-stretch gap-2 touch:h-[24px]">
            {alive && <Stance stance={hud.stance} />}
            {alive && hud.noise !== null && <Noise far={hud.noise} />}
            <div className="relative h-8 flex-1 touch:h-[24px] border border-bone/40 bg-ink/65" role="meter" aria-label="Health" aria-valuenow={hud.down ? hud.hp : shown(hud.hp)} aria-valuemin={0} aria-valuemax={hud.down ? DOWN_HP : 100}>
              <div className={`h-full transition-[width] duration-150 ${hud.down ? "bg-blood" : hud.hp > MAX_HP * 0.6 ? "bg-bone" : hud.hp > MAX_HP * 0.25 ? "bg-ember" : "bg-blood"}`} style={{ width: `${(hud.hp / (hud.down ? DOWN_HP : MAX_HP)) * 100}%` }} />
              <span className="absolute inset-0 flex items-center justify-center text-lg touch:text-sm font-bold tabular-nums text-ink mix-blend-normal [text-shadow:0_0_4px_#e9e6da,0_0_2px_#e9e6da]" data-testid="hp">{hud.down ? hud.hp : shown(hud.hp)}</span>
              {/* strength left for running: a line that gets shorter with a long run */}
              {alive && !hud.down && <div className={`absolute inset-x-0 -bottom-[6px] h-[3px] bg-ink/50 transition-opacity duration-300 ${hud.worn > 0.03 ? "" : "opacity-0"}`} role="meter" aria-label="Strength for running" aria-valuenow={Math.round((1 - hud.worn) * 100)} aria-valuemin={0} aria-valuemax={100} data-testid="worn"><i className={`block h-full transition-[width] duration-150 ${hud.worn > 0.8 ? "bg-ember" : "bg-[#d9c36a]"}`} style={{ width: `${(1 - hud.worn) * 100}%` }} /></div>}
            </div>
          </div>
    </>
  );
  return (
    <div className="hud-shadow pointer-events-none absolute inset-0 z-10 font-display">
      {/* the air turns blue outside, so there is no missing it when the wall passes */}
      {/* hunted by zombies: darkness closes in from the edges with every heartbeat */}
      <div className={`absolute inset-0 transition-opacity duration-700 ${alive && hud.hunt ? "opacity-100" : "opacity-0"}`} data-testid="hunt" data-hunt={hud.hunt} aria-hidden><div className={`absolute inset-0 ${hud.hunt === "seen" ? "dread" : hud.hunt ? "dread dread-slow" : ""}`} /></div>
      <div className="absolute inset-0 transition-opacity duration-500" style={{ opacity: hud.outside && alive ? 1 : 0, background: "radial-gradient(circle at center, rgb(24 92 200 / 0.1) 35%, rgb(18 78 190 / 0.5) 100%)" }} data-testid="blue" data-on={hud.outside && alive} aria-hidden />
      <Pins />
      {alive && <Scope />}
      {alive && hud.sighted && <Dot sight={hud.sight} />}
      {touch && <div ref={probe} className="touch-frame" aria-hidden />}
      {touch && <TouchControls alive={alive} playing={phase === "playing"} l={l} />}
      {/* top centre: match */}
      {touch ? <Moved id="info" l={l} className="flex flex-col items-center whitespace-nowrap">{top}</Moved> : <div className="absolute inset-x-0 top-4 flex flex-col items-center">{top}</div>}

      {/* top right: feed, kills */}
      {touch ? <Moved id="feed" l={l} className={`flex flex-col gap-1.5 ${l?.feed.side === "l" ? "items-start" : l?.feed.side === "c" ? "items-center" : "items-end"}`}>{news}</Moved> : <div className="absolute right-4 top-4 flex flex-col items-end gap-1.5">{news}</div>}
      {/* top left: map, and under it who is with you */}
      {touch ? <Moved id="map" l={l} testid="map-corner">{corner}</Moved> : <div className="absolute left-4 top-4 w-[212px]" data-testid="map-corner">{corner}</div>}
      {showFps && <span className="absolute bottom-3 left-4 text-base text-ash tabular-nums touch:bottom-0 touch:left-[calc(var(--sl)+8px)] touch:text-xs">{hud.fps} fps, {hud.ping} ms</span>}

      {!touch && <Keys open={keyHints && !bag && !board && !kitOpen && !mapOpen} of={!alive ? "watching" : hud.plane || hud.falling ? "air" : hud.ride ? (driving ? "driver" : "rider") : "foot"} loadout={mode.loadout} team={!!hud.jump} dark={!!hud.day && alive && !hud.plane && !hud.falling} />}

      {touch && (
        <>
          <Moved id="menu" l={l}><button type="button" aria-label="Menu" className="pointer-events-auto flex size-[48px] flex-col items-center justify-center gap-1.5 bg-ink/60" onClick={() => input.pauseTouch()}>
            <i className="h-0.5 w-5 bg-bone" /><i className="h-0.5 w-5 bg-bone" /><i className="h-0.5 w-5 bg-bone" />
          </button></Moved>
          {alive && !hud.down && hud.day && (hud.day.night > 0.08 || hud.day.lamp) && <Moved id="lamp" l={l}><button type="button" aria-label={hud.ride ? "Headlights" : "Head lamp"} aria-pressed={hud.day.lamp} data-testid="lamp" className={`pointer-events-auto flex size-[48px] touch-none items-center justify-center ${hud.day.lamp ? "bg-bone text-ink" : "bg-ink/60"}`} onPointerDown={() => input.onAction?.("lamp")}><Icon id="lamp" className="size-7" /></button></Moved>}
        </>
      )}

      {alive && phase !== "countdown" && hud.altitude === null && !driving && !hud.down && !hud.scoped && !hud.sighted && <Crosshair spread={hud.spread} aiming={hud.aiming} blocked={hud.blocked} />}
      <HitMark />
      <Hurt />
      {hud.wave && phase === "playing" && <><WaveCall w={hud.wave} />{alive && <Gain total={hud.wave.points} />}</>}
      {alive && hud.nade && <div role="img" aria-label="Grenade close by" data-testid="nade" className="absolute left-1/2 top-[30%] size-8 -translate-x-1/2 text-ember touch:size-7"><Icon id="frag" size="100%" /></div>}

      {phase === "countdown" && !kitOpen && (
        <div className={`absolute inset-x-0 text-center ${mode.loadout ? "top-[22%]" : "top-[30%]"}`}>
          {!mode.loadout && <p className="text-2xl font-semibold touch:px-6 touch:text-lg">{royale ? "Get ready to jump. Open the map to pick a place" : mode.summary}</p>}
          <p className="font-stencil text-[10rem] leading-none touch:text-8xl">{Math.max(1, Math.ceil(hud.zoneTime))}</p>
          {mode.loadout && crew && <p className="text-xl font-semibold touch:text-base" data-testid="chosen">{crew.filter((p) => p.ready).length} of {crew.length} ready</p>}
          {mode.loadout && <ChangeWeapons touch={touch} className="mt-3 touch:mt-2" />}
          {hud.jump && <div className="mt-2 flex justify-center"><LeadJump jump={hud.jump} touch={touch} /></div>}
        </div>
      )}
      {phase === "playing" && alive && hud.safe && <p className="absolute inset-x-0 top-[60%] text-center text-xl font-semibold touch:text-base" data-testid="safe">Protected until you shoot</p>}
      {phase === "playing" && alive && (hud.plane || hud.falling || hud.jump?.tow) && (
        <div className="absolute inset-x-0 bottom-[22%] flex flex-col items-center gap-2 text-center touch:bottom-[calc(var(--sb)+64px)]" data-testid={hud.plane ? "plane" : "falling"}>
          {hud.plane && <p className={`text-xl font-semibold tabular-nums touch:text-base ${hud.plane.left < 6 ? "text-ember" : ""}`}>{hud.plane.left < 6 ? `Everyone out in ${Math.ceil(hud.plane.left)}` : `${hud.plane.aboard} still aboard`}</p>}
          {hud.jump && <LeadJump jump={hud.jump} touch={touch} />}
          {touch ? <button type="button" className={`pointer-events-auto touch-none px-10 py-3 font-display text-2xl font-bold [text-shadow:none] ${hud.plane && !follows ? "bg-ember text-ink" : "bg-ink/75 text-bone"}`} onPointerDown={(e) => { try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* it lifted before this ran */ } input.jumpPad(true); }} onPointerUp={() => input.jumpPad(false)} onPointerCancel={() => input.jumpPad(false)}>{hud.jump?.tow ? "Fly on your own" : hud.plane ? (follows ? "Jump alone" : "Jump") : "Open parachute"}</button>
            : <p className="flex items-stretch bg-ink/80 text-2xl font-semibold"><kbd className="flex items-center bg-bone px-3 py-2 font-bold text-ink [text-shadow:none]">Space</kbd><span className="px-4 py-2">{hud.jump?.tow ? "Fly on your own" : hud.plane ? (follows ? "Jump alone" : "Jump") : "Open the parachute early"}</span></p>}
        </div>
      )}
      {phase === "playing" && alive && hud.altitude !== null && !hud.plane && <p className="absolute left-1/2 top-[24%] -translate-x-1/2 text-3xl font-semibold tabular-nums">{hud.altitude} m</p>}

      {alive && !touch && !hud.heal && !hud.cook && !hud.ride && !hud.aiming && (hud.loot || hud.use || hud.also) && (
        <div className="absolute left-1/2 top-[56%] ml-12 flex flex-col items-start gap-1.5">
          {hud.loot && <div className="flex items-center gap-3 bg-ink/80 pr-5" data-testid="loot"><PickupCard /></div>}
          {([[hud.use, "F", "use"], [hud.also, "B", "also"]] as const).map(([u, key, id]) => u && (
            <p key={id} className="flex items-stretch bg-ink/80 text-xl font-semibold" data-testid={id}><kbd className="flex w-10 items-center justify-center bg-bone py-1.5 font-bold text-ink [text-shadow:none]">{key}</kbd><span className="px-4 py-1.5"><UseText u={u} /></span></p>
          ))}
        </div>
      )}
      {alive && !touch && <Doing hud={hud} touch={false} />}
      {alive && !touch && hud.swim && !hud.down && <Air left={hud.air} touch={false} />}
      {/* On a phone one strip above the guns for whatever takes time. */}
      {alive && touch && <Moved id="progress" l={l} className="flex flex-col items-center justify-end gap-1 whitespace-nowrap"><Doing hud={hud} touch />{hud.swim && !hud.down && <Air left={hud.air} touch />}</Moved>}
      {alive && hud.down && (
        <div className="absolute inset-x-0 top-[24%] text-center" role="alert" data-testid="down">
          <p className="font-stencil text-6xl leading-none touch:text-4xl">KNOCKED DOWN</p>
          <p className="mt-2 text-2xl font-semibold touch:text-base">{hud.wind ? "Your second wind brings you back" : hud.help !== null ? "Hold still, help is here" : touch ? "Crawl to cover and call for help" : "Crawl to cover. Press F to call for help"}</p>
        </div>
      )}

      {alive && <Taken />}

      {/* bottom: health and weapons */}
      {(alive || hud.watching) && (
        touch ? <Moved id="health" l={l} className="flex flex-col justify-end">{vitals}</Moved> : <div className="absolute bottom-5 left-1/2 w-[30rem] -translate-x-1/2">
          {alive && hud.nextGun && <p className="mb-1 text-center text-lg font-medium">Next: {hud.nextGun}</p>}
          {alive && hud.ride && <Dash hud={hud} touch={false} />}
          {alive && inv && !driving && !hud.down && !hud.plane && !hud.falling && <Weapons inv={inv} held={hud.held} riding={!!hud.ride} />}
          {vitals}
        </div>
      )}
      {touch && alive && inv && !driving && !hud.down && !hud.plane && !hud.falling && <TouchBar l={l} inv={inv} held={hud.held} riding={!!hud.ride} />}
      {touch && alive && driving && <Moved id="guns" l={l} className="flex flex-col justify-end"><Dash hud={hud} touch /></Moved>}

      {dead && (
        <div className="absolute inset-x-0 top-[16%] px-4 text-center">
          <p className="font-stencil text-7xl leading-none touch:text-5xl">ELIMINATED</p>
          <p className="mt-2 text-2xl font-semibold touch:text-lg">{dead.weapon === "left" ? "You were out while the connection was gone" : dead.weapon === "zone" ? "The zone got you" : dead.weapon === "fall" ? "You fell" : dead.weapon === "bleed" ? "Nobody reached you in time" : dead.weapon === "water" ? "You drowned" : dead.weapon === "zombie" && !dead.by ? "The dead got you" : dead.by ? (dead.weapon === "crash" ? `${dead.by} ran you over` : `${dead.by} got you with ${causeName(dead.weapon)}`) : dead.weapon === "crash" ? "You crashed" : `You were caught by ${causeName(dead.weapon)}`}. {dead.place > 0 && !hud.wave && <>You placed {ordinal(dead.place)}.</>}</p>
          {dead.back && phase === "playing" && <p className="mt-6 text-3xl font-semibold tabular-nums touch:mt-2 touch:text-xl" data-testid="back">Back in {Math.max(1, Math.ceil(hud.back))}</p>}
          {dead.back && phase === "playing" && mode.loadout && <ChangeWeapons touch={touch} className="mt-4 touch:mt-2" />}
          {hud.wave && phase === "playing" && <p className="mt-4 text-2xl font-semibold touch:mt-1 touch:text-lg" data-testid="wave-back">You come back when this wave is over</p>}
          {hud.recall && phase === "playing" && <p className="mt-4 text-2xl font-semibold touch:mt-1 touch:text-lg" data-testid="can-recall">A team mate can call you back at a recall tower</p>}
          {hud.watching && !dead.back && phase === "playing" && <p className="mt-6 text-xl touch:mt-2 touch:text-lg">Watching <b>{hud.watching}</b>.{!touch && " Press A or D to switch."}</p>}
        </div>
      )}
      {board && !royale && !mapOpen && <Board hud={hud} />}
      {bag && alive && !mapOpen && inv && <Bag inv={inv} hud={hud} touch={touch} />}
      {mapOpen && <FullMap touch={touch} />}
      {kitOpen && <LoadoutPanel start={phase === "countdown" ? hud.zoneTime : null} back={dead?.back ? hud.back : null} touch={touch} />}
      <Pause touch={touch} />
    </div>
  );
}

/** Jumping as a team: one leads, the others leave the plane and open their parachutes in the same moment. */
function LeadJump({ jump, touch }: { jump: NonNullable<HudState["jump"]>; touch: boolean }) {
  const { lead, mine, mates, tow } = jump, offer = lead ? "Lead instead" : "Lead the jump";
  return (
    <div className="flex items-stretch bg-ink/80 text-xl font-semibold touch:text-base" data-testid="lead">
      {(lead || tow) && <p className="px-4 py-2 touch:px-3">{tow ? <><b className="text-ember">{lead}</b> flies for you</> : mine ? <>You lead. {mates} {mates === 1 ? "follows" : "follow"} you</> : <><b className="text-ember">{lead}</b> leads. You jump together</>}</p>}
      {!mine && !tow && (touch ? <button type="button" className="pointer-events-auto min-h-11 touch-none bg-bone px-4 font-bold text-ink [text-shadow:none] active:bg-ember" onPointerDown={() => input.onAction?.("lead")}>{offer}</button>
        : <><kbd className="flex w-10 items-center justify-center bg-bone py-1.5 font-bold text-ink [text-shadow:none]">F</kbd><span className="px-4 py-2">{offer}</span></>)}
    </div>
  );
}

/** Opens the choice of weapons: a button for a thumb, a key while the mouse belongs to the game. */
function ChangeWeapons({ touch, className }: { touch: boolean; className: string }) {
  return (
    <div className={`flex justify-center ${className}`}>
      {touch ? <button type="button" className="pointer-events-auto h-12 bg-bone px-5 text-lg font-bold text-ink [text-shadow:none] active:bg-ember" onClick={() => useGame.getState().set({ kitOpen: true })}>Change weapons</button>
        : <p className="flex items-stretch bg-ink/80 text-xl font-semibold"><kbd className="flex w-10 items-center justify-center bg-bone py-1.5 font-bold text-ink [text-shadow:none]">L</kbd><span className="px-4 py-1.5">Change weapons</span></p>}
    </div>
  );
}

const causeName = (w: KillMsg["weapon"]) => w in WEAPONS ? WEAPONS[w as "rifle"].name : w === "frag" ? "a frag grenade" : w === "fuelcan" ? "a fuel can" : w === "vehicle" ? "an exploding vehicle" : w;

/** One bar for whatever takes time: reloading, healing, helping, being helped, winding up a throw. */
function Doing({ hud, touch }: { hud: HudState; touch: boolean }) {
  const [text, t, col] = hud.cook ? [touch ? "Let go to throw, X to cancel" : "Let go to throw, right click cancels", hud.cook.p, "bg-ember"] as const : hud.help !== null ? [hud.wind ? "Second wind" : "You are being revived", hud.help, "bg-olive"] as const : hud.busy ? [hud.busy.text, hud.busy.t, "bg-olive"] as const
    : hud.heal > 0 ? ["Using med kit", hud.heal, "bg-olive"] as const : hud.reload > 0 ? ["Reloading", hud.reload, "bg-bone"] as const : [null, 0, ""] as const;
  if (!text) return null;
  return (
    <div className={touch ? "text-center text-sm font-semibold leading-tight" : "absolute left-1/2 top-[69%] w-80 -translate-x-1/2 text-center text-lg font-semibold"} data-testid="doing">
      {text}
      <div className="mx-auto mt-1 h-1.5 w-52 bg-ink/80 touch:mt-0.5 touch:w-[200px]"><div className={`h-full ${col}`} style={{ width: `${Math.min(100, t * 100)}%`, transition: "width 100ms linear" }} /></div>
    </div>
  );
}

/** Under water: seconds of air left. At the surface: how to get under. */
function Air({ left, touch }: { left: number; touch: boolean }) {
  const s = Math.ceil(left * BREATH_S), low = left < 0.3;
  if (left > 0.995) return <p className={touch ? "text-sm font-semibold leading-tight" : "absolute inset-x-0 top-[74%] text-center text-lg font-semibold"} data-testid="swim">{touch ? "Crouch to dive, jump to come up" : "C dives, Space comes up"}</p>;
  return (
    <div className={`${touch ? "text-center text-sm font-semibold leading-tight" : "absolute left-1/2 top-[74%] w-80 -translate-x-1/2 text-center text-lg font-semibold"} ${low ? "text-ember" : ""}`} data-testid="air" role="meter" aria-label="Air" aria-valuenow={s} aria-valuemin={0} aria-valuemax={BREATH_S}>
      {left <= 0 ? "Out of air. Swim up!" : low ? `Air for ${s} s. Swim up` : `Air for ${s} s`}
      <div className="mx-auto mt-1 h-2 w-52 bg-ink/70"><div className={`h-full ${low ? "bg-ember" : "bg-[#7cc4ff]"}`} style={{ width: `${left * 100}%`, transition: "width 100ms linear" }} /></div>
    </div>
  );
}

/** Speed, body and tank of the vehicle someone sits in, and who sits where. */
function Dash({ hud, touch }: { hud: HudState; touch: boolean }) {
  const r = hud.ride!, bar = (label: string, v: number, col: string) => (
    <div className="flex items-center gap-2" role="meter" aria-label={label} aria-valuenow={Math.round(v * 100)} aria-valuemin={0} aria-valuemax={100}><span className="w-12 text-base font-medium leading-5 touch:w-8 touch:text-xs touch:leading-4">{label}</span><div className="h-2 flex-1 bg-ink/80 touch:h-1.5"><div className={`h-full ${v < 0.2 ? "bg-blood" : col}`} style={{ width: `${v * 100}%` }} /></div></div>
  );
  return (
    <div className="mb-2 bg-ink/65 px-4 py-2 touch:mb-0 touch:px-2 touch:py-1" data-testid="dash">
      <div className="flex items-center gap-5 touch:gap-2">
        <p className="w-24 text-right font-bold leading-none tabular-nums touch:w-14"><span className="text-4xl touch:text-xl" data-testid="speed">{r.speed}</span><span className="ml-1 text-base font-medium text-ash touch:text-xs">km/h</span></p>
        <div className="flex-1">{bar("Body", r.hp, "bg-bone")}{bar("Fuel", r.fuel, "bg-ember")}</div>
        <div className={`grid grid-cols-2 gap-1 ${r.kind === "bike" ? "!grid-cols-1" : ""}`} aria-label={`Seat ${r.seat + 1} of ${r.seats}`}>{r.taken.map((t, i) => <i key={i} className={`size-3.5 border touch:size-2.5 ${i === r.seat ? "border-ember bg-ember" : t ? "border-bone bg-bone" : "border-bone/60"}`} />)}</div>
      </div>
      {!touch && <p className="mt-1 text-center text-base text-ash">{r.seat === 0 ? "W S drive, A D steer, Space handbrake, " : ""}{r.seats > 1 ? "X change seat, " : ""}F get out</p>}
    </div>
  );
}

const BAG_NAME: Partial<Record<DropWhat, string>> = { medkit: "Med kits", frag: "Frag grenades", smoke: "Smoke grenades", fuelcan: "Fuel cans", flare: "Flare gun", stone: "Stones" };
const BAG_MAX: Partial<Record<DropWhat, number>> = { medkit: MAX_MEDKITS, frag: MAX_FRAGS, smoke: MAX_SMOKES, fuelcan: MAX_CANS, flare: MAX_FLARES, stone: MAX_STONES };
/** Everything carried. Bullets go down a box at a time, for a teammate to walk over. On a keyboard the number row drops things, so the mouse stays on the fight. */
function Bag({ inv, hud, touch }: { inv: InvMsg; hud: HudState; touch: boolean }) {
  const can = !hud.ride, horde = useGame((s) => !!s.lobby && hasZombies(s.lobby));
  const count: Partial<Record<DropWhat, number>> = { medkit: inv.medkits, frag: inv.frags, smoke: inv.smokes, fuelcan: inv.cans, flare: inv.flares, stone: inv.stones };
  const rows = BAG.map((what, i) => {
    if (what === "slot0" || what === "slot1") { const s = inv.slots[what === "slot0" ? 0 : 1]; return s && s.w !== "fists" ? { what, i, pic: s.w as string, name: WEAPONS[s.w].name, n: s.own === undefined ? `${s.mag} loaded` : `${s.mag} loaded, ${s.own} more` } : null; }
    if (what === "vest" || what === "helmet") { const v = what === "vest" ? hud.armor : hud.helmet, lv = what === "vest" ? hud.vestLevel : hud.lidLevel; return v > 0 && lv ? { what, i, pic: `${what}${lv}`, name: lootLabel(`${what}${lv}`), n: `${v} left` } : null; }
    if (what === "ghillie") return hud.suit ? { what, i, pic: what as string, name: lootLabel(what), n: "worn" } : null;
    if (isAmmo(what)) return inv.ammo[what] > 0 ? { what, i, pic: what as string, name: touch ? AMMO[what].name : `${AMMO[what].name} bullets`.replace("gauge bullets", "gauge shells"), n: `${inv.ammo[what]} of ${carryMax(hud.mode, inv, what, horde)}` } : null;
    return count[what] ? { what, i, pic: what as string, name: BAG_NAME[what]!, n: `${count[what]} of ${BAG_MAX[what]}` } : null;
  }).filter((r) => r !== null);
  return (
    <div className="pointer-events-auto absolute right-5 top-24 w-96 bg-ink/90 p-4 touch:bg-ink/95 touch:right-[calc(var(--sr)+64px)] touch:top-[calc(var(--st)+8px)] touch:z-20 touch:max-h-[calc(100dvh-16px)] touch:w-80 touch:overflow-y-auto touch:p-3" data-testid="bag" data-scroll>
      <div className="mb-2 flex items-center justify-between"><h2 className="text-2xl font-bold uppercase touch:text-xl">Bag</h2>{touch ? <button type="button" className="h-10 px-3 text-lg font-semibold underline underline-offset-4" onClick={() => useGame.getState().set({ bag: false })}>Close</button> : <span className="text-base text-ash">{can ? "Key drops it, I closes" : "I closes"}</span>}</div>
      {!rows.length && <p className="text-lg text-ash">Nothing but empty pockets.</p>}
      <ul>
        {rows.map((r) => (
          <li key={r.what} className="flex items-center gap-3 border-b border-steel py-1">
            {!touch && can && mayDrop(hud.mode, r.what) && <kbd className="w-7 bg-steel text-center text-lg font-bold">{BAG_KEYS[r.i][1]}</kbd>}
            <ItemImage kind={r.pic} className="h-9 w-16 shrink-0 touch:h-8 touch:w-12" />
            <span className="min-w-0 flex-1 truncate text-lg font-semibold touch:text-base">{r.name}</span><span className="text-base tabular-nums text-ash">{r.n}</span>
            {touch && can && mayDrop(hud.mode, r.what) && <button type="button" aria-label={`Drop ${r.name}`} className="h-11 min-w-16 shrink-0 bg-bone px-3 text-lg font-semibold text-ink active:bg-ember" onClick={() => input.onAction?.(`drop:${r.what}`)}>Drop</button>}
          </li>
        ))}
      </ul>
      {can && rows.some((r) => isAmmo(r.what)) && <p className="mt-2 text-base leading-snug text-ash">Bullets drop a box at a time. A teammate with a gun that fits picks them up by walking over them.</p>}
      {!can && <p className="mt-2 text-base text-ash">Get out of the vehicle to drop things.</p>}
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
/** How far away zombies notice this player, while they are about: an ear for sounds, an eye for somebody low and silent. */
function Noise({ far }: { far: number }) {
  const eyes = far > 0 && far <= Z_NOTICE.crouched;
  return (
    <span className={`flex w-16 items-center justify-center gap-0.5 whitespace-nowrap bg-ink/65 text-base font-semibold tabular-nums touch:w-14 touch:text-sm ${far >= 40 ? "text-ember" : far ? "" : "text-ash"}`} role="img" aria-label={eyes ? `Zombies see you from ${far} metres` : far ? `Zombies hear you from ${far} metres` : "Zombies do not hear you"} data-testid="noise">
      <Icon id={eyes ? "eye" : "ear"} className="size-5 shrink-0 touch:size-4" />{far} m
    </span>
  );
}
const ordinal = (n: number) => `${n}${n === 1 ? "st" : n === 2 ? "nd" : n === 3 ? "rd" : "th"}`;

function Weapons({ inv, held, riding }: { inv: InvMsg; held: Held | null; riding: boolean }) {
  const items = throwables(inv, riding);
  const [, tick] = useState(0);
  // The magazine is predicted locally, ahead of the server's count.
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 50); return () => clearInterval(t); }, []);
  return (
    <div className="mb-2 flex items-end gap-2">
      {inv.slots.map((s, i) => {
        const on = inv.active === i && !held, w = s && WEAPONS[s.w];
        return (
          <div key={i} className={`flex-1 px-3 py-1 ${on ? "border-b-2 border-ember bg-ink/75" : "border-b-2 border-transparent bg-ink/45 text-ash"}`}>
            <p className="flex justify-between text-base font-medium"><span className="truncate">{w ? tunedName(w.name, s.up) : "Empty"}</span><span className="text-ash">{i + 1}</span></p>
            <div className="flex h-8 items-center justify-between">
              <p className="whitespace-nowrap text-3xl font-bold leading-8 tabular-nums" data-testid={on ? "mag" : undefined}>{w?.ammo ? <>{session.mags[i]}<span className="text-xl font-medium text-ash"> / {spareOf(inv, i)}</span></> : ""}</p>
              {w && w.id !== "fists" && <ItemImage kind={w.id} className={`h-8 w-14 min-w-0 ${on ? "" : "opacity-60"}`} />}
            </div>
            {w?.ammo && <p className={`truncate text-sm leading-tight ${spareOf(inv, i) ? "text-ash" : "text-ember"}`} data-testid={on ? "calibre" : undefined}>{s?.own === undefined ? AMMO[w.ammo].name : "Its own"}{spareOf(inv, i) ? " bullets" : " bullets, none left"}</p>}
          </div>
        );
      })}
      {items.length > 0 && (
        <div className={`flex ${held ? "bg-ink/75" : "bg-ink/60"}`} data-testid="throwables" aria-label="Throwables, G">
          <span className="px-1.5 py-1 text-base font-medium text-ash">G</span>
          {items.map(({ k, n }) => (
            <div key={k} aria-label={`${HELD_NAME[k]}: ${n}`} aria-current={held === k} className={`w-10 border-b-2 py-1 text-center ${held === k ? "border-ember" : `border-transparent ${held ? "text-ash" : ""}`}`}>
              <Icon id={k} className="mx-auto size-6" /><p className="h-8 text-3xl font-bold leading-8 tabular-nums">{n}</p>
            </div>
          ))}
        </div>
      )}
      <div className={`w-16 bg-ink/60 px-2 py-1 ${inv.medkits ? "" : "text-ash"}`}><p className="flex justify-between text-base font-medium"><span>Med</span><span className="text-ash">H</span></p><p className="h-8 text-3xl font-bold leading-8 tabular-nums">{inv.medkits}</p></div>
    </div>
  );
}

function Crosshair({ spread, aiming, blocked }: { spread: number; aiming: boolean; blocked: boolean }) {
  const g = Math.max(aiming ? 3 : 5, Math.min(90, spread)), l = aiming ? 6 : 9, col = "#fff";
  return (
    <svg className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" width="240" height="240" viewBox="-120 -120 240 240" data-testid="crosshair" aria-hidden>
      {[["#000", 3.4, 0.45], [col, 1.7, 0.95]].map(([c, w, o]) => (
        <g key={String(c)} stroke={String(c)} strokeWidth={w} opacity={o}><path d={`M0 ${-g - l}V${-g}M0 ${g}V${g + l}M${-g - l} 0H${-g}M${g} 0H${g + l}`} /></g>
      ))}
      {/* something close by is in the way of the shot */}
      {blocked ? <path d="M-4 -4L4 4M-4 4L4 -4" stroke={col} strokeWidth="1.5" opacity="0.7" /> : <circle r="1.3" fill={col} />}
    </svg>
  );
}

/** Marked places, seen from where the player stands. Out of view they wait at the edge, pointing the way. */
function Pins() {
  const pins = useGame((s) => s.pins), box = useRef<HTMLDivElement>(null), ids = Object.keys(pins).filter((id) => net.state?.players.has(id));
  const key = ids.join();
  useEffect(() => {
    if (!key) return;
    let raf = 0; const v = new Vector3();
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cam = eye.cam, el = box.current; if (!cam || !el) return;
      const W = el.clientWidth, H = el.clientHeight, now = useGame.getState().pins;
      for (const n of el.children as HTMLCollectionOf<HTMLElement>) {
        const p = now[n.dataset.pin!]; if (!p) continue;
        v.set(p.x, session.world.map.height(p.x, p.z) + 1.6, p.z).applyMatrix4(cam.matrixWorldInverse);
        const behind = v.z > -0.1; v.applyMatrix4(cam.projectionMatrix);
        let x = behind ? -v.x : v.x, y = behind ? Math.min(-0.6, -v.y) : v.y;
        const over = Math.max(Math.abs(x) / 0.84, y > 0 ? y / 0.62 : -y / 0.5), out = behind || over > 1;
        if (out) { x /= over; y /= over; }
        n.style.transform = `translate(${((x + 1) * W) / 2}px, ${((1 - y) * H) / 2}px)`;
        const turn = out ? Math.atan2(-y * H, x * W) - Math.PI / 2 : 0, pin = n.firstChild as SVGElement;
        // The number stays upright while its mark points somewhere else.
        pin.style.rotate = `${turn}rad`; (pin.lastChild as SVGElement).style.rotate = `${-turn}rad`;
        const t = `${Math.round(Math.hypot(p.x - session.cur.x, p.z - session.cur.z))} m`; if (n.lastChild!.textContent !== t) n.lastChild!.textContent = t;
      }
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [key]);
  return (
    <div ref={box} className="absolute inset-0 overflow-hidden" data-testid="pins">
      {ids.map((id) => (
        <div key={id} data-pin={id} className="absolute left-0 top-0 text-base font-semibold leading-none tabular-nums touch:text-sm" style={{ color: mateColor(numberOf(id)) }}>
          <svg viewBox="-12 -30 24 32" className="absolute -left-2.5 -top-6 h-7 w-5" style={{ transformOrigin: "50% 94%" }} aria-hidden><path d="M0 0L-7 -12A9 9 0 1 1 7 -12Z" fill="currentColor" stroke="#14170f" strokeWidth="1.5" />{numberOf(id) ? <text y="-13.4" textAnchor="middle" fontSize="13" fontWeight="700" fill="#14170f" style={{ transformOrigin: "0px -18px" }}>{numberOf(id)}</text> : <circle cy="-18" r="3.2" fill="#14170f" />}</svg>
          {id !== net.id && <span className="absolute top-1.5 max-w-24 -translate-x-1/2 truncate">{net.state?.players.get(id)?.name}</span>}
          <span className={`absolute -translate-x-1/2 whitespace-nowrap ${id === net.id ? "top-1.5" : "top-6"}`} />
        </div>
      ))}
    </div>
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

/** Who killed whom and with what, for everybody in the match. Each line comes in from the side and leaves after a few seconds. */
function KillFeed() {
  const feed = useGame((s) => s.feed), touch = useTouch();
  // On a phone the word Bot would leave no room for the name behind it. The list of players still says it.
  const short = (name: string, id: string) => (touch && /^bot\d+$/.test(id) ? name.replace(/^Bot /, "") : name);
  const me = useGame((s) => s.me);
  const line = (f: Feed) => f.down ? (f.killer ? null : "was knocked down") : f.weapon === "zone" ? "died outside the zone" : f.weapon === "fall" ? "fell" : f.weapon === "left" ? "left the match" : f.weapon === "bleed" ? "bled out" : f.weapon === "water" ? "drowned" : f.weapon === "zombie" && !f.killer ? "was killed by zombies" : f.killer ? null : f.weapon === "crash" ? "crashed" : `was caught by ${causeName(f.weapon)}`;
  const cause = (f: Feed) => f.weapon === "crash" ? "ran over" : f.weapon in WEAPONS ? WEAPONS[f.weapon as "rifle"].name : f.weapon === "frag" ? "frag grenade" : f.weapon === "fuelcan" ? "fuel can" : "vehicle";
  const pictured = (f: Feed) => f.weapon !== "fists" && (f.weapon in WEAPONS || f.weapon === "frag" || f.weapon === "fuelcan");
  return (
    <ul className="flex flex-col items-end gap-1" aria-live="polite" data-testid="feed">
      {feed.map((f) => {
        const mine = f.killerId === me || f.victimId === me, text = line(f);
        return (
          <li key={f.key} className={`feed-row flex h-9 items-center gap-2.5 border-r-4 px-3 text-xl font-medium leading-none touch:h-7 touch:gap-2 touch:border-r-[3px] touch:px-2 touch:text-base ${mine ? "border-ember bg-ink/90" : "border-transparent bg-ink/70"}`}>
            {f.killer && !text ? (
              <>
                <b className={`max-w-40 truncate leading-tight touch:max-w-24 ${f.killerId === me ? "text-ember" : ""}`}>{short(f.killer, f.killerId)}</b>
                {pictured(f) ? <><ItemImage kind={f.weapon} className={`brightness-[1.9] contrast-[.9] ${f.weapon in WEAPONS ? "h-9 w-16 !object-cover touch:h-7 touch:w-12" : "size-7 touch:size-6"}`} /><span className="sr-only">{f.down ? "knocked down" : "killed"}, {cause(f)}</span></> : <span className="text-ash">{cause(f)}</span>}
                {f.head && !f.down && <svg viewBox="0 0 20 20" className="size-5 shrink-0 fill-none stroke-ember touch:size-4" strokeWidth="2" role="img" aria-label="headshot"><circle cx="10" cy="10" r="6" /><circle cx="10" cy="10" r="2" className="fill-ember" /><path d="M10 1v4M10 15v4M1 10h4M15 10h4" /></svg>}
                {f.down && <span className="text-ash" aria-hidden>knocked</span>}
                <b className={`max-w-40 truncate leading-tight touch:max-w-24 ${f.victimId === me ? "text-ember" : ""}`}>{short(f.victim, f.victimId)}</b>
              </>
            ) : <><b className={`max-w-40 truncate leading-tight touch:max-w-24 ${f.victimId === me ? "text-ember" : ""}`}>{short(f.victim, f.victimId)}</b><span>{text}</span></>}
          </li>
        );
      })}
    </ul>
  );
}

function Pause({ touch }: { touch: boolean }) {
  const paused = useGame((s) => s.paused), loadout = useGame((s) => !!s.lobby && rulesOf(s.lobby).loadout);
  const [settings, setSettings] = useState(false);
  const [sure, setSure] = useState(false);
  useEffect(() => { if (!paused) { setSettings(false); setSure(false); } }, [paused]);
  if (!paused) return null;
  // In a royale the way back closes some minutes after the start.
  const gone = !!net.state && rulesOf(net.state).royale && session.serverNow() > net.state.startAt + REJOIN_MS;
  return (
    <div className="pointer-events-auto absolute inset-0 z-30 flex items-center bg-ink/60 touch:justify-center font-text [text-shadow:none]">
      <div className="panel ml-10 max-h-[92vh] w-full max-w-md space-y-3 overflow-y-auto p-7 touch:mx-4 touch:max-h-[94dvh] touch:overscroll-contain touch:p-5 short:space-y-2" data-scroll>
        <header className={settings ? "sticky -top-7 z-10 -mx-7 -mt-7 mb-4 flex items-center justify-between border-b border-line bg-coal px-7 py-3 touch:-top-5 touch:-mx-5 touch:-mt-5 touch:px-5" : "mb-4 short:mb-2"}>
          <h2 className="font-display text-4xl font-bold uppercase short:text-2xl">{settings ? "Settings" : "Menu"}</h2>
          {settings && <BackBtn onClick={() => setSettings(false)} />}
        </header>
        {settings ? <SettingsForm /> : (
          <>
            <Btn main className="h-14 w-full text-2xl" onClick={() => input.lock()}>{touch ? "Resume" : "Click to play"}</Btn>
            <p className="pb-2 text-ash">The match keeps running while this is open.</p>
            {touch && loadout && <Btn className="w-full" onClick={() => { input.lock(); useGame.getState().set({ kitOpen: true }); }}>Change weapons</Btn>}
            <Btn className="w-full" onClick={() => setSettings(true)}>Settings</Btn>
            <FullscreenBtn className="w-full" />
            {sure ? <Btn className="w-full !border-blood !bg-blood" onClick={() => net.toLobby()}>{gone ? "Leave now? You cannot go back in" : "Leave now? You can go back in from the lobby"}</Btn> : <Btn className="w-full" onClick={() => setSure(true)}>Leave to the lobby</Btn>}
          </>
        )}
      </div>
    </div>
  );
}
