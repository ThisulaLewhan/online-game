"use client";

import { useState, type ReactNode } from "react";
import { LOOKS, MAX_PLAYERS, TEAM_NAMES, hasZombies, isWaves, nextTeam, rulesOf } from "@dropzone/shared";
import { useCanFullscreen, useTouch } from "@/lib/device";
import { sfx } from "@/game/audio";
import { inLobby, inRows, lineup } from "@/lib/lineup";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { useSettings } from "@/stores/settings";
import { slotColor, useFullscreen } from "../ui";
import { teamColor } from "./MatchSetup";
import NightGuide from "./NightGuide";
import MatchPicker, { MatchCard } from "./MatchPicker";

type LobbyState = NonNullable<ReturnType<typeof useGame.getState>["lobby"]>;
type Member = LobbyState["players"][number];

function Corner({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="flex h-12 min-w-14 flex-col items-center justify-center bg-ink/75 px-2 hover:bg-steel active:bg-steel desk:h-14 desk:flex-row desk:gap-2.5 desk:px-4">
      <svg viewBox="0 0 24 24" className="size-[1.375rem]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>{children}</svg>
      <span className="text-xs leading-tight desk:font-display desk:text-lg desk:font-semibold">{label}</span>
    </button>
  );
}

/**
 * The lobby. The squad has the screen; what is played and the start button sit together bottom left (under the thumb on a phone), the
 * players stand in a row beside them with a slot to fill, and everything about the match is chosen on a screen of its own.
 */
