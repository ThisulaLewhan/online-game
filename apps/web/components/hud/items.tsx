import { AMMO, ARMOR_VALUE, BOOMS, CAN_FUEL, FLARE_BURN_MS, HEAL_AMOUNT, HEAL_MS, MAX_CANS, MAX_FLARES, MAX_FRAGS, MAX_MEDKITS, MAX_SMOKES, MAX_STONES, SMOKE_MS, WEAPONS, carryMax, hasZombies, isAmmo, isHelmet, isRare, isWeapon, lootLabel, shown, type InvMsg } from "@dropzone/shared";
import { useGame } from "@/stores/game";

/** Pictures of the real in-game models, made by scripts/render-previews.mjs. */
export function ItemImage({ kind, className = "" }: { kind: string; className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element -- tiny fixed-size files; the image optimiser would only add a round trip
  return <img src={`/items/${kind}.webp`} alt="" draggable={false} className={`object-contain ${className}`} />;
}

/** What someone needs to decide whether to take an item. */
export function itemInfo(kind: string, n: number, inv: InvMsg | null, worn: { armor: number; helmet: number; suit: boolean }, mode: string, horde = false): { facts: string; note: string } {
  if (isWeapon(kind)) {
    const w = WEAPONS[kind], loaded = n > w.mag ? `${w.mag}/${w.mag} loaded, ${n - w.mag} more with it` : `${n}/${w.mag} loaded`, full = inv && inv.slots[0] && inv.slots[1], old = inv?.slots[inv.active];
    const dmg = w.pellets > 1 ? `${w.pellets} x ${shown(w.damage)}` : String(shown(w.damage));
    return {
      facts: `${dmg} damage, ${Math.round(60000 / w.interval)} rounds a minute`,
      note: full && old ? `${loaded}. Replaces ${WEAPONS[old.w].name}` : `${loaded}${w.ammo && n <= w.mag ? `, uses ${AMMO[w.ammo].name}` : ""}`,
    };
  }
  if (isAmmo(kind)) {
    const users = Object.values(WEAPONS).filter((w) => w.ammo === kind), mine = inv?.slots.find((s) => s && WEAPONS[s.w].ammo === kind);
    return { facts: `${n} rounds. You carry ${inv?.ammo[kind] ?? 0} of ${inv ? carryMax(mode, inv, kind, horde) : AMMO[kind].max}`, note: mine ? `Fits your ${WEAPONS[mine.w].name}` : `Fits ${users.slice(0, 2).map((w) => w.name).join(" and ")}` };
  }
  if (kind === "medkit") return { facts: `Restores ${shown(HEAL_AMOUNT)} health in ${HEAL_MS / 1000} seconds`, note: `You carry ${inv?.medkits ?? 0} of ${MAX_MEDKITS}` };
  if (kind === "frag") return { facts: `Up to ${shown(BOOMS.frag.dmg)} damage within ${BOOMS.frag.r} m`, note: `You carry ${inv?.frags ?? 0} of ${MAX_FRAGS}` };
  if (kind === "smoke") return { facts: `Blocks sight for ${SMOKE_MS / 1000} seconds`, note: `You carry ${inv?.smokes ?? 0} of ${MAX_SMOKES}` };
  if (kind === "fuelcan") return { facts: `Refills ${CAN_FUEL}% of a tank. Explodes when shot`, note: `You carry ${inv?.cans ?? 0} of ${MAX_CANS}` };
  if (kind === "stone") return { facts: "Lures zombies to where it lands", note: `You carry ${inv?.stones ?? 0} of ${MAX_STONES}` };
  if (kind === "flare") return { facts: `One shot. Lights up the area for ${FLARE_BURN_MS / 1000} seconds, and everybody sees it`, note: `You carry ${inv?.flares ?? 0} of ${MAX_FLARES}` };
  if (kind === "ghillie") return { facts: "Looks like the ground of this map. Low and still, you are hard to spot", note: worn.suit ? "You already wear one" : "Opponents over 8 m away get no aiming help on you when you crouch or lie" };
  const v = ARMOR_VALUE[kind as "vest1"], have = isHelmet(kind) ? worn.helmet : worn.armor;
  return { facts: `${v} durability, protects the ${isHelmet(kind) ? "head" : "body"}`, note: have >= v ? "The one you wear is better" : have ? `Yours has ${have} left` : `You have no ${isHelmet(kind) ? "helmet" : "vest"}` };
}

export function PickupCard({ touch }: { touch?: boolean }) {
  const loot = useGame((s) => s.hud.loot), mode = useGame((s) => s.hud.mode), inv = useGame((s) => s.inv), armor = useGame((s) => s.hud.armor), helmet = useGame((s) => s.hud.helmet), suit = useGame((s) => s.hud.suit), horde = useGame((s) => !!s.lobby && hasZombies(s.lobby));
  if (!loot) return null;
  const { facts, note } = itemInfo(loot.kind, loot.n, inv, { armor, helmet, suit }, mode, horde);
  return (
    <>
      {!touch && <kbd className="flex w-10 shrink-0 items-center justify-center self-stretch bg-bone text-2xl font-bold text-ink [text-shadow:none]">E</kbd>}
      <ItemImage kind={loot.kind} className={touch ? "h-[74%] w-11 shrink-0" : "h-16 w-28 shrink-0"} />
      <span className="min-w-0 flex-1 text-left">
        <span className={`block font-semibold leading-tight ${isRare(loot.kind) ? "text-ember" : ""} ${touch ? "truncate text-sm" : "text-xl"}`} data-testid="loot-name">{lootLabel(loot.kind)}{isAmmo(loot.kind) && ` x${loot.n}`}</span>
        {!touch && <span className="block text-base leading-snug">{facts}</span>}
        <span className={`block leading-snug ${touch ? "truncate text-xs" : "text-base text-ash"}`}>{note}</span>
      </span>
    </>
  );
}

/** Confirms what just went into the bag, with its picture. */
export function Taken() {
  const taken = useGame((s) => s.taken);
  return (
    <ul className="absolute left-[calc(50%+17rem)] bottom-8 flex flex-col gap-1.5 touch:bottom-auto touch:left-[calc(var(--sl)+126px)] touch:top-[calc(var(--st)+64px)] tall:left-[calc(var(--sl)+8px)] tall:top-[calc(var(--st)+230px)]" aria-live="polite" data-testid="taken">
      {taken.map((t) => (
        <li key={t.key} className="taken-in flex items-center gap-3 bg-ink/75 py-1 pl-2 pr-4 text-lg font-semibold touch:gap-2 touch:py-0.5 touch:pr-3 touch:text-sm">
          <ItemImage kind={t.kind} className="h-9 w-14 touch:h-6 touch:w-9" />
          <span>{isAmmo(t.kind) ? `+${t.n} ` : t.n > 1 && t.kind === "medkit" ? `+${t.n} ` : ""}{lootLabel(t.kind)}</span>
        </li>
      ))}
    </ul>
  );
}
