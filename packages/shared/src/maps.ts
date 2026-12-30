export type Place = [name: string, x: number, z: number, radius: number, blend: number];
/** Royale maps come small and large, one of them extra large instead. An arena map (A) has one size. */
export type MapSize = "S" | "L" | "XL" | "A";
export type RoyaleSize = Exclude<MapSize, "A">;
export const MAP_SIZES: Record<RoyaleSize, { name: string; note: string }> = {
  XL: { name: "Extra large", note: "3000 m from north to south. Three islands with two bridges between each, and villages all over. Bring a car." },
  L: { name: "Large", note: "About 1500 m across. Rivers, long bridges and more places. Bring a car." },
  S: { name: "Small", note: "About 500 m across. Everything is a short run away." },
};
export const isMapSize = (v: unknown): v is MapSize => v === "S" || v === "L" || v === "XL" || v === "A";

/** An island that joins a large map, drawn round its own middle and `GRAND` times larger on the ground. */
export interface Isle extends Pick<MapInfo, "land" | "bays" | "places" | "roads" | "trails" | "seed" | "blurb" | "features"> {
  /** its middle, in metres from the middle of the stretched large map */
  at: [x: number, z: number];
  /** metres of water between the two; its coast follows that of the large map */
  gap: number;
}
/** What a lobby needs to know about every map. The ground and buildings themselves come from worldgen.ts. */
export interface MapInfo {
  name: string;
  environment: string;
  blurb: string;
  features: string[];
  seed: number;
  /** half the width of the small map in metres. Places, rivers and ground shapes are drawn for this size. */
  radius: number;
  /** outline of the island at that size: circles of land that melt into one, and circles of sea bitten out of it */
  land: [x: number, z: number, r: number][];
  bays: [x: number, z: number, r: number][];
  /** [name, x, z, radius, blend]. The first `small` of them are on the small map. */
  places: Place[];
  small: number;
  /** pairs of places joined by a road, then by a footpath */
  roads: [number, number][];
  trails: [number, number][];
  /** middle line of the river, how far the shore is from it, how deep it gets, and how wide its valley is */
  river?: { line: [number, number][]; half: Partial<Record<MapSize, number>>; deep: Partial<Record<MapSize, number>>; bank: number };
  /** hills of the large map are this many times higher */
  lift: number;
  /** a small walled map for the modes with respawns, and how large it is inside */
  arena?: { w: number; d: number };
  /** one more island. Together with the large map, stretched to `GRAND` times its size, it is the extra large one. */
  isle?: Isle;
}
export const LARGE_RADIUS = 750;
/** How much further apart everything on the islands of the extra large map lies than on the large one. Buildings keep their size. */
export const GRAND = 1.44;

