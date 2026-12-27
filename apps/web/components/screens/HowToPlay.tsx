"use client";

import { MODES, ZONE_STAGES } from "@dropzone/shared";
import { useCanFullscreen, useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { Sheet } from "../ui";

export const KEYS: [string, string][] = [
  ["W A S D", "Move"], ["Shift", "Sprint, or hold breath in a scope"], ["Mouse wheel", "Change sight while aiming"], ["Q", "Next sight"], ["Space", "Jump"], ["C", "Crouch on or off"], ["Z", "Lie down or get up"], ["Mouse", "Look"],
  ["Left click", "Shoot"], ["Right click", "Aim"], ["R", "Reload"], ["1 / 2", "Switch weapon"], ["E", "Pick up"],
  ["H", "Use med kit"], ["M", "Map"], ["Tab", "Scores"], ["Esc", "Menu"],
];

const TOUCH: [string, string][] = [
  ["Left thumb", "Move"], ["Push stick up", "Sprint"], ["Push further up", "Keep running"], ["Drag right side", "Look"],
  ["Bullets", "Shoot, drag to track"], ["Crosshair", "Aim on or off"], ["1.5x, 4x ...", "Change sight while aiming"], ["Wave", "Hold breath in a scope"], ["Up arrows", "Jump"], ["Down arrow", "Crouch on or off"], ["Flat figure", "Lie down or get up"], ["Circle arrow", "Reload"],
  ["Weapon boxes", "Switch weapon"], ["Med box", "Use med kit"], ["Item card", "Pick up"], ["Small map", "Open map"],
];

export default function HowToPlay() {
  const touch = useTouch();
  const full = useCanFullscreen();
  const back = useGame((s) => s.back);
  const go = useGame((s) => s.go);
  return (
    <Sheet title="How to play" onBack={() => go(back)} wide>
      {touch && !full && <p className="mb-5 border-l-4 border-ember pl-4 text-lg">On iPhone, open the Share menu and choose Add to Home Screen. Started from there, the game fills the whole screen.</p>}
      <h2 className="mb-2 font-display text-2xl font-bold uppercase">Game modes</h2>
      <dl className="mb-8">
        {Object.values(MODES).map((m) => <div key={m.id} className="grid gap-x-6 border-b border-steel py-2 text-lg leading-snug sm:grid-cols-[11rem_1fr]"><dt className="font-display font-semibold">{m.name}</dt><dd className="text-ash">{m.summary}</dd></div>)}
      </dl>
      <h2 className="mb-3 font-display text-2xl font-bold uppercase">Battle royale and controls</h2>
      <div className="grid gap-10 md:grid-cols-2 touch:gap-6">
        <ol className="space-y-5 text-lg leading-snug">
          <li><b className="font-display text-2xl uppercase text-ember">Drop</b><br />You fall with a parachute. Steer {touch ? "with the left stick" : "with W A S D"} toward buildings: that is where the loot is.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Loot</b><br />Find a gun, ammunition, a vest, a helmet and med kits. {touch ? "Tap the card" : "Press E"} next to an item to take it. Only one player can have it.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Move</b><br />The safe zone shrinks {ZONE_STAGES.length} times. Outside it you lose health, a little at first and a lot by the end. The white circle on the map shows where it closes next.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Survive</b><br />Headshots do about double damage. A vest absorbs part of each hit to the body, a helmet part of each hit to the head, and both wear out. Crouch or lie down in tall grass to be harder to spot, and jump at a low window to climb through. Using a med kit takes four seconds and shooting cancels it.</li>
        </ol>
        <dl>
          {(touch ? TOUCH : KEYS).map(([k, v]) => (
            <div key={k} className="flex justify-between border-b border-steel py-2 text-lg"><dt className="font-display font-semibold">{k}</dt><dd className="text-ash">{v}</dd></div>
          ))}
        </dl>
      </div>
    </Sheet>
  );
}
