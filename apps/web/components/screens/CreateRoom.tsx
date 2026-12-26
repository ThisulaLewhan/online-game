"use client";

import { useState } from "react";
import { AREAS, MAX_PLAYERS, defaultSettings, mergeSettings, type MatchSettings } from "@dropzone/shared";
import { enterGameView } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, ErrorLine, Sheet } from "../ui";
import MatchSetup from "./MatchSetup";
import NameField, { useHasName } from "./NameField";

export default function CreateRoom() {
  const go = useGame((s) => s.go);
  const busy = useGame((s) => s.busy);
  const named = useHasName();
  const [rules, setRules] = useState<MatchSettings>(() => defaultSettings("ffa"));
  return (
    <Sheet title="Create room" onBack={() => go("menu")}>
      <div className="space-y-7 touch:space-y-5">
        <NameField />
        <MatchSetup value={rules} onChange={(p) => setRules((r) => mergeSettings(r, p, AREAS.length))} startOpen />
        <p className="text-ash">{rules.minPlayers === 1 ? "You can start alone to practise." : `Rooms hold ${MAX_PLAYERS}. All of this can be changed in the lobby.`}</p>
        <ErrorLine />
        <Btn main className="h-14 w-full text-2xl" disabled={!!busy || !named} onClick={() => { void enterGameView(); void net.create(rules); }}>{busy ?? "Create room"}</Btn>
        {!named && <p className="text-ash">Add a nickname to continue.</p>}
      </div>
    </Sheet>
  );
}