const ROYALES = {
  island: {
    name: "Military Island", environment: "Coastal military",
    blurb: "A walled fort in the middle, villages along the coast and a river that cuts the island in two.",
    features: ["Fort with hangars and watchtowers", "Bunkers and an abandoned garrison", "Radar station on the north hill", "Beaches, pine forest and a container port"],
    seed: 7741, radius: 288, land: [[0, 0, 200], [112, -160, 108], [-186, -70, 102], [178, 92, 104], [-58, 172, 100], [0, 90, 150]], bays: [[-84, -290, 66], [272, -10, 58], [78, 262, 66], [-272, 84, 54]], small: 7, lift: 1.5,
    places: [
      ["Fort Kestrel", 5, -15, 58, 34], ["Marrow", -130, 68, 42, 26], ["Saltby", 98, 122, 38, 26], ["Dunmoor Farm", 142, -62, 34, 24], ["Old Garrison", -128, -88, 32, 24], ["Radar Hill", 28, -165, 20, 22], ["South Landing", -28, 172, 27, 20],
      ["Halden", 62, 35, 34, 24], ["Quarry Camp", -54, -156, 27, 22], ["Westhaven", -196, -62, 36, 26], ["Eastwick", 186, 80, 40, 26], ["Port Farrow", 104, -160, 40, 26], ["Fisher's Row", -98, 158, 32, 24],
    ],
    roads: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [2, 6], [2, 3], [1, 4], [0, 7], [8, 4], [8, 5], [9, 4], [10, 2], [11, 5], [11, 3], [12, 6], [12, 1]], trails: [[3, 5], [0, 6], [7, 3], [9, 8]],
    river: { line: [[-330, -14], [-240, -16], [-170, -10], [-105, 2], [-62, 42], [-24, 86], [28, 104], [84, 88], [132, 50], [180, 22], [240, 14], [330, 10]], half: { L: 52 }, deep: { L: 8 }, bank: 40 },
    // North of the two halves, across a strait with two bridges of its own.
    isle: {
      at: [0, -1440], gap: 40, seed: 8413,
      blurb: "Three big islands full of villages. The fort and the river lie in the south, and two long bridges lead north to an island with an airfield, a depot and farms.",
      features: ["Three islands with two bridges between each", "Villages all over the map", "Fort with hangars and watchtowers", "Airfield and depot on the north island", "Radar station, container port and beaches"],
      land: [[-100, 20, 345], [-430, 110, 340], [-640, 170, 230], [280, -110, 340], [590, 60, 250], [-90, 190, 330], [-430, 240, 320], [320, 180, 330], [610, 170, 240]], bays: [[80, -520, 110], [-760, -190, 130]],
      places: [
        ["Harrier Field", 10, -50, 48, 26], ["Skerry Point", 280, -340, 32, 24], ["Cape Merrow", 600, 70, 40, 26], ["Ferrow Depot", -300, -70, 38, 24], ["Thornfield", -90, 210, 34, 24], ["Bracken", -570, 190, 42, 26], ["Lowmoor", 330, -70, 32, 24],
        ["Fairlea", -330, 330, 40, 26], ["Ashcombe", 330, 200, 40, 26],
      ],
      roads: [[0, 1], [0, 3], [0, 4], [6, 2], [0, 6], [3, 5], [4, 5], [1, 6], [7, 4], [7, 5], [8, 4], [8, 2], [8, 6]], trails: [[1, 2], [3, 4]],
    },
  },
  valley: {
    name: "Green Valley", environment: "Farmland and forest",
    blurb: "A deep river between wooded hills, crossed by long bridges. Tall grass and hedgerows hide anyone willing to crawl.",
    features: ["Fields of tall grass", "A river you have to swim or cross by bridge", "Villages, a chapel and a mill", "Dense forest on both slopes"],
    seed: 5210, radius: 250, land: [[0, 0, 185], [-90, -140, 108], [80, -130, 118], [-135, 20, 114], [135, 60, 116], [0, 140, 110], [90, 130, 100]], bays: [[-210, 166, 74], [222, 222, 66], [-240, -92, 52], [246, -60, 50]], small: 7, lift: 1.35,
    places: [
      ["Ashford", -70, 10, 42, 24], ["Mill Crossing", 10, -95, 30, 22], ["Cooper's Farm", 86, 70, 34, 24], ["Chapel Hill", -120, -110, 26, 24], ["Timber Yard", 130, -24, 30, 24], ["Long Meadow", -64, 130, 34, 24], ["South Ford", -30, 184, 26, 20],
      ["Riverside", 58, 2, 34, 22], ["Eastfield", 66, -158, 28, 24], ["Westmoor", -176, 16, 34, 26], ["Hollow Farm", 172, 78, 34, 24], ["Northgate", -96, -188, 34, 24], ["Kiln Works", 132, -108, 36, 26], ["Southbank", 82, 162, 36, 24],
    ],
    roads: [[0, 1], [0, 2], [2, 4], [4, 1], [1, 3], [0, 5], [5, 6], [2, 6], [3, 0], [0, 7], [7, 4], [7, 2], [8, 1], [9, 0], [9, 5], [10, 2], [10, 4], [11, 3], [11, 8], [12, 4], [12, 8], [13, 2]], trails: [[3, 1], [5, 2], [8, 3], [13, 6]],
    river: { line: Array.from({ length: 34 }, (_, i): [number, number] => { const z = -330 + i * 20; return [Math.sin(z * 0.012) * 34, z]; }), half: { S: 20, L: 54 }, deep: { S: 5, L: 8 }, bank: 34 },
  },
  desert: {
    name: "Desert Outpost", environment: "Desert",
    blurb: "Open sand between compounds, so crossing takes timing. Long shots pay off here.",
    features: ["Khadra, a mud-brick town with roof access", "Airstrip and warehouse depot", "Ruined fort", "Mesas, boulders and a wide river lined with palms"],
    seed: 3307, radius: 240, land: [[0, 0, 180], [144, -144, 98], [154, 20, 96], [-146, 80, 100], [60, 160, 88], [-90, -136, 102]], bays: [[-244, -12, 48], [36, -282, 64], [-64, 262, 58], [256, 118, 54]], small: 6, lift: 1.4,
    places: [
      ["Khadra", 0, 10, 46, 26], ["Depot 9", 125, -60, 38, 24], ["Qasr Ruins", -130, -70, 34, 24], ["Airstrip", -95, 108, 48, 26], ["Fuel Stop", 110, 92, 28, 22], ["Rock Gate", 15, -152, 28, 24],
      ["Wadi Camp", -74, -150, 27, 24], ["Tarif", 22, 132, 34, 24], ["Salt Works", -178, 66, 38, 26], ["Bir Nakhla", 158, 18, 34, 24], ["Refinery", 140, -142, 40, 26], ["Caravan Halt", 56, 194, 34, 24],
    ],
    roads: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 4], [2, 5], [2, 6], [6, 5], [7, 0], [7, 3], [7, 4], [8, 3], [8, 2], [9, 1], [9, 4], [10, 1], [10, 5], [11, 7], [11, 4]], trails: [[2, 3], [1, 5]],
    river: { line: [[-330, 14], [-240, 4], [-170, 12], [-110, 22], [-58, 54], [-16, 74], [30, 72], [62, 42], [74, -4], [70, -62], [76, -122], [88, -200], [98, -330]], half: { L: 50 }, deep: { L: 7 }, bank: 46 },
  },
  urban: {
    name: "Urban Warfare", environment: "Abandoned city",
    blurb: "City blocks at close range. Clear flats room by room or cross between roofs on plank bridges.",
    features: ["Flats with stairs up to every roof", "Plank bridges between rooftops", "Hospital, market hall and rail yard", "On the large map, a river through the city and open outskirts"],
    seed: 9120, radius: 252, land: [[0, 0, 220], [128, 104, 118], [-128, 104, 118], [128, -104, 118], [-128, -104, 118]], bays: [], small: 6, lift: 1,
    places: [
      ["Central Square", 0, 0, 36, 0], ["Station Road", 92, -46, 36, 0], ["Old Quarter", -92, 46, 36, 0], ["Market Hall", 0, 92, 36, 0], ["Hospital", -46, -92, 36, 0], ["Rail Yard", 92, 92, 36, 0],
      ["Docks", 46, 276, 36, 0], ["Power Station", -276, -92, 36, 0], ["Northfield", 138, -322, 36, 0], ["East Heights", 322, 46, 36, 0], ["Southbank", -184, 322, 36, 0],
    ],
    roads: [], trails: [],
    river: { line: [[-900, 207], [900, 207]], half: { L: 34 }, deep: { L: 7 }, bank: 8 },
  },
  mountain: {
    name: "Mountain Base", environment: "Alpine",
    blurb: "A base on a snow-capped summit with roads winding up to it. Whoever holds the top sees everything below.",
    features: ["Summit station with sniper lookouts", "Concrete tunnel hall", "Cliff barracks and cable depot", "Pine forest below the snow line, and a cold river round the summit"],
    seed: 1864, radius: 240, land: [[0, 0, 180], [160, 24, 92], [-30, -150, 96], [60, 146, 100], [-136, 0, 98], [114, -104, 104]], bays: [[-150, 210, 76], [212, 188, 62], [126, -276, 72], [-226, -172, 60]], small: 6, lift: 1.5,
    places: [
      ["Summit Station", 10, -20, 30, 30], ["Cliff Barracks", -118, 44, 36, 26], ["Tunnel Gate", 108, 78, 32, 26], ["Pine Camp", -72, -136, 28, 24], ["Cable Depot", 122, -98, 34, 24], ["Signal Ridge", -14, 146, 24, 24],
      ["Lowerfell", 28, -158, 34, 26], ["Lodge", -146, -62, 27, 24], ["Quarry", 186, 34, 34, 26], ["Frostholm", -62, -62, 34, 26], ["Hangar North", -30, -196, 34, 24], ["South Pass", 62, 172, 32, 24],
    ],
    roads: [[0, 1], [0, 2], [1, 3], [3, 4], [4, 2], [2, 5], [5, 1], [6, 3], [6, 4], [7, 1], [7, 3], [8, 2], [8, 4], [9, 0], [9, 7], [9, 3], [10, 3], [10, 6], [11, 5], [11, 2]], trails: [[0, 3], [0, 6], [0, 5]],
    river: { line: [[-330, -10], [-240, -14], [-170, -8], [-110, -2], [-70, 20], [-42, 66], [6, 92], [50, 82], [76, 36], [104, -14], [160, -34], [240, -26], [330, -20]], half: { L: 46 }, deep: { L: 8 }, bank: 80 },
  },
} satisfies Record<string, MapInfo>;

