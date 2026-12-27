"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { MAPS, mapKey } from "@dropzone/shared";
import { sfx } from "@/game/audio";
import { stayAwake } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { detectQuality, useSettings } from "@/stores/settings";
import { MapImage } from "./MapPicker";
import JoinRoom from "./screens/JoinRoom";
import MainMenu from "./screens/MainMenu";
import { Toasts } from "./ui";

// Only the menu is needed at first. The rest follows by itself right after, so no tap has to wait for it.
const load = {
  canvas: () => import("@/game/GameCanvas"), hud: () => import("./hud/Hud"), lobby: () => import("./screens/Lobby"), create: () => import("./screens/CreateRoom"),
  results: () => import("./screens/Results"), howto: () => import("./screens/HowToPlay"), settings: () => import("./screens/SettingsScreen"),
};
const GameCanvas = dynamic(load.canvas, { ssr: false }), Hud = dynamic(load.hud), Lobby = dynamic(load.lobby), CreateRoom = dynamic(load.create);
const Results = dynamic(load.results), HowToPlay = dynamic(load.howto), SettingsScreen = dynamic(load.settings);

export default function GameShell({ inviteCode }: { inviteCode?: string }) {
  const [booted, setBooted] = useState(false);
  const screen = useGame((s) => s.screen);
  const phase = useGame((s) => s.lobby?.phase);
  const result = useGame((s) => s.result);
  const quality = useSettings((s) => s.quality);

  useEffect(() => {
    if (!useSettings.getState().quality) useSettings.getState().set({ quality: detectQuality() });
    const quiet = (p: Promise<unknown>) => p.catch(() => { /* asked for again when it is needed */ });
    void quiet(load.canvas()).then(async () => { for (const part of [load.lobby, load.create, net.client.bind(net), load.hud, load.settings, load.howto, load.results]) await quiet(part()); });
    // Free hosting tiers sleep; poke the server now so it is awake by the time someone hits Create.
    void net.probe();
    void net.resume().then((back) => {
      if (!back && inviteCode) useGame.getState().set({ invite: inviteCode, screen: "join" });
      setBooted(true);
    });
  }, [inviteCode]);

  useEffect(stayAwake, []);
  const loading = useLoading();
  const inGame = screen === "lobby" && (phase === "countdown" || phase === "playing" || phase === "ended") && !result;

  // Quiet only while there is something to listen for: the winners and the result get the music again.
  const calm = loading || !inGame || phase === "ended";
  useEffect(() => sfx.music(calm), [calm]);

  return (
    <main className="fixed inset-0 overflow-hidden bg-ink">
      {booted && quality && <GameCanvas key={quality} />}
      <Backdrop />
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

/** A picture of the island until the real one is up. Menus and the lobby work in front of it from the start. */
function Backdrop() {
  const up = useGame((s) => s.worldReady), loaded = useGame((s) => s.loaded), map = useGame((s) => s.mapLoading ?? s.lobby?.map ?? "island");
  const [gone, setGone] = useState(false);
  useEffect(() => {
    if (!up) { setGone(false); return; }
    const t = setTimeout(() => setGone(true), 700);
    return () => clearTimeout(t);
  }, [up]);
  if (gone && up) return null;
  return (
    <div className={`pointer-events-none absolute inset-0 bg-ink transition-opacity duration-700 ${up ? "opacity-0" : ""}`} data-testid="backdrop">
      <MapImage id={map} first className="absolute inset-0 size-full" />
      <div className="absolute inset-x-0 bottom-0 h-1 bg-ink/60" role="progressbar" aria-label="Loading the island" aria-valuenow={Math.round(loaded * 100)}><div className="h-full origin-left bg-ember transition-transform duration-200" style={{ transform: `scaleX(${loaded})` }} /></div>
    </div>
  );
}

/** True while the map of a match that has begun is still on its way. */
function useLoading() {
  const ready = useGame((s) => s.mapReady), want = useGame((s) => s.lobby && mapKey(s.lobby.map, s.lobby.size)), playing = useGame((s) => !!s.lobby && s.lobby.phase !== "lobby");
  const up = useGame((s) => s.worldReady);
  return playing && (!up || want !== ready);
}

/** Covers everything when a match has begun and this device is not done with its map. */
function Loading() {
  const mapLoading = useGame((s) => s.mapLoading), want = useGame((s) => s.lobby?.map), up = !useLoading();
  const loaded = useGame((s) => s.loaded), map = mapLoading ?? want ?? "island";
  const [gone, setGone] = useState(true);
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
