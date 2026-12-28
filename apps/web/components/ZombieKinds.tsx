import { WAVE_KINDS, ZOMBIE_KINDS } from "@/lib/zombieGuide";

/** The kinds with a picture each, in `waves` the ones that come there. `small` leaves out how to deal with them, for the panel in the lobby. */
export default function ZombieKinds({ small, waves }: { small?: boolean; waves?: boolean }) {
  if (small) return (
    <ul className="space-y-1 pr-3">
      {(waves ? WAVE_KINDS : ZOMBIE_KINDS).map((z) => (
        <li key={z.id} className="flex items-center gap-2.5">
          <img src={`/zombies/${z.id}.webp`} alt="" width={320} height={320} draggable={false} className="size-11 shrink-0 bg-steel object-cover object-top desk:size-[4.5rem]" />
          <p className="text-sm leading-tight desk:text-base desk:leading-snug"><b className="font-display text-base font-semibold desk:text-lg">{z.name}.</b> <span className="text-ash">{z.brief}</span></p>
        </li>
      ))}
    </ul>
  );
  return (
    <ul className="my-4">
      {ZOMBIE_KINDS.map((z) => (
        <li key={z.id} className="flex gap-4 border-b border-steel py-3 sm:gap-6">
          <img src={`/zombies/${z.id}.webp`} alt={z.look} width={320} height={320} loading="lazy" draggable={false} className="size-28 shrink-0 bg-steel object-contain sm:size-40" />
          <div className="text-lg leading-snug"><h3 className="font-display text-xl font-semibold">{z.name}</h3><p className="text-ash">{z.look}. {z.does}</p><p className="mt-1">{z.tip}</p></div>
        </li>
      ))}
    </ul>
  );
}