const small = (w: number, d: number, radius: number, name: string) => ({ radius, land: [], bays: [], small: 1, places: [[name, 0, 0, Math.round(Math.max(w, d) / 2), 0] as Place], roads: [], trails: [], lift: 1, arena: { w, d } });
/** Small maps, built for one kind of fight each. Their buildings are laid out in arenas.ts. */
const ARENAS = {
  depot: {
    ...small(80, 52, 52, "Freight Yard"), name: "Freight Yard", environment: "Container yard", seed: 311,
    blurb: "A loading hall between two rows of containers. Go through the hall or round it on either side.",
    features: ["Three ways across", "A base at each end", "Two offices with roofs to climb", "Stacked containers"],
  },
  ruins: {
    ...small(92, 68, 56, "Temple Ruins"), name: "Temple Ruins", environment: "Jungle ruins", seed: 523,
    blurb: "A stepped temple with a passage right through it, and fallen walls in tall grass on every side.",
    features: ["Stairs to the top of the temple", "A passage under it", "Broken walls and arches", "Tall grass to crawl through"],
  },
  library: {
    ...small(52, 34, 42, "Old Library"), name: "Old Library", environment: "Indoors", seed: 877,
    blurb: "One great hall under a broken roof. Rows of shelves below, a gallery all the way round above.",
    features: ["Left, middle and right aisle", "Four stairs up to the gallery", "Close range everywhere"],
  },
  town: {
    ...small(100, 72, 66, "Market Town"), name: "Market Town", environment: "Small town", seed: 640,
    blurb: "Streets, shops and flats round a market square. Five spots worth holding.",
    features: ["Market square in the middle", "Flats with balconies and roofs", "Two back yards", "Every building can be entered"],
  },
  range: {
    ...small(168, 104, 96, "Dry Gulch"), name: "Dry Gulch", environment: "Desert canyon", seed: 952,
    blurb: "A long hollow full of tall grass, old walls and mud houses, with lookouts on the slopes around it. Crawl from cover to cover and take the long shot.",
    features: ["Watchtowers and hides on the rim", "Tall grass to lie down in", "Houses, ruins and wrecks down in the hollow", "Long shots from rim to rim"],
  },
  ward: {
    ...small(92, 64, 58, "Greywater Hospital"), name: "Greywater Hospital", environment: "Abandoned hospital", seed: 1313,
    blurb: "A quarantine hospital nobody came back from. You start in the walled court. Behind its gates lie the wards, the power house and a chapel among the graves.",
    features: ["Four areas behind five locked gates", "Boarded windows the dead climb through", "Two loops to run once the gates are open", "Power brings the lamps and machines back"],
  },
} satisfies Record<string, MapInfo>;
export type RoyaleId = keyof typeof ROYALES;
export type ArenaId = keyof typeof ARENAS;
export type MapId = RoyaleId | ArenaId;
/** Sizes a map comes in, the larger one last. */
export const sizesOf = (id: MapId): MapSize[] => { const m: MapInfo = MAPS[id]; return m.arena ? ["A"] : m.isle ? ["S", "L", "XL"] : ["S", "L"]; };
/** A map whose houses and streets have lamps, so that a match on it can last into the night. */
export const hasLamps = (id: MapId) => !!(MAPS[id] as MapInfo).isle;
/** Every royale map in every size it comes in. */
export const royaleMaps = () => MAP_IDS.flatMap((id) => sizesOf(id).map((size): [RoyaleId, RoyaleSize] => [id, size as RoyaleSize]));
/** What is said about a map at one size. */
export const aboutMap = (id: MapId, size: MapSize): Pick<MapInfo, "blurb" | "features"> => { const m: MapInfo = MAPS[id]; return (size === "XL" && m.isle) || m; };
export const MAPS: Record<MapId, MapInfo> = { ...ROYALES, ...ARENAS };
/** The islands a royale is played on, and the small maps of the other modes. */
export const MAP_IDS = Object.keys(ROYALES) as RoyaleId[];
export const ARENA_IDS = (Object.keys(ARENAS) as ArenaId[]).filter((id) => id !== "ward");
/** Made for zombie waves, and played in no other mode. */
export const WAVE_MAP: ArenaId = "ward";

