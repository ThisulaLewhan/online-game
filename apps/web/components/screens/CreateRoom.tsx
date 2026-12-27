"use client";

import { useState } from "react";
import { defaultSettings, type MatchSettings } from "@dropzone/shared";
import { enterGameView } from "@/lib/device";
import { net } from "@/lib/net";
import { useGame } from "@/stores/game";
import { Btn, ErrorLine, Sheet } from "../ui";
import MatchPicker, { MatchCard } from "./MatchPicker";
import NameField, { useHasName } from "./NameField";

export default function CreateRoom() {
  const go = useGame((s) => s.go);
  const busy = useGame((s) => s.busy);
  const named = useHasName(), [picking, setPicking] = useState(false);
  const [rules, setRules] = useState<MatchSettings>(() => defaultSettings("classic"));
  const create = <Btn main className="h-14 w-full text-2xl" disabled={!!busy || !named} onClick={() => { void enterGameView(); void net.create(rules); }}>{busy ?? "Create room"}</Btn>;
  return (
    <Sheet title="Create room" onBack={() => go("menu")} wide>
      <div className="grid grid-cols-2 items-start gap-5 tall:grid-cols-1">
        <NameField />
        <div><p className="mb-2 text-ash">First match</p><MatchCard s={rules} canEdit onClick={() => setPicking(true)} /></div>
        <div className="col-span-2 space-y-2 tall:col-span-1"><ErrorLine />{create}<p className="text-ash">{named ? "All of this can be changed in the lobby." : "Add a nickname to continue."}</p></div>
      </div>
      {picking && <MatchPicker value={rules} canEdit onDone={setRules} onClose={() => setPicking(false)} />}
    </Sheet>
  );
}
