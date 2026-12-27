"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MAPS, mapKey } from "@dropzone/shared";
import { sfx } from "@/game/audio";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { detectQuality, useSettings } from "@/stores/settings";
import { MapImage } from "./MapPicker";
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
    void net.probe();
    void net.resume().then((back) => {
      if (!back && inviteCode) useGame.getState().set({ invite: inviteCode, screen: "join" });
      setBooted(true);
    });
  }, [inviteCode]);

  const loading = useLoading();
  const inGame = screen === "lobby" && (phase === "countdown" || phase === "playing" || phase === "ended") && !result;

  useEffect(() => sfx.music(loading || (!inGame && !result)), [loading, inGame, result]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink">
      {booted && quality && <GameCanvas key={quality} />}
      {!inGame && !result && screen !== "lobby" && <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-ink/85 via-ink/35 to-transparent tall:bg-gradient-to-t tall:from-ink tall:via-ink/45 tall:to-ink/55" />}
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

/** True on the first load, and while the map of a match that has begun is still on its way. */
function useLoading() {
  const ready = useGame((s) => s.mapReady), want = useGame((s) => s.lobby && mapKey(s.lobby.map, s.lobby.size)), playing = useGame((s) => !!s.lobby && s.lobby.phase !== "lobby");
  return !useGame((s) => s.worldReady) || (playing && want !== ready);
}

/** Covers the first load, and a map change that catches someone after the match has begun. */
function Loading() {
  const mapLoading = useGame((s) => s.mapLoading), want = useGame((s) => s.lobby?.map), up = !useLoading();
  const loaded = useGame((s) => s.loaded), map = mapLoading ?? want ?? "island";
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!up) { setGone(false); return; }
    const t = setTimeout(() => setGone(true), 600);
    return () => clearTimeout(t);
  }, [up]);
  if (gone && up) return null;
  return (
    <div className={`absolute inset-0 z-50 flex flex-col justify-end bg-ink transition-opacity duration-500 ${up ? "pointer-events-none opacity-0" : ""}`} role="status" data-testid="loading">
      <MapImage id={map} className="absolute inset-0 size-full" />
      <div className="relative bg-ink/85 p-10 touch:py-5 touch:pl-[calc(var(--sl)+20px)] touch:pr-5">
        <p className="font-stencil text-7xl leading-none touch:text-5xl">{MAPS[map].name}</p>
        <p className="mt-3 max-w-2xl text-lg leading-snug">{MAPS[map].blurb}</p>
        <div className="mt-5 flex items-center gap-4"><div className="h-1.5 w-full max-w-xl bg-steel"><div className="h-full bg-ember transition-[width] duration-200" style={{ width: `${Math.round(loaded * 100)}%` }} /></div><span className="font-display text-xl font-semibold tabular-nums">{Math.round(loaded * 100)}%</span></div>
      </div>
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