/** One map at one size, in metres. */
export interface Layout {
  id: MapId; size: MapSize;
  /** nothing goes further from the middle than this. All land is inside. */
  radius: number;
  /** size of the island from west to east and from north to south */
  w: number; d: number;
  /** how far inland a point lies before the waves shape the shore, negative at sea */
  inland(x: number, z: number): number;
  /** ground shapes, places and roads are laid out this many times larger than drawn; buildings are not */
  scale: number;
  lift: number;
  places: Place[];
  /** names of the places, in the order the lobby lists them */
  areas: string[];
  roads: [number, number][];
  trails: [number, number][];
  river: { line: [number, number][]; half: number; deep: number; bank: number } | null;
}
const layouts = new Map<string, Layout>();
/** How far south the large map moves to make room for its new island. A whole number of height samples. */
export const ISLE_SHIFT = 544;
/** The new island by itself, round its own middle. */
export function isleLayout(id: MapId, m: Isle): Layout {
  const main = grandLayout(id), inland = (x: number, z: number) => {
    let d = -Infinity; const soft = 100, px = x / GRAND, pz = z / GRAND;
    for (const [lx, lz, lr] of m.land) { const e = lr - Math.hypot(px - lx, pz - lz), k = Math.max(0, soft - Math.abs(d - e)) / soft; d = Math.max(d, e) + (k * k * soft) / 4; }
    for (const [lx, lz, lr] of m.bays) d = Math.min(d, Math.hypot(px - lx, pz - lz) - lr);
    return Math.min(d * GRAND, -main.inland(x + m.at[0], z + m.at[1]) - m.gap);
  };
  return { id, size: "L", ...reach(inland, 1240), inland, scale: GRAND, lift: MAPS[id].lift, places: m.places.map(([name, x, z, r, blend]): Place => [name, x * GRAND, z * GRAND, r, blend]), areas: m.places.map((p) => p[0]), roads: m.roads, trails: m.trails, river: null };
}
/** The furthest land in every direction, and how wide and deep it is. */
function reach(inland: (x: number, z: number) => number, most: number) {
  let radius = 0, x0 = 0, x1 = 0, z0 = 0, z1 = 0;
  for (let i = 0; i < 180; i++) {
    const cx = Math.cos((i * Math.PI) / 90), cz = Math.sin((i * Math.PI) / 90);
    let far = most; while (far > 0 && inland(cx * far, cz * far) < 0) far -= 4;
    radius = Math.max(radius, far); x0 = Math.min(x0, cx * far); x1 = Math.max(x1, cx * far); z0 = Math.min(z0, cz * far); z1 = Math.max(z1, cz * far);
  }
  return { radius: Math.round(radius), w: x1 - x0, d: z1 - z0 };
}
/** The large map, stretched and moved, with the new island north of it. */
function joined(id: MapId, m: Isle): Layout {
  const a = grandLayout(id), b = isleLayout(id, m), [bx, bz] = [m.at[0], m.at[1] + ISLE_SHIFT];
  const inland = (x: number, z: number) => Math.max(a.inland(x, z - ISLE_SHIFT), b.inland(x - bx, z - bz));
  const places = [...a.places.map(([n, x, z, r, e]): Place => [n, x, z + ISLE_SHIFT, r, e]), ...b.places.map(([n, x, z, r, e]): Place => [n, x + bx, z + bz, r, e])];
  return { ...a, size: "XL", ...reach(inland, 1580), inland, places, areas: places.map((p) => p[0]), river: a.river && { ...a.river, line: a.river.line.map(([x, z]) => [x, z + ISLE_SHIFT]) } };
}
/** Tells two built maps apart. */
export const mapKey = (id: MapId, size: MapSize) => `${id}-${size}`;
export function layoutOf(id: MapId, size: MapSize = "L"): Layout {
  const key = mapKey(id, size), have = layouts.get(key);
  if (have) return have;
  const m: MapInfo = MAPS[id];
  if (size === "XL" && m.isle) { const both = joined(id, m.isle); layouts.set(key, both); return both; }
  const out = drawn(id, size, size === "L" ? LARGE_RADIUS : m.radius);
  layouts.set(key, out);
  return out;
}
/** The two halves of the large map as they are on the extra large one. */
export function grandLayout(id: MapId): Layout {
  const key = `${id}-grand`, have = layouts.get(key); if (have) return have;
  const out = drawn(id, "L", LARGE_RADIUS * GRAND); layouts.set(key, out); return out;
}
/** A map of the list, laid out so that `wide` metres stand for half its drawn width. */
function drawn(id: MapId, size: MapSize, wide: number): Layout {
  const m: MapInfo = MAPS[id], big = size === "L", n = big ? m.places.length : m.small, grown = wide / m.radius;
  // City blocks have one size, so a larger city has more of them instead.
  const scale = id !== "urban" ? grown : 1, places = m.places.slice(0, n).map(([name, x, z, r, blend]): Place => [name, x * scale, z * scale, r, blend]);
  const both = (l: [number, number][]) => l.filter(([a, b]) => a < n && b < n), r = m.river, half = r?.half[size === "A" ? "S" : size];
  const inland = (x: number, z: number) => {
    const px = x / grown, pz = z / grown, soft = 34;
    let d = -Infinity;
    for (const [lx, lz, lr] of m.land) { const e = lr - Math.hypot(px - lx, pz - lz), k = Math.max(0, soft - Math.abs(d - e)) / soft; d = Math.max(d, e) + (k * k * soft) / 4; }
    for (const [lx, lz, lr] of m.bays) d = Math.min(d, Math.hypot(px - lx, pz - lz) - lr);
    return d * grown;
  };
  // The furthest land there is, in every direction.
  let radius = m.arena ? m.radius : 0, w = m.arena?.w ?? 0, d = m.arena?.d ?? 0;
  if (!m.arena) for (let i = 0; i < 180; i++) {
    const cx = Math.cos((i * Math.PI) / 90), cz = Math.sin((i * Math.PI) / 90);
    let far = m.radius * 1.5 * grown; while (far > 0 && inland(cx * far, cz * far) < 0) far -= 2 * grown;
    radius = Math.max(radius, far); w = Math.max(w, Math.abs(cx * far) * 2); d = Math.max(d, Math.abs(cz * far) * 2);
  }
  radius = Math.round(radius);
  return {
    id, size, radius, w, d, inland, scale, lift: big ? m.lift : 1, places, areas: places.map((p) => p[0]), roads: both(m.roads), trails: both(m.trails),
    river: r && half ? { line: r.line.map(([x, z]) => [x * scale, z * scale]), half, deep: r.deep[size === "A" ? "S" : size]!, bank: r.bank } : null,
  };
}
/** Its size in words, to the nearest ten metres for the islands. */
export function acrossOf(id: MapId, size: MapSize) { const { w, d } = layoutOf(id, size), to = MAPS[id].arena ? 1 : 10; return `${Math.round(w / to) * to} by ${Math.round(d / to) * to} m`; }
