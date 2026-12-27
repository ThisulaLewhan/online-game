"use client";

import { useEffect, useState } from "react";
import { LOAD_GRACE_MS, MAX_PLAYERS, MODES, TEAM_NAMES } from "@dropzone/shared";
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
  return <Btn className="flex-1" onClick={() => void navigator.share({ title: "DROPZONE", text: "Join my DROPZONE room", url }).catch(() => {})}>Share link</Btn>;
}

export default function Lobby() {
  const touch = useTouch();
  const lobby = useGame((s) => s.lobby);
  const me = useGame((s) => s.me);
  const go = useGame((s) => s.go);
  // A phone that never finishes loading must not hold the room up for good. The server waits as long as this.
  const slow = lobby?.players.filter((p) => p.connected && !p.loaded) ?? [], slowKey = `${lobby?.map}:${slow.map((p) => p.id)}`;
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

  return (
   <>
    <aside className="panel absolute bottom-7 right-7 w-96 p-4 touch:bottom-[calc(var(--sb)+12px)] touch:right-[calc(var(--sr)+12px)] tall:hidden short:w-52 short:p-2" aria-label="Map">
      <MapCard value={lobby.map} onPick={host ? (map) => net.send("settings", { map }) : undefined} />
    </aside>
    <section className="slide-in panel absolute inset-y-0 left-0 flex w-full max-w-md flex-col border-y-0 border-l-0 tall:top-auto tall:h-[70%] tall:max-w-none tall:border-r-0 tall:border-t short:max-w-[22rem]">
     <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-7 touch:gap-4 touch:overscroll-contain touch:py-4 touch:pl-[calc(var(--sl)+20px)] touch:pr-5">
      <div>
        <p className="text-ash">Room code</p>
        <p className="font-display text-7xl font-bold leading-none tracking-[0.12em] touch:text-5xl" data-testid="room-code">{lobby.code}</p>
        <div className="mt-4 flex gap-3 touch:mt-3">{touch && typeof navigator.share === "function" ? <ShareBtn url={url} /> : <CopyBtn text={url}>Copy link</CopyBtn>}<CopyBtn text={lobby.code}>Copy code</CopyBtn></div>
      </div>

      <div className="flex-1">
        <p className="mb-2 flex justify-between text-ash"><span>Squad</span><span>{lobby.players.length}/{MAX_PLAYERS}</span></p>
        <ul className="divide-y divide-steel border-y border-steel">
          {lobby.players.map((p) => (
            <li key={p.id} className="group flex h-13 items-center gap-3">
              <span className="flex size-9 shrink-0 items-center justify-center font-display text-xl font-bold text-ink" style={{ background: teams ? TEAM_COLORS[p.team] : SLOT_COLORS[p.slot] }}>{p.name[0]?.toUpperCase()}</span>
              <span className="min-w-0 flex-1 truncate text-lg">{p.name}{p.id === me && <span className="text-ash"> (you)</span>}</span>
              {teams && p.id === me && <button type="button" onClick={() => net.send("team", 1 - p.team)} className="min-h-11 px-2 underline underline-offset-4">Switch team</button>}
              {host && p.id !== me && <button type="button" onClick={() => net.send("kick", p.id)} className="px-2 py-1 text-ash underline-offset-2 hover:text-bone hover:underline" aria-label={`Remove ${p.name}`}>Remove</button>}
              <span className={`font-display text-lg font-semibold ${!p.connected ? "text-blood" : p.id === lobby.hostId ? "text-ember" : p.ready ? "text-olive" : "text-ash"}`}>
                {!p.connected ? "Reconnecting" : !p.loaded ? "Loading map" : p.id === lobby.hostId ? "Host" : p.ready ? "Ready" : "Not ready"}
              </span>
            </li>
          ))}
        </ul>
        {lobby.players.length < MAX_PLAYERS && <p className="mt-3 text-ash">Send the link to fill the other {MAX_PLAYERS - lobby.players.length === 1 ? "spot" : `${MAX_PLAYERS - lobby.players.length} spots`}.</p>}
      </div>

      <div className="space-y-4">
        <MatchSetup mapElsewhere value={lobby} disabled={!host} onChange={(p) => net.send("settings", p)} />
      </div>

     </div>
      <div className="space-y-3 border-t border-line px-7 pb-7 pt-5 touch:space-y-2 touch:pb-[calc(var(--sb)+12px)] touch:pl-[calc(var(--sl)+20px)] touch:pr-5 touch:pt-3 short:flex short:flex-row-reverse short:gap-2 short:space-y-0">
        {host
          ? <Btn main className="h-16 w-full text-2xl touch:h-13 short:h-12 short:flex-1 short:px-3 short:text-xl" disabled={!!blocker} onClick={() => { void enterGameView(); net.send("start"); }}>{blocker ? <span className="truncate text-lg normal-case short:whitespace-normal short:text-base short:leading-tight">{blocker}</span> : "Start match"}</Btn>
          : <Btn main={!mine?.ready} className="h-16 w-full text-2xl touch:h-13 short:h-12 short:flex-1 short:px-3 short:text-xl" onClick={() => { if (!mine?.ready) void enterGameView(); net.send("ready", !mine?.ready); }}>{mine?.ready ? (touch ? "Ready. Tap to cancel" : "Ready. Click to cancel") : "Ready up"}</Btn>}
        <div className="flex gap-3 *:flex-1 touch:gap-2 short:*:flex-none">
          <Btn onClick={() => go("settings")} className="px-2 touch:h-11 short:h-12">Settings</Btn>
          <FullscreenBtn className="whitespace-nowrap px-2 touch:h-11 short:hidden" />
          <Btn onClick={() => void net.leave()} className="px-2 touch:h-11 short:h-12">Leave</Btn>
        </div>
      </div>
    </section>
   </>
  );
}