export default function LobbyView({ lobby, me, status, start }: { lobby: LobbyState; me: string | null; status: string; /** the one big button */ start: ReactNode }) {
  const go = useGame((s) => s.go), [picking, setPicking] = useState(false), [copied, setCopied] = useState<"code" | "link" | null>(null), [asked, setAsked] = useState<string | null>(null);
  const [full, toggleFull] = useFullscreen(), canFull = useCanFullscreen(), touch = useTouch();
  const host = lobby.hostId === me, edit = host && !lobby.running, teams = rulesOf(lobby).teams, shown = inLobby(lobby.players), extra = lobby.players.length - shown.length, open = MAX_PLAYERS - (extra ? lobby.players.filter((p) => !p.bot).length : lobby.players.length), many = shown.length > 5, url = `${window.location.origin}/join/${lobby.code}`;
  const mine = lobby.players.find((p) => p.id === me);
  const other = mine && teams && !lobby.running ? nextTeam(rulesOf(lobby), lobby.players.filter((p) => !p.bot).map((p) => p.team), mine.team) : null;
  const copy = async (what: "code" | "link") => {
    const text = what === "code" ? lobby.code : url;
    try { await navigator.clipboard.writeText(text); } catch { window.prompt("Copy this:", text); }
    setCopied(what); setTimeout(() => setCopied(null), 1600);
  };
  const invite = () => { if (touch && typeof navigator.share === "function") void navigator.share({ title: "DropZone", text: "Join my DropZone room", url }).catch(() => {}); else void copy("link"); };
  return (
    <div className="slide-in absolute inset-0 flex flex-col justify-between" data-testid="lobby">
      <header className="flex flex-wrap items-start gap-1.5 pl-[calc(var(--sl)+12px)] pr-[calc(var(--sr)+12px)] pt-[calc(var(--st)+10px)] desk:p-6">
        <button type="button" onClick={() => void copy("code")} className="flex h-12 items-center gap-3 bg-ink/75 px-3 text-left hover:bg-steel active:bg-steel desk:h-14 desk:gap-4 desk:px-4" aria-label={`Room code ${lobby.code}. Copy it`}>
          <span className="text-sm leading-tight text-ash max-[740px]:hidden desk:text-base desk:leading-tight">{copied === "code" ? <>Code<br />copied</> : <>Room<br />code</>}</span>
          <b className="font-display text-3xl font-bold leading-none tracking-[0.1em] desk:text-4xl" data-testid="room-code">{lobby.code}</b>
          {!touch && <svg viewBox="0 0 24 24" className="size-5 text-ash" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden><path d="M8 8h12v12H8zM4 16V4h12" /></svg>}
        </button>
        {mine && <Looks p={mine} />}
        <nav className="relative z-10 ml-auto flex gap-1.5">
          {hasZombies(lobby) && <NightGuide key={lobby.mode} waves={isWaves(lobby)} />}
          {canFull && <Corner label={touch ? (full ? "Exit full" : "Full") : full ? "Exit full screen" : "Full screen"} onClick={toggleFull}><path d={full ? "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" : "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"} /></Corner>}
          <Corner label="Settings" onClick={() => go("settings")}><path d="M3 7h10M19 7h2M3 17h2M11 17h10" /><circle cx="16" cy="7" r="3" /><circle cx="8" cy="17" r="3" /></Corner>
          <Corner label="Leave" onClick={() => void net.leave()}><path d="M10 4H4v16h6M9 12h11M16 8l4 4-4 4" /></Corner>
        </nav>
      </header>

      <div className="flex items-end gap-3 pb-[calc(var(--sb)+10px)] pl-[calc(var(--sl)+12px)] pr-[calc(var(--sr)+12px)] tall:flex-col-reverse tall:items-stretch tall:bg-ink/85 tall:pt-3 desk:gap-5 desk:p-6">
        <section className="w-[18rem] shrink-0 desk:w-[22rem] lg:w-[21rem] tall:w-full desk:lg:w-[25rem]" aria-label="Match">
          <MatchCard s={lobby} canEdit={edit} onClick={() => setPicking(true)} />
          <div className={`flex items-stretch bg-ink/75 text-sm desk:text-base ${other !== null ? "h-11" : "h-7 desk:h-9"}`}>
            <p className="flex min-w-0 flex-1 items-center px-3 leading-tight tabular-nums" data-testid="ready-count">{status}</p>
            {other !== null && <button type="button" onClick={() => net.send("team", other)} className="flex items-center gap-2 border-x border-line bg-steel px-3 font-display text-base font-semibold hover:bg-line active:bg-line desk:text-lg"><i className="size-3" style={{ background: teamColor(other) }} />Join {TEAM_NAMES[other]}</button>}
          </div>
          {start}
        </section>
        <ul className={`min-w-0 flex-1 items-end justify-center gap-1.5 ${many ? "grid grid-cols-5 desk:min-[1024px]:[&>li]:max-w-none" : "flex"} max-[740px]:grid max-[740px]:grid-cols-3 desk:max-lg:grid desk:max-lg:grid-cols-3 tall:grid tall:grid-cols-3 tall:items-stretch`} aria-label="Players">
          {inRows(lineup(shown, me)).map(({ p }) => <Slot key={p.id} p={p} me={p.id === me} isHost={p.id === lobby.hostId} color={teams ? teamColor(p.team) : slotColor(p.slot)} canKick={edit && p.id !== me} running={lobby.running} asked={asked === p.id} onAsk={(on) => setAsked(on ? p.id : null)} />)}
          {extra > 0 && <li className="flex h-14 min-w-0 max-w-32 flex-1 items-center justify-center bg-ink/75 px-1 text-center font-display text-lg font-semibold leading-tight max-[740px]:max-w-none tall:max-w-none desk:h-16 desk:text-xl desk:min-[741px]:max-w-44" data-testid="more-bots">{extra} more bots</li>}
          {open > 0 && (
            <li className="min-w-0 max-w-32 flex-1 max-[740px]:max-w-none tall:max-w-none desk:min-[741px]:max-w-44">
              <button type="button" onClick={invite} data-testid="invite" className="flex h-14 w-full items-center justify-center gap-2 border-2 border-dashed border-ash bg-ink/75 px-1 hover:bg-steel active:bg-steel desk:h-16">
                <svg viewBox="0 0 20 20" className="size-5 shrink-0" stroke="currentColor" strokeWidth="2.500" aria-hidden><path d="M10 3v14M3 10h14" /></svg>
                <span className="min-w-0 text-left leading-none"><b className="block font-display text-lg font-semibold leading-none desk:text-xl desk:leading-none">{touch ? "Invite" : copied === "link" ? "Copied" : "Copy link"}</b><span className="mt-0.5 block truncate text-xs text-ash desk:mt-1 desk:text-sm desk:leading-none">{touch && copied === "link" ? "Link copied" : `${open} open`}</span></span>
              </button>
            </li>
          )}
        </ul>
      </div>
      {picking && <MatchPicker value={lobby} canEdit={edit} onDone={(s) => net.send("settings", { mode: s.mode, map: s.map, size: s.size, duration: s.duration, target: s.target, squad: s.squad, zombies: s.zombies, recall: s.recall, bots: s.bots, skill: s.skill })} onClose={() => setPicking(false)} />}
    </div>
  );
}

