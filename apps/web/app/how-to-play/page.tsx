import type { Metadata } from "next";
import { ARENA_IDS, WAVE_MAP, MAPS, MAP_IDS, MODES, RESPAWN_S, ZONE_STAGES, type MapId } from "@dropzone/shared";
import { KEYS, TOUCH } from "@/lib/controlsHelp";
import ZombieKinds from "@/components/ZombieKinds";
import { ZOMBIE_GUIDE, ZOMBIE_HOURS } from "@/lib/zombieGuide";
import { WAVE_GUIDE } from "@/lib/waveGuide";
import { PREVIEW, SITE_URL, jsonLd } from "@/lib/site";

export const metadata: Metadata = {
  title: "How to play: modes, maps and controls",
  description: "Seven game modes, five islands and six small maps. All controls for keyboard and phone, and how the zone, loot, vehicles and air drops work in DropZone.",
  alternates: { canonical: "/how-to-play" },
  openGraph: { ...PREVIEW, title: "How to play DropZone", description: "Modes, maps, controls and the rules of the zone." },
};

const ASKED: [string, string][] = [
  ["Is DropZone free?", "Yes. There is nothing to buy, no account and no download. Pick a nickname and play."],
  ["How do I play with friends?", "Create a room and send the link, or read out the room code. Up to ten people fit in a room, and one is enough to start."],
  ["Can I play alone?", "Yes. Zombie waves is made for it: hold a hospital against the dead for as long as you can."],
  ["Does it work on a phone?", "Yes, in the browser, held sideways. Buttons can be moved and resized in Settings, and the game can be added to the home screen."],
  ["What happens outside the zone?", `You lose health, a little at first and a lot by the end. The zone closes ${ZONE_STAGES.length} times and the map shows in white where it goes next.`],
];
const faq = { "@context": "https://schema.org", "@type": "FAQPage", url: new URL("/how-to-play", SITE_URL).href, mainEntity: ASKED.map(([name, text]) => ({ "@type": "Question", name, acceptedAnswer: { "@type": "Answer", text } })) };

const H2 = "mb-4 mt-14 font-display text-3xl font-bold uppercase";
const Maps = ({ ids }: { ids: readonly MapId[] }) => (
  <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
    {ids.map((id) => (
      <li key={id}>
        {/* eslint-disable-next-line @next/next/no-img-element -- already sized and compressed */}
        <img src={`/maps/${id}.webp`} alt={`${MAPS[id].name}, ${MAPS[id].environment.toLowerCase()}`} loading="lazy" decoding="async" className="aspect-video w-full bg-steel object-cover" />
        <h3 className="mt-3 font-display text-xl font-semibold">{MAPS[id].name}</h3>
        <p className="text-ash">{MAPS[id].blurb}</p>
      </li>
    ))}
  </ul>
);
const Keys = ({ title, groups }: { title: string; groups: typeof KEYS }) => (
  <div>
    <h3 className="font-display text-xl font-semibold text-ember">{title}</h3>
    {groups.map(([name, rows]) => (
      <table key={name} className="mt-3 w-full text-left">
        <caption className="pb-1 text-left text-ash">{name}</caption>
        <tbody>{rows.map(([k, v]) => <tr key={k} className="border-b border-steel"><th scope="row" className="py-2 pr-6 align-top font-display font-semibold">{k}</th><td className="py-2 text-ash">{v}</td></tr>)}</tbody>
      </table>
    ))}
  </div>
);

