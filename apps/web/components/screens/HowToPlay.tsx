"use client";

import { BREATH_S, MODES, ZONE_STAGES } from "@dropzone/shared";
import { useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { InstallTip, Sheet } from "../ui";

type Row = [string, string];
export const KEYS: [string, Row[]][] = [
  ["On foot", [
    ["W A S D", "Move"], ["Shift", "Sprint, up from a crouch too. In a scope: hold breath"], ["Space", "Jump, climb over, swim up"], ["C", "Crouch on or off, dive in water"], ["Z", "Lie down or get up"],
    ["Left click", "Shoot"], ["Right click", "Aim"], ["Wheel or Q", "Zoom a sniper scope, 2x to 8x"], ["R", "Reload"], ["1 / 2", "Switch weapon"],
    ["E", "Pick up"], ["F", "Doors, vehicles, revive, call for help"], ["Hold G", "Frag grenade, let go to throw"], ["Hold T", "Smoke grenade, let go to throw"], ["H", "Use med kit"], ["I", "Bag, to drop things or share bullets"], ["M", "Map: drag to move it, wheel to zoom"], ["Tab", "Scores"], ["Esc", "Menu"],
  ]],
  ["In a vehicle", [["W / S", "Accelerate, brake and reverse"], ["A / D", "Steer"], ["Space", "Handbrake"], ["X", "Change seat"], ["F", "Get out"], ["B", "Refuel, standing next to it with a fuel can"]]],
];

const TOUCH: [string, Row[]][] = [
  ["On foot", [
    ["Left thumb", "Move, push up to sprint"], ["Push up to RUN, let go", "Keep running. Touch the stick, aim or shoot to stop"], ["Drag right side", "Look"],
    ["Bullet", "Shoot, drag to track"], ["Crosshair", "Aim on or off"], ["2x to 8x", "Zoom a sniper scope: slide or tap"], ["Jumping figure", "Jump, swim up"], ["Low figure", "Crouch on or off, dive in water"], ["Flat figure", "Lie down or get up"], ["Magazine", "Reload"],
    ["Weapon boxes", "Switch weapon"], ["Grenades", "Hold to aim, let go to throw"], ["Med box", "Use med kit"], ["Item card", "Pick up"], ["Wide button", "Doors, vehicles, revive"], ["Backpack", "Bag, to drop things or share bullets"], ["Small map", "Open map: drag to move it, pinch to zoom"],
  ]],
  ["In a vehicle", [["Left thumb", "Steer"], ["Pedals", "Accelerate, brake and reverse"], ["Seat", "Change seat"], ["Wide button", "Get out"]]],
];

export default function HowToPlay() {
  const touch = useTouch();
  const back = useGame((s) => s.back);
  const go = useGame((s) => s.go);
  return (
    <Sheet title="How to play" onBack={() => go(back)} wide>
      <InstallTip className="mb-5" />
      <h2 className="mb-2 font-display text-2xl font-bold uppercase">Game modes</h2>
      <dl className="mb-8">
        {Object.values(MODES).map((m) => <div key={m.id} className="grid gap-x-6 border-b border-steel py-2 text-lg leading-snug sm:grid-cols-[11rem_1fr]"><dt className="font-display font-semibold">{m.name}</dt><dd className="text-ash">{m.summary}</dd></div>)}
      </dl>
      <h2 className="mb-3 font-display text-2xl font-bold uppercase">Battle royale and controls</h2>
      <div className="grid gap-10 md:grid-cols-2 touch:gap-6">
        <ol className="space-y-5 text-lg leading-snug">
          <li><b className="font-display text-2xl uppercase text-ember">Drop</b><br />A plane carries everyone across the map. {touch ? "Tap Jump" : "Press Space"} where you want to get out; at the end of its line everybody has to. Hold {touch ? "the left stick forward" : "W"} to glide far, let go to dive. The parachute opens by itself near the ground, or earlier when you {touch ? "tap Open parachute" : "press Space again"}, which carries you further. Aim for buildings: that is where the loot is.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Loot</b><br />Find a gun, ammunition, a vest, a helmet and med kits. Most lie inside buildings. A few rare things are hidden: elite vests and helmets and the heaviest sniper rifle, in tall grass, on roofs with a ladder and in dark corners. They glow orange. Once or twice a match a plane drops a crate with a ghillie suit, elite armour or a strong gun; red smoke and the map show where. In a ghillie suit you look like the ground of the map, and nobody gets aiming help on you from a distance while you crouch or lie. Bullets for your guns, better armour, med kits and grenades are picked up when you walk over them; {touch ? "tap the card" : "press E"} for anything else.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Drive</b><br />Jeeps carry four, buggies and motorcycles two. The driver only drives; passengers can shoot. Fuel runs down as you go, so keep a fuel can. A badly damaged vehicle smokes, burns, then explodes with everyone in it.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Move</b><br />The edge of the safe zone is a blue wall, and the map shows it in blue and where it closes next in white. That first white circle appears some time after the drop. The zone shrinks {ZONE_STAGES.length} times and ends somewhere else every match. Outside it you lose health, a little at first and a lot by the end. {touch ? "Tap" : "Click"} a place on the full map to mark it: a dotted line and a pin show you the way. After about half a minute of running you get tired and a little slower; walk or rest for a moment to recover.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Swim</b><br />Rivers are deep and take a while to cross. You cannot shoot, reload or heal in the water. {touch ? "The crouch button" : "C"} dives and hides you; you can hold your breath for {BREATH_S} seconds, then you start to drown. Bridges are faster and easier to watch.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Hide</b><br />Close doors behind you, but wooden ones break under fire. Ladders lead to roofs and towers: walk into one to climb, walk off the roof at its top to climb down, crouch to slide. Crouch or lie down in tall grass to be harder to spot, jump at a low window to climb through, or cover your way with smoke.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Survive</b><br />Headshots do about double damage. A vest absorbs part of each hit to the body, a helmet part of each hit to the head, and both wear out. Fuel cans blow up when shot. Using a med kit takes four seconds and shooting cancels it.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Revive</b><br />In team modes a player who runs out of health is knocked down first. They crawl and lose health until a teammate stays next to them and helps them up, or time runs out.</li>
        </ol>
        <div className="space-y-6">
          {(touch ? TOUCH : KEYS).map(([title, rows]) => (
            <section key={title}>
              <h3 className="font-display text-xl font-semibold text-ember">{title}</h3>
              <dl>{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-6 border-b border-steel py-2 text-lg leading-snug"><dt className="shrink-0 font-display font-semibold">{k}</dt><dd className="text-right text-ash">{v}</dd></div>)}</dl>
            </section>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
