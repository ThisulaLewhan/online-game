"use client";

import { useEffect, useState } from "react";
import { LOAD_GRACE_MS, MAPS, MAP_SIZES, MAX_PLAYERS, MODES, TEAM_NAMES } from "@dropzone/shared";
import { enterGameView, useTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, FullscreenBtn, SLOT_COLORS } from "../ui";
import { MapCard } from "../MapPicker";
import MatchSetup, { TEAM_COLORS } from "./MatchSetup";

function CopyBtn({ text, children }: { text: string; children: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); }
    catch { window.prompt("Copy this:", text); }
    setDone(true);
    setTimeout(() => setDone(false), 1600);
  };
  return <Btn onClick={copy} className="flex-1">{done ? "Copied" : children}</Btn>;
}

/** Phones share through their own sheet, straight into a chat. */
function ShareBtn({ url }: { url: string }) {
  return <Btn className="flex-1" onClick={() => void navigator.share({ title: "DropZone", text: "Join my DropZone room", url }).catch(() => {})}>Share link</Btn>;
}

export default function Lobby() {
  const touch = useTouch();
  const lobby = useGame((s) => s.lobby);
  const me = useGame((s) => s.me);
  const go = useGame((s) => s.go);
  // A phone that never finishes loading must not hold the room up for good. The server waits as long as this.
  const slow = lobby?.players.filter((p) => p.connected && !p.loaded) ?? [], slowKey = `${lobby?.map}${lobby?.size}:${slow.map((p) => p.id)}`;
  const [patient, setPatient] = useState(true);
  useEffect(() => { setPatient(true); const t = setTimeout(() => setPatient(false), LOAD_GRACE_MS + 500); return () => clearTimeout(t); }, [slowKey]);
  if (!lobby) return null;
  const host = lobby.hostId === me;
  const mine = lobby.players.find((p) => p.id === me);
  const here = lobby.players.filter((p) => p.connected);
  const waiting = here.filter((p) => !p.ready && p.id !== lobby.hostId);
  const short = lobby.minPlayers - here.length;
  const teams = MODES[lobby.mode].teams;
  const empty = teams && here.length > 1 ? [0, 1].find((t) => !here.some((p) => p.team === t)) : undefined;
  const blocker = short > 0 ? `Waiting for ${short} more player${short > 1 ? "s" : ""}` : waiting.length ? `Waiting for ${waiting.map((p) => p.name).join(", ")}` : slow.length && patient ? (slow.length === 1 && slow[0].id === me ? "Loading the map" : `${slow.map((p) => p.name).join(", ")} ${slow.length > 1 ? "are" : "is"} loading the map`) : empty !== undefined ? `${TEAM_NAMES[empty]} team needs a player` : null;
  const url = `${window.location.origin}/join/${lobby.code}`;

  const mode = MODES[lobby.mode], ready = here.filter((p) => p.ready || p.id === lobby.hostId).length;
  const go_ = "h-16 w-full text-3xl touch:h-14 touch:text-2xl short:h-12 short:px-3 short:text-xl";

  return (
    <div className="slide-in absolute inset-0 grid grid-cols-[25rem_minmax(0,1fr)_21rem] grid-rows-[auto_minmax(0,1fr)_auto] short:grid-cols-[17.5rem_minmax(0,1fr)_12.5rem] tall:grid-cols-1 tall:grid-rows-[auto_minmax(6rem,1fr)_auto_auto] tall:overflow-y-auto">
      {/* what is being played, and the way in for friends */}
      <header className="col-span-3 flex items-stretch border-b border-line bg-ink/85 touch:pl-[var(--sl)] touch:pr-[var(--sr)] tall:col-span-1 tall:flex-wrap tall:pt-[var(--st)]">
        <div className="flex items-center gap-5 border-r border-line px-6 py-3 short:gap-3 short:px-4 short:py-1.5 tall:w-full tall:justify-between tall:border-b tall:border-r-0 tall:px-4 tall:py-2">
          <div><p className="leading-none text-ash short:text-sm short:leading-none">Room code</p><p className="font-display text-5xl font-bold leading-none tracking-[0.1em] short:text-3xl short:leading-none" data-testid="room-code">{lobby.code}</p></div>
          <div className="flex gap-2 [&_.btn]:whitespace-nowrap short:[&_.btn]:h-10 short:[&_.btn]:px-3 short:[&_.btn]:text-base">{touch && typeof navigator.share === "function" ? <ShareBtn url={url} /> : <CopyBtn text={url}>Copy link</CopyBtn>}<span className="contents tall:hidden short:hidden"><CopyBtn text={lobby.code}>Copy code</CopyBtn></span></div>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center px-6 short:px-4 tall:hidden">
          <p className="truncate font-display text-3xl font-bold uppercase leading-none short:text-xl short:leading-none">{mode.name}</p>
          <p className="mt-1 truncate leading-tight text-ash short:mt-0 short:text-sm">{MAPS[lobby.map].name}, {MAP_SIZES[lobby.size].name.toLowerCase()} map, {mode.teams ? "two teams" : "everyone for themselves"}</p>
        </div>
        <nav className="flex items-center gap-2 px-4 [&_.btn]:h-11 [&_.btn]:px-4 short:gap-1.5 short:px-3 short:[&_.btn]:h-10 short:[&_.btn]:px-3 short:[&_.btn]:text-base tall:ml-auto tall:py-2">
          <Btn onClick={() => go("settings")}>Settings</Btn>
          <span className="contents short:hidden tall:hidden"><FullscreenBtn className="whitespace-nowrap" /></span>
          <Btn onClick={() => void net.leave()}>Leave</Btn>
        </nav>
      </header>

      {/* rules */}
      <section className="row-span-2 overflow-y-auto border-r border-line bg-coal/90 p-6 touch:overscroll-contain touch:pl-[calc(var(--sl)+16px)] touch:pr-4 touch:pt-4 tall:order-4 tall:row-span-1 tall:border-r-0 tall:border-t tall:pl-4 tall:pb-[calc(var(--sb)+96px)]" aria-label="Match rules">
        <MatchSetup mapElsewhere value={lobby} disabled={!host} onChange={(p) => net.send("settings", p)} />
      </section>

      {/* the squad stands here, drawn by the game itself */}
      <div className="pointer-events-none tall:order-2 tall:min-h-[15rem]" />

      {/* map, and the button that matters */}
      <aside className="row-span-2 flex flex-col justify-end gap-3 overflow-y-auto p-5 touch:p-3 touch:pb-[calc(var(--sb)+12px)] touch:pr-[calc(var(--sr)+12px)] short:gap-2 tall:fixed tall:inset-x-0 tall:bottom-0 tall:z-10 tall:bg-ink" aria-label="Map and start">
        <div className="panel p-4 short:p-2 tall:hidden"><MapCard value={lobby.map} size={lobby.size} onPick={host ? (p) => net.send("settings", p) : undefined} /></div>
        <div>
          <p className="mb-2 flex justify-between bg-ink/75 px-3 py-0.5 font-display text-xl font-semibold tabular-nums short:mb-1 short:text-base" data-testid="ready-count"><span>{ready} of {here.length} ready</span>{lobby.minPlayers > 1 && <span className="text-ash">{lobby.minPlayers} needed</span>}</p>
          {host
            ? <Btn main className={go_} disabled={!!blocker} onClick={() => { void enterGameView(); net.send("start"); }}>{blocker ? <span className="text-lg normal-case leading-tight short:text-base short:leading-none">{blocker}</span> : "Start match"}</Btn>
            : <Btn main={!mine?.ready} className={`${go_} ${mine?.ready ? "!border-olive !bg-[#39452a]" : ""}`} onClick={() => { if (!mine?.ready) void enterGameView(); net.send("ready", !mine?.ready); }}>{mine?.ready ? <span className="leading-none">Ready<span className="mt-1 block text-sm font-medium normal-case text-ash short:mt-0.5 short:text-xs">{touch ? "Tap" : "Click"} to cancel</span></span> : "Ready up"}</Btn>}
        </div>
      </aside>

      {/* one card under each soldier */}
      <ul className="col-start-2 flex items-stretch justify-center gap-2 px-4 pb-5 short:gap-1.5 short:px-2 short:pb-[calc(var(--sb)+10px)] tall:order-3 tall:col-start-1 tall:grid tall:grid-cols-3 tall:pb-3" aria-label="Players">
        {lobby.players.map((p) => <PlayerCard key={p.id} p={p} me={p.id === me} isHost={p.id === lobby.hostId} color={teams ? TEAM_COLORS[p.team] : SLOT_COLORS[p.slot]} team={teams ? TEAM_NAMES[p.team] : null} canKick={host && p.id !== me} tight={lobby.players.length > 4} />)}
        {lobby.players.length < MAX_PLAYERS && (
          <li className="flex w-40 max-w-44 flex-col items-center justify-center border border-dashed border-line bg-ink/55 px-2 py-2 text-center leading-tight text-ash short:w-24 short:text-sm tall:w-auto">
            <span>{MAX_PLAYERS - lobby.players.length} open {MAX_PLAYERS - lobby.players.length === 1 ? "spot" : "spots"}</span><span className="short:hidden">Send friends the link</span>
          </li>
        )}
      </ul>
    </div>
  );
}

