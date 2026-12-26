"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MAX_PLAYERS } from "@dropzone/shared";
import { net, SERVER_URL } from "@/lib/net";
import { useGame } from "@/stores/game";
import { detectQuality, useSettings } from "@/stores/settings";
import Hud from "./hud/Hud";
import CreateRoom from "./screens/CreateRoom";
import HowToPlay from "./screens/HowToPlay";
import JoinRoom from "./screens/JoinRoom";
import Lobby from "./screens/Lobby";
import MainMenu from "./screens/MainMenu";
import Results from "./screens/Results";
import SettingsScreen from "./screens/SettingsScreen";
import { Toasts } from "./ui";

const GameCanvas = dynamic(() => import("@/game/GameCanvas"), { ssr: false });

export default function GameShell({ inviteCode }: { inviteCode?: string }) {
  const [booted, setBooted] = useState(false);
  const screen = useGame((s) => s.screen);
  const phase = useGame((s) => s.lobby?.phase);
  const result = useGame((s) => s.result);
  const quality = useSettings((s) => s.quality);

  useEffect(() => {
    if (!useSettings.getState().quality) useSettings.getState().set({ quality: detectQuality() });
    // Free hosting tiers sleep; poke the server now so it is awake by the time someone hits Create.
    fetch(`${SERVER_URL}/health`).catch(() => {});
    void net.resume().then((back) => {
      if (!back && inviteCode) useGame.getState().set({ invite: inviteCode, screen: "join" });
      setBooted(true);
    });
  }, [inviteCode]);

  const inGame = screen === "lobby" && (phase === "countdown" || phase === "playing" || phase === "ended") && !result;

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink">
      {booted && quality && <GameCanvas key={quality} />}
      {!inGame && !result && <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/85 via-ink/35 to-transparent tall:bg-gradient-to-t tall:from-ink tall:via-ink/45 tall:to-ink/55" />}
      {screen === "menu" && <MainMenu />}
      {screen === "create" && <CreateRoom />}
      {screen === "join" && <JoinRoom />}
      {screen === "howto" && <HowToPlay />}
      {screen === "settings" && <SettingsScreen />}
      {screen === "lobby" && !inGame && !result && <Lobby />}
      {inGame && <Hud />}
      {result && screen === "lobby" && <Results />}
      <Toasts />
      <Loading />
      <LinkLost />
    </main>
  );
}

function Loading() {
  const ready = useGame((s) => s.worldReady);
  const loaded = useGame((s) => s.loaded);
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!ready) { setGone(false); return; }
    const t = setTimeout(() => setGone(true), 600);
    return () => clearTimeout(t);
  }, [ready]);
  if (gone) return null;
  return (
    <div className={`absolute inset-0 z-50 flex flex-col justify-end bg-ink p-10 transition-opacity duration-500 ${ready ? "pointer-events-none opacity-0" : ""}`} role="status">
      <p className="font-stencil text-7xl leading-none">DROPZONE</p>
      <p className="mt-3 text-ash">Building the island for {MAX_PLAYERS} players</p>
      <div className="mt-5 h-1 w-full max-w-lg bg-steel"><div className="h-full bg-ember transition-[width] duration-200" style={{ width: `${Math.round(loaded * 100)}%` }} /></div>
    </div>
  );
}

function LinkLost() {
  const link = useGame((s) => s.link);
  if (link === "ok") return null;
  return (
    <div className="absolute inset-x-0 top-24 z-40 flex justify-center" role="alert">
      <p className="panel border-l-4 border-l-ember px-5 py-3 text-lg">Connection lost. Reconnecting, your place is held.</p>
    </div>
  );
}
