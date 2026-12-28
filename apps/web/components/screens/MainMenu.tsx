"use client";

import { MODES, defaultSettings } from "@dropzone/shared";
import { useEffect, useState } from "react";
import { sfx } from "@/game/audio";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, clock, ErrorLine, FullscreenBtn, InstallTip } from "../ui";
import NameField, { useHasName } from "./NameField";

type Back = NonNullable<Awaited<ReturnType<typeof net.comeback>>>;
/** The room this player left and can still return to, looked up again now and then while the menu is open. */
function useComeback() {
  const [back, setBack] = useState<Back | null>(null), [now, setNow] = useState(0);
  useEffect(() => {
    let off = false;
    const ask = () => void net.comeback().then((b) => { if (!off) { setBack(b); setNow(Date.now()); } }, () => {});
    ask();
    const slow = setInterval(ask, 8000), fast = setInterval(() => setNow(Date.now()), 1000);
    return () => { off = true; clearInterval(slow); clearInterval(fast); };
  }, []);
  return back && { ...back, match: back.match && (!back.until || back.until > now), left: back.until ? clock((back.until - now) / 1000) : null };
}

export default function MainMenu() {
  const go = useGame((s) => s.go);
  const busy = useGame((s) => s.busy);
  const named = useHasName();
  const back = useComeback();
  const [nag, setNag] = useState(false);
  const need = (fn: () => void) => () => { if (named) fn(); else { setNag(true); document.querySelector<HTMLInputElement>("input[name=nickname]")?.focus(); } };

  return (
    <div className="slide-in absolute inset-0 flex flex-col justify-between p-8 lg:p-14 touch:overflow-y-auto touch:pb-[calc(var(--sb)+20px)] touch:pl-[calc(var(--sl)+24px)] touch:pr-[calc(var(--sr)+24px)] touch:pt-[calc(var(--st)+28px)] short:flex-row short:items-center short:justify-between short:gap-5 short:py-3">
      <div>
        <h1 className="font-stencil text-[clamp(5rem,12vw,11rem)] leading-[0.8] tall:text-[clamp(3.9rem,21vw,9rem)] short:text-[clamp(3.6rem,10.5vw,7rem)]">DropZone</h1>
        <p className="mt-[max(1.75rem,2.6vw)] max-w-md text-xl leading-snug text-bone short:mt-6 short:max-w-xs short:text-base">Up to ten friends. Drop onto one of five islands and be the last ones standing, or fight on small maps where everyone comes straight back.</p>
        <InstallTip className="mt-4 max-w-md short:mt-3 short:max-w-xs" />
      </div>
      <div className="w-full max-w-sm space-y-3 tall:max-w-none short:max-w-[19rem] short:shrink-0 short:space-y-2">
        <ErrorLine />
        <NameField />
        {nag && !named && <p role="alert" className="text-ember">Enter a nickname first so friends know who you are.</p>}
        {back && (
          <Btn main className="h-16 w-full flex-col !gap-0 text-3xl leading-none short:h-14 short:text-2xl short:leading-none" disabled={!!busy} onClick={need(() => void net.join(back.code))} data-testid="rejoin">
            {busy ?? (back.match ? "Rejoin match" : `Back to room ${back.code}`)}<span className="font-text text-base font-medium normal-case leading-tight tracking-normal">{back.match ? `${MODES[back.mode].name}, ${back.left ? `${back.left} left to return` : "until it ends"}` : back.players ? `${back.players} ${back.players === 1 ? "player" : "players"} there now` : "Nobody there now, still open"}</span>
          </Btn>
        )}
        <Btn main={!back} className={back ? "w-full" : "h-16 w-full text-3xl short:h-12 short:text-2xl"} disabled={!!busy} onClick={need(() => void net.create(defaultSettings("classic")))}>{back ? "Play a new match" : busy ?? "Play"}</Btn>
        <div className="grid grid-cols-2 gap-3 short:gap-2">
          <Btn disabled={!!busy} onClick={need(() => go("create"))}>Create room</Btn>
          <Btn disabled={!!busy} onClick={() => go("join")}>Join room</Btn>
          <a href="/how-to-play" className="btn" onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); sfx.ui(); go("howto"); }} onPointerEnter={() => sfx.hover()}>How to play</a>
          <Btn onClick={() => go("settings")}>Settings</Btn>
        </div>
        <FullscreenBtn className="w-full short:h-10" />
      </div>
    </div>
  );
}
