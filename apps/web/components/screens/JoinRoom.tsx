"use client";

import { useEffect, useRef, useState } from "react";
import { CODE_LENGTH } from "@dropzone/shared";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, ErrorLine, Sheet } from "../ui";
import NameField, { useHasName } from "./NameField";

export default function JoinRoom() {
  const go = useGame((s) => s.go);
  const busy = useGame((s) => s.busy);
  const invite = useGame((s) => s.invite);
  const named = useHasName();
  const [code, setCode] = useState(invite ?? "");
  const tried = useRef(false);

  // An invite link with a known nickname goes straight in.
  useEffect(() => {
    if (invite && named && !tried.current) { tried.current = true; void net.join(invite); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const back = () => { useGame.getState().set({ invite: null }); window.history.replaceState(null, "", "/"); go("menu"); };
  const join = () => { if (named && code) void net.join(code); };
  return (
    <Sheet title={invite ? "You're invited" : "Join room"} onBack={back}>
      <div className="space-y-6 short:space-y-3">
        {invite && <p className="text-lg text-ash">Pick a nickname and you're in.</p>}
        <NameField autoFocus={!named} onEnter={join} />
        <label className="block">
          <span className="mb-2 block text-ash">Room code</span>
          <input className="field h-20 short:h-14 short:text-4xl text-center font-display text-5xl font-bold uppercase tracking-[0.3em]" value={code} maxLength={CODE_LENGTH} placeholder="ABC23" autoComplete="off" spellCheck={false} name="code"
            autoCapitalize="characters" inputMode="text" autoFocus={named} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
            onPaste={(e) => {
              const m = e.clipboardData.getData("text").match(/join\/([a-z0-9]+)/i);
              if (m) { e.preventDefault(); setCode(m[1].toUpperCase().slice(0, CODE_LENGTH)); }
            }}
            onKeyDown={(e) => e.key === "Enter" && join()} />
        </label>
        <ErrorLine />
        <Btn main className="h-14 w-full text-2xl" disabled={!!busy || !named || code.length < CODE_LENGTH} onClick={join}>{busy ?? "Join"}</Btn>
      </div>
    </Sheet>
  );
}
