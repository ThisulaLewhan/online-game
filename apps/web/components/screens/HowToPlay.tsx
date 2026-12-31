"use client";

import { BREATH_S, MODES, RESPAWN_S, ZONE_STAGES } from "@dropzone/shared";
import { KEYS, TOUCH } from "@/lib/controlsHelp";
import { ZOMBIE_GUIDE, ZOMBIE_HOURS } from "@/lib/zombieGuide";
import { useTouch } from "@/lib/device";
import { useGame } from "@/stores/game";
import { InstallTip, Sheet } from "../ui";
import { WAVE_GUIDE } from "@/lib/waveGuide";
import ZombieKinds from "../ZombieKinds";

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
      <p className="-mt-4 mb-8 text-lg leading-snug text-ash">In every mode except Classic royale and Zombie waves you come back {RESPAWN_S} seconds after a death, and your health returns by itself once nobody has hit you for a while. Snipers only is the exception: there only a med kit heals. In every mode the host decides how large the teams are: solo, duo, trio, squad, teams of 5 to 8, or two big teams. Classic royale can also be played as one team: everybody together against the zone and, if you like, the zombies. You win if somebody is still alive when the final circle closes.</p>
      <h2 className="mb-2 font-display text-2xl font-bold uppercase">Zombie waves</h2>
      <dl className="mb-8 text-lg leading-snug">{WAVE_GUIDE.map(([what, why]) => <div key={what} className="grid gap-x-6 border-b border-steel py-2 sm:grid-cols-[14rem_1fr]"><dt className="font-display font-semibold">{what}</dt><dd className="text-ash">{why}</dd></div>)}</dl>
      <h2 className="mb-2 font-display text-2xl font-bold uppercase">Surviving a zombie night</h2>
      <p className="text-lg leading-snug text-ash">{ZOMBIE_HOURS} on Military Island in any size, if the host switches them on.</p>
      <ZombieKinds />
      <dl className="mb-8 text-lg leading-snug">{ZOMBIE_GUIDE.map(([what, why]) => <div key={what} className="grid gap-x-6 border-b border-steel py-2 sm:grid-cols-[14rem_1fr]"><dt className="font-display font-semibold">{what}</dt><dd className="text-ash">{why}</dd></div>)}</dl>
      <h2 className="mb-3 font-display text-2xl font-bold uppercase">Battle royale and controls</h2>
      <div className="grid gap-10 md:grid-cols-2 touch:gap-6">
        <ol className="space-y-5 text-lg leading-snug">
          <li><b className="font-display text-2xl uppercase text-ember">Drop</b><br />A plane carries everyone across the map. {touch ? "Tap Jump" : "Press Space"} where you want to get out; at the end of its line everybody has to. Hold {touch ? "the left stick forward" : "W"} to glide far, let go to dive. The parachute opens by itself near the ground, or earlier when you {touch ? "tap Open parachute" : "press Space again"}, which carries you further. Aim for buildings: that is where the loot is.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Loot</b><br />Find a gun, ammunition, a vest, a helmet and med kits. Most lie inside buildings. A few rare things are hidden: elite vests and helmets and the heaviest sniper rifle, in tall grass, on roofs with a ladder and in dark corners. They glow orange. Once or twice a match a plane drops a crate with such things or a ghillie suit. It is not on the map: listen for the plane and look for the red smoke, which rises for a minute after the crate has landed. Take what you want from it yourself, nothing there is picked up by walking over it. In a ghillie suit you look like the ground of the map, and nobody gets aiming help on you from a distance while you crouch or lie. Bullets for your guns, better armour, med kits and grenades are picked up when you walk over them; {touch ? "tap the card" : "press E"} for anything else.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Drive</b><br />Jeeps carry four, buggies and motorcycles two. The driver only drives; passengers can shoot. Wooden fences give way to a vehicle. Fuel runs down as you go, so keep a fuel can. A badly damaged vehicle smokes, burns, then explodes with everyone in it. A shot at a parked jeep or buggy sets off its alarm.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Move</b><br />The edge of the safe zone is a blue wall, and the map shows it in blue and where it closes next in white. That first white circle appears some time after the drop. The zone shrinks {ZONE_STAGES.length} times and ends somewhere else every match. Outside it you lose health, a little at first and a lot by the end. {touch ? "Tap" : "Click"} a place on the full map to mark it: a dotted line and a pin show you the way. After about half a minute of running you get tired and a little slower; walk or rest for a moment to recover. The thin line under your health shows how much is left.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Swim</b><br />Rivers are deep and take a while to cross. You cannot shoot, reload or heal in the water. {touch ? "The crouch button" : "C"} dives and hides you; you can hold your breath for {BREATH_S} seconds, then you start to drown. Bridges are faster and easier to watch.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Hide</b><br />Doors open when you walk into them and stay open until somebody shuts them. Wooden ones break under fire. Ladders lead to roofs and towers: walk into one to climb, walk off the roof at its top to climb down, crouch to slide. Crouch or lie down in tall grass to be harder to spot, jump at a low window to climb through, or cover your way with smoke.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Survive</b><br />Headshots do about double damage. A vest absorbs part of each hit to the body, a helmet part of each hit to the head, and both wear out. Fuel cans blow up when shot. Using a med kit takes four seconds and shooting cancels it.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Revive</b><br />In a Classic royale with teams, a player who runs out of health is knocked down first. They crawl and lose health until a teammate stays next to them and helps them up, or time runs out.</li>
          <li><b className="font-display text-2xl uppercase text-ember">Recall</b><br />In a royale with teams a few very tall towers stand far apart, marked red on the map. Press the button at the foot of one with {touch ? "the Use button" : "F"} and a dead teammate comes back by parachute near it, without guns or loot. The tower then blinks red for 30 seconds, so everybody knows where you are. Each tower works for one player only, and the one who died first comes back first.</li>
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