type Member = NonNullable<ReturnType<typeof useGame.getState>["lobby"]>["players"][number];
function PlayerCard({ p, me, isHost, color, team, canKick, tight }: { p: Member; me: boolean; isHost: boolean; color: string; team: string | null; canKick: boolean; tight: boolean }) {
  const [text, tone] = !p.connected ? ["Reconnecting", "text-blood"] : !p.loaded ? [tight ? "Loading" : "Loading map", "text-ash"] : isHost ? ["Host", "text-ember"] : p.ready ? ["Ready", "text-olive"] : ["Not ready", "text-ash"];
  return (
    <li className={`relative flex w-44 min-w-0 flex-col border-t-4 bg-ink/85 ${tight ? "px-2" : "px-3"} pb-2 pt-1.5 ${tight ? "short:px-1.5" : "short:px-2"} short:pb-1 short:pt-1 tall:w-auto ${me ? "outline outline-1 outline-bone/60" : ""}`} style={{ borderColor: color }}>
      <span className="flex items-baseline gap-1.5"><b className={`min-w-0 truncate font-display font-bold short:text-base short:leading-tight ${tight ? "text-base leading-tight" : "text-xl leading-tight"}`}>{p.name}</b>{me && !tight && <span className="shrink-0 text-sm text-ash">you</span>}</span>
      <span className={`flex items-center gap-1.5 truncate font-display font-semibold leading-tight ${tight ? "text-sm short:text-xs" : "short:text-sm"} ${tone}`}>
        {p.ready && !isHost && p.loaded && p.connected && <svg viewBox="0 0 12 10" className="h-2.5 w-3 shrink-0" fill="none" stroke="currentColor" strokeWidth="2.4" aria-hidden><path d="M1 5l3.500 3.500L11 1" /></svg>}{text}{team && !tight && <span className="text-ash short:hidden">{team}</span>}
      </span>
      {team && me && <button type="button" onClick={() => net.send("team", 1 - p.team)} className="mt-1 min-h-9 border border-line bg-steel font-display font-semibold hover:bg-line short:text-sm">{tight ? "Switch" : "Switch team"}</button>}
      {canKick && <button type="button" onClick={() => net.send("kick", p.id)} className="mt-1 min-h-9 text-left text-ash underline underline-offset-4 hover:text-bone short:text-sm" aria-label={`Remove ${p.name}`}>Remove</button>}
    </li>
  );
}