/** Your own character: man or woman, and which of them. The figure in the middle of the lobby changes at once. */
function Looks({ p }: { p: Member }) {
  const turn = (by: number) => { const look = ((useSettings.getState().look ?? p.look) + by + LOOKS) % LOOKS; sfx.ui(); useSettings.getState().set({ look }); net.send("look", look); };
  const arrow = (by: 1 | -1) => (
    <button type="button" aria-label={by > 0 ? "Next character" : "Previous character"} onClick={() => turn(by)} className="flex h-12 w-11 shrink-0 items-center justify-center bg-ink/75 hover:bg-steel active:bg-steel desk:h-14">
      <svg viewBox="0 0 12 20" className="h-5 w-3 fill-none stroke-current" strokeWidth="3" aria-hidden><path d={by > 0 ? "M2 2l8 8-8 8" : "M10 2l-8 8 8 8"} /></svg>
    </button>
  );
  return (
    <div className="flex gap-1.5 tall:order-last tall:w-full">
    <div role="group" aria-label="Character" className="flex">
      {arrow(-1)}<span className="flex h-12 w-13 items-center desk:h-14 desk:w-16 justify-center bg-ink/75 font-display text-lg font-semibold tabular-nums" aria-live="polite" data-testid="look">{p.look + 1}/{LOOKS}</span>{arrow(1)}
    </div>
    <div role="group" aria-label="Man or woman" className="flex">
      {[false, true].map((w) => <button key={String(w)} type="button" aria-pressed={p.woman === w} onClick={() => { sfx.ui(); useSettings.getState().set({ woman: w }); net.send("woman", w); }}
        className={`h-12 px-3 font-display text-lg desk:h-14 desk:px-4 desk:text-xl font-semibold ${p.woman === w ? "bg-bone text-ink" : "bg-ink/75 hover:bg-steel active:bg-steel"}`}>{w ? "Woman" : "Man"}</button>)}
    </div>
    </div>
  );
}

function Slot({ p, me, isHost, color, canKick, running, asked, onAsk }: { p: Member; me: boolean; isHost: boolean; color: string; canKick: boolean; running: boolean; asked: boolean; onAsk: (on: boolean) => void }) {
  const [text, tone] = p.bot ? ["Bot", "text-ash"] : !p.connected ? ["Reconnecting", "text-blood"] : running ? (p.playing ? ["In the match", "text-ember"] : ["In the lobby", "text-ash"]) : !p.loaded ? ["Loading", "text-ash"] : isHost ? ["Host", "text-ember"] : p.ready ? ["Ready", "text-olive"] : ["Not ready", "text-ash"];
  const face = (
    <>
      <span className="flex items-center gap-1"><b className="min-w-0 flex-1 truncate font-display text-lg font-bold leading-tight desk:text-xl desk:leading-tight">{p.name}</b>
        {canKick && <svg viewBox="0 0 4 16" className="h-4 w-1 shrink-0 fill-ash" aria-hidden><circle cx="2" cy="2" r="1.500" /><circle cx="2" cy="8" r="1.500" /><circle cx="2" cy="14" r="1.500" /></svg>}</span>
      <span className={`block truncate text-sm font-semibold leading-tight desk:text-base desk:leading-tight ${tone}`}>{text}</span>
    </>
  );
  const box = `block h-14 w-full border-t-4 px-2 pt-1 text-left desk:h-16 desk:px-3 ${canKick ? "hover:bg-steel" : ""} ${me ? "bg-steel/95" : "bg-ink/85"}`;
  return (
    <li className="relative min-w-0 max-w-32 flex-1 max-[740px]:max-w-none tall:max-w-none desk:min-[741px]:max-w-44">
      {canKick ? <button type="button" aria-expanded={asked} aria-label={`${p.name}, ${text}. Options`} onClick={() => onAsk(!asked)} className={box} style={{ borderColor: color }}>{face}</button> : <div className={box} style={{ borderColor: color }}>{face}</div>}
      {asked && canKick && <button type="button" onClick={() => { onAsk(false); net.send("kick", p.id); }} className="absolute inset-x-0 bottom-full mb-1.5 h-11 truncate bg-blood px-1 font-display text-lg font-semibold hover:brightness-110 active:brightness-90" aria-label={`Remove ${p.name}`}>Remove</button>}
    </li>
  );
}
