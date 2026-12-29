"use client";

import { useEffect, useState } from "react";
import { LOAD_GRACE_MS, rulesOf, teamGap } from "@dropzone/shared";
import { enterGameView, useTouch } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn } from "../ui";
import LobbyView from "./LobbyView";

export default function Lobby() {
  const touch = useTouch();
  const lobby = useGame((s) => s.lobby);
  const me = useGame((s) => s.me);
  // A phone that never finishes loading must not hold the room up for good. The server waits as long as this.
  const slow = lobby?.players.filter((p) => p.connected && !p.loaded) ?? [], slowKey = `${lobby?.map}${lobby?.size}:${slow.map((p) => p.id)}`;
  const [patient, setPatient] = useState(true);
  useEffect(() => { setPatient(true); const t = setTimeout(() => setPatient(false), LOAD_GRACE_MS + 500); return () => clearTimeout(t); }, [slowKey]);
  if (!lobby) return null;
  const host = lobby.hostId === me;
  const mine = lobby.players.find((p) => p.id === me);
  const here = lobby.players.filter((p) => p.connected);
  const waiting = here.filter((p) => !p.ready && p.id !== lobby.hostId);
  const blocker = waiting.length ? `Waiting for ${waiting.map((p) => p.name).join(", ")}` : slow.length && patient ? (slow.length === 1 && slow[0].id === me ? "Loading the map" : `${slow.map((p) => p.name).join(", ")} ${slow.length > 1 ? "are" : "is"} loading the map`) : teamGap(rulesOf(lobby), here.map((p) => p.team));

  const people = here.filter((p) => !p.bot), ready = people.filter((p) => p.ready || p.id === lobby.hostId).length;
  const size = touch ? "h-14 w-full px-3 text-2xl" : "h-16 w-full text-3xl";
  const inside = lobby.players.filter((p) => p.playing && !p.bot).length;
  // A match is on, and this player stepped out of it or came later.
  if (lobby.running) {
    const back = lobby.back && <Btn main className={size} onClick={() => { void enterGameView(); net.send("in"); }} data-testid="back-in">Rejoin match</Btn>;
    const end = host && !inside && <Btn main={!back} className={back ? "w-full" : size} onClick={() => net.send("endMatch")} data-testid="end-match">End match</Btn>;
    return <LobbyView lobby={lobby} me={me} start={<>{back}{end || (!back && <Btn className={size} disabled><span className="text-lg normal-case leading-tight short:text-base short:leading-none">You play in the next match</span></Btn>)}</>}
      status={inside ? `Match running, ${inside} ${inside === 1 ? "player" : "players"} in it` : "Match running, nobody in it"} />;
  }
  const start = host
        ? <Btn main className={size} disabled={!!blocker} onClick={() => { void enterGameView(); net.send("start"); }}>{blocker ? <span className="text-lg normal-case leading-tight short:text-base short:leading-none">{blocker}</span> : "Start match"}</Btn>
        : <Btn main={!mine?.ready} className={`${size} ${mine?.ready ? "!border-olive !bg-[#39452a]" : ""}`} onClick={() => { if (!mine?.ready) void enterGameView(); net.send("ready", !mine?.ready); }}>{mine?.ready ? <span className="leading-none">Ready<span className="mt-1 block text-sm font-medium normal-case text-ash short:mt-0.5 short:text-xs">{touch ? "Tap" : "Click"} to cancel</span></span> : "Ready up"}</Btn>;
  return <LobbyView lobby={lobby} me={me} start={start} status={`${ready} of ${people.length} ready`} />;
}
