"use client";

import { useState } from "react";
import { useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { useSettings, type Quality } from "@/stores/settings";
import { Btn, Choice, FullscreenBtn, Sheet } from "../ui";
import ControlsEditor from "./ControlsEditor";

function Slider({ label, value, min, max, step, onChange, show }: { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; show: (v: number) => string }) {
  return (
    <label className="block">
      <span className="mb-1 flex justify-between text-ash"><span>{label}</span><span className="text-bone">{show(value)}</span></span>
      <input type="range" className="h-8 w-full accent-ember" value={value} min={min} max={max} step={step} onChange={(e) => onChange(Number(e.target.value))} />
    </label>
  );
}
function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between py-1.5 text-lg">
      <span>{label}</span><input type="checkbox" className="size-6 accent-ember" checked={on} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function SettingsForm() {
  const s = useSettings();
  const touch = useTouch();
  const inMatch = useGame((g) => g.screen === "lobby" && g.lobby?.phase === "playing");
  const [editing, setEditing] = useState(false);
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  return (
    <div className="space-y-6">
      {touch && (
        <div>
          <Btn className="w-full" onClick={() => setEditing(true)}>Customize controls</Btn>
          <p className="mt-2 text-ash">Move, resize and fade the on-screen buttons, or switch to left-handed.</p>
          {editing && <ControlsEditor onClose={() => setEditing(false)} />}
        </div>
      )}
      <div>
        <Choice<Quality> label="Graphics" value={s.quality ?? "medium"} options={[{ id: "low", name: "Low" }, { id: "medium", name: "Medium" }, { id: "high", name: "High" }]} onChange={(quality) => s.set({ quality })} />
        <p className="mt-2 text-ash">{inMatch ? "Changing this rebuilds the map and takes a few seconds. You can still be shot." : touch ? "Low is the coolest and longest-lasting. High adds shadows and more grass, and warms the phone up." : "Low removes short grass and shadows. Medium adds both, with bloom and colour grading. High adds contact shading, sun shafts and denser grass. Tall grass to hide in is the same on every setting."}</p>
      </div>
      {touch && <Choice<30 | 60> label="Frame rate" value={s.mobileFps} options={[{ id: 30, name: "30, saves battery" }, { id: 60, name: "60, smoother" }]} onChange={(mobileFps) => s.set({ mobileFps })} />}
      <Toggle label="Lower resolution when the frame rate drops" on={s.adaptive} onChange={(adaptive) => s.set({ adaptive })} />
      <Toggle label="Show frame rate and ping" on={s.showFps} onChange={(showFps) => s.set({ showFps })} />
      {!touch && <Toggle label="Show the list of keys during a match (K)" on={s.keyHints} onChange={(keyHints) => s.set({ keyHints })} />}
      {touch
        ? <Slider label="Look sensitivity" value={s.touchSensitivity} min={0.3} max={3} step={0.05} show={(v) => v.toFixed(2)} onChange={(touchSensitivity) => s.set({ touchSensitivity })} />
        : <Slider label="Mouse sensitivity" value={s.sensitivity} min={0.2} max={3} step={0.05} show={(v) => v.toFixed(2)} onChange={(sensitivity) => s.set({ sensitivity })} />}
      <Slider label="Aiming sensitivity" value={s.aimSensitivity} min={0.2} max={2} step={0.05} show={(v) => v.toFixed(2)} onChange={(aimSensitivity) => s.set({ aimSensitivity })} />
      <Slider label="Scope sensitivity, 2x and up" value={s.scopeSensitivity} min={0.3} max={2} step={0.05} show={(v) => v.toFixed(2)} onChange={(scopeSensitivity) => s.set({ scopeSensitivity })} />
      <Choice<"sight" | "shoulder"> label="Aiming without a scope" value={s.sightView} options={[{ id: "sight", name: "Through the sight" }, { id: "shoulder", name: "Over the shoulder" }]} onChange={(sightView) => s.set({ sightView })} />
      {touch
        ? <Choice<"tap" | "hold"> label="Aim button" value={s.aimHold ? "hold" : "tap"} options={[{ id: "tap", name: "Tap on, tap off" }, { id: "hold", name: "While held" }]} onChange={(v) => s.set({ aimHold: v === "hold" })} />
        : <Choice<"up" | "down" | "off"> label="Mouse wheel in a sniper scope" value={s.wheel} options={[{ id: "up", name: "Up zooms in" }, { id: "down", name: "Down zooms in" }, { id: "off", name: "Off" }]} onChange={(wheel) => s.set({ wheel })} />}
      {touch && <Toggle label="Vibrate on button presses" on={s.haptics} onChange={(haptics) => s.set({ haptics })} />}
      <Toggle label="Aim assist" on={s.aimAssist} onChange={(aimAssist) => s.set({ aimAssist })} />
      <div>
        <Toggle label="Auto scope" on={s.autoScope} onChange={(autoScope) => s.set({ autoScope })} />
        <p className="text-ash">Shooting with a red dot, holographic or 2x sight looks through it first. Rifles then fire while you hold; single-shot weapons fire when you let go. Sniper scopes stay up to you.</p>
      </div>
      <Toggle label="Invert vertical look" on={s.invertY} onChange={(invertY) => s.set({ invertY })} />
      <Slider label="Volume" value={s.volume} min={0} max={1} step={0.02} show={pct} onChange={(volume) => s.set({ volume })} />
      <Slider label="Lobby music" value={s.music} min={0} max={1} step={0.02} show={pct} onChange={(music) => s.set({ music })} />
      <Toggle label="Mute all sound" on={s.muted} onChange={(muted) => s.set({ muted })} />
    </div>
  );
}

export default function SettingsScreen() {
  const back = useGame((g) => g.back);
  const go = useGame((g) => g.go);
  return (
    <Sheet title="Settings" onBack={() => go(back)}>
      <SettingsForm />
      <FullscreenBtn className="mt-8" />
    </Sheet>
  );
}