/** The rules as a page of their own, for people and search engines that arrive without the game. */
export default function HowToPlayPage() {
  return (
    <main className="fixed inset-0 select-text overflow-y-auto bg-ink text-lg leading-snug">
      <script {...jsonLd(faq)} />
      <div className="mx-auto max-w-4xl px-6 py-12 lg:py-16">
        <a href="/" className="font-stencil text-4xl leading-none">DropZone</a>
        <h1 className="mt-10 font-display text-5xl font-bold uppercase leading-none">How to play</h1>
        <p className="mt-4 max-w-2xl text-xl">DropZone is a battle royale for one to ten friends that runs in the browser. Jump from the plane, find a gun, stay inside the closing zone and be the last team standing.</p>
        <a href="/" className="btn btn-main mt-8 h-14 px-10 text-2xl">Play</a>

        <h2 className={H2}>Game modes</h2>
        <dl>{Object.values(MODES).map((m) => <div key={m.id} className="grid gap-x-6 border-b border-steel py-3 sm:grid-cols-[12rem_1fr]"><dt className="font-display text-xl font-semibold">{m.name}</dt><dd className="text-ash">{m.summary}</dd></div>)}</dl>
        <p className="mt-4 text-ash">In every mode except Classic royale and Zombie waves you come back {RESPAWN_S} seconds after a death. They can be played solo, as duo, trio or squad, in teams of 5 to 8, or in two big teams. Zombie waves is for one player or everybody together. Classic royale can also be played as one team, everybody together against the zone and, if you like, the zombies. You win if somebody is still alive when the final circle closes.</p>

        <h2 className={H2}>A classic match</h2>
        <ol className="list-decimal space-y-3 pl-6 marker:text-ember">
          <li>A plane crosses the map. Jump where you like and steer the fall; the parachute opens by itself.</li>
          <li>Weapons, vests, helmets and med kits lie inside buildings. A few rare things are hidden outdoors, on roofs and in tall grass.</li>
          <li>Military base, shipyard, container yard, nuclear plant, school, prison, city, airport: each stands only once on a large map, usually far out. They hold the most loot and two or three rare finds each. Small maps have one or two of them.</li>
          <li>Once or twice a plane drops a crate with the best equipment. Look for red smoke.</li>
          <li>Jeeps, buggies and motorcycles stand beside the roads, somewhere else every match. They need fuel, and a full tank lasts for about a minute of full throttle. The driver steers, the passengers shoot. You can carry one fuel can at a time.</li>
          <li>On the extra large map, and on the smaller sizes of Military Island with zombies, a match starts at 2 PM and ends the next morning. From 8 PM to 4 AM it is so dark that you see little without a light. Houses light up by themselves, and every lamp can be shot out. V, or the lamp button on a phone, turns on your head lamp, which others can see too.</li>
          <li>The host can add zombies to that night. They rise one by one all over the map and wander alone, but a few come along when one has found somebody. They hear running from 40 m, walking from 18 m, slow steps from 8 m, and nothing of somebody who crouches or lies down. They see a crouched player only up to 5 m in front of them, so go around and kill them from behind. The ear next to your health shows how far you are heard. More than 40 m away from them you are safe. The sunrise kills them, and their bodies stay where they fell.</li>
          <li>Behind a zombie that has not noticed you, F or the wide button on a phone kills it without a sound. A stone, thrown like a grenade, lures the nearest ones to where it lands. Stones lie outside, single ones in woods and fields and a few together near rocks. You can carry five.</li>
          <li>Shut the door: it takes six of them to break one, and they cannot climb through windows. Roofs and towers are not safe. They climb up to whoever they notice there, and after 45 seconds they smell you even if you lie still. A shot knocks a climber down.</li>
          <li>In a match with zombies one usual crate comes before dark, and a shining one with rare things at midnight. Its siren wails for 20 seconds and rests for 30. In the quiet the zombies wander off. At 4 AM the crate burns with whatever is left in it.</li>
          <li>A flare gun is a rare find in matches with a night. It only works in the dark, from 8 PM until sunrise. Pick it with G or the box right of the guns and fire: it lights up the area for 20 seconds and brings a small supply drop, and everyone sees where you are. Shooting a parked jeep or buggy sets off its alarm.</li>
          <li>A small orange grenade icon means one landed close to you. It does not show where, so look and run. Everyone can see what you hold and when you are about to throw.</li>
          <li>Left or lost the connection? Press Rejoin match in the main menu. In Classic royale this works for the first 5 minutes, in the other modes until the match ends.</li>
          <li>In teams, a player who runs out of health is knocked down first and can be helped up.</li>
        </ol>

        <h2 className={H2}>Zombie waves</h2>
        <p className="mb-2 text-ash">{MAPS[WAVE_MAP].blurb} You start with a pistol and 500 points.</p>
        <dl>{WAVE_GUIDE.map(([what, why]) => <div key={what} className="grid gap-x-6 border-b border-steel py-3 sm:grid-cols-[16rem_1fr]"><dt className="font-display text-xl font-semibold">{what}</dt><dd className="text-ash">{why}</dd></div>)}</dl>

        <h2 className={H2}>Surviving a zombie night</h2>
        <p className="mb-2 text-ash">{ZOMBIE_HOURS} on Military Island in any size, if the host switches them on. A warning comes at 7 PM.</p>
        <ZombieKinds />
        <dl>{ZOMBIE_GUIDE.map(([what, why]) => <div key={what} className="grid gap-x-6 border-b border-steel py-3 sm:grid-cols-[16rem_1fr]"><dt className="font-display text-xl font-semibold">{what}</dt><dd className="text-ash">{why}</dd></div>)}</dl>

        <h2 className={H2}>Islands for Classic royale</h2>
        <Maps ids={MAP_IDS} />
        <h2 className={H2}>Small maps for the other modes</h2>
        <Maps ids={[...ARENA_IDS, WAVE_MAP]} />

        <h2 className={H2}>Controls</h2>
        <div className="grid gap-10 md:grid-cols-2"><Keys title="Keyboard and mouse" groups={KEYS} /><Keys title="Phone and tablet" groups={TOUCH} /></div>

        <h2 className={H2}>Questions</h2>
        <dl className="space-y-5">{ASKED.map(([q, a]) => <div key={q}><dt className="font-display text-xl font-semibold">{q}</dt><dd className="text-ash">{a}</dd></div>)}</dl>
      </div>
    </main>
  );
}
