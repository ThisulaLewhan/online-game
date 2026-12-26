"use client";

import { cleanNickname } from "@dropzone/shared";
import { useSettings } from "@/stores/settings";

export default function NameField({ autoFocus, onEnter }: { autoFocus?: boolean; onEnter?: () => void }) {
  const nickname = useSettings((s) => s.nickname);
  return (
    <label className="block">
      <span className="mb-2 block text-ash touch:text-bone short:mb-1 short:[text-shadow:0_1px_3px_#000]">Your nickname</span>
      <input className="field" value={nickname} maxLength={16} autoFocus={autoFocus} placeholder="What friends call you" autoComplete="off" spellCheck={false} name="nickname"
        onChange={(e) => useSettings.getState().set({ nickname: e.target.value })}
        onBlur={(e) => useSettings.getState().set({ nickname: cleanNickname(e.target.value) })}
        onKeyDown={(e) => e.key === "Enter" && onEnter?.()} />
    </label>
  );
}
export const useHasName = () => useSettings((s) => cleanNickname(s.nickname).length > 0);
