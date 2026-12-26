"use client";

import { useState } from "react";
import { MAX_PLAYERS, MODES, type GameModeId } from "@dropzone/shared";
import { enterGameView } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, Choice, ErrorLine, Sheet } from "../ui";
import NameField, { useHasName } from "./NameField";

export default function CreateRoom() {
  const go = useGame((s) => s.go);
  const busy = useGame((s) => s.busy);
  const named = useHasName();
  const [mode, setMode] = useState<GameModeId>("classic");
  const [min, setMin] = useState(2);
  return (
    <Sheet title="Create room" onBack={() => go("menu")}>
      <div className="space-y-7 touch:space-y-5">
        <NameField />
        <div>
          <Choice label="Game mode" value={mode} options={Object.values(MODES)} onChange={setMode} />
          <p className="mt-2 text-ash">{MODES[mode].summary}</p>
        </div>
        <div>
          <Choice label="Players needed to start" value={min} options={Array.from({ length: MAX_PLAYERS }, (_, i) => ({ id: i + 1, name: String(i + 1) }))} onChange={setMin} />
          <p className="mt-2 text-ash">{min === 1 ? "You can walk the island alone to practise." : `Rooms hold ${MAX_PLAYERS}. You can change this in the lobby.`}</p>
        </div>
        <ErrorLine />
        <Btn main className="h-14 w-full text-2xl" disabled={!!busy || !named} onClick={() => { void enterGameView(); void net.create(mode, min); }}>{busy ?? "Create room"}</Btn>
        {!named && <p className="text-ash">Add a nickname to continue.</p>}
      </div>
    </Sheet>
  );
}
