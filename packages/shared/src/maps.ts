/** What a lobby needs to know about every map. The ground and buildings themselves come from worldgen.ts. */
export interface MapInfo {
  name: string;
  environment: string;
  size: string;
  blurb: string;
  features: string[];
  seed: number;
  /** playable radius in metres */
  radius: number;
  /** ground shapes, places and roads are drawn small and laid out this many times larger */
  scale: number;
  /** [name, x, z, radius, blend] */
  places: [string, number, number, number, number][];
  /** pairs of places joined by a road, then by a footpath */
  roads: [number, number][];
  trails: [number, number][];
  areas: string[];
}

const def = (m: Omit<MapInfo, "areas">): MapInfo => ({
  ...m, areas: m.places.map((p) => p[0]), radius: Math.round(m.radius * m.scale),
  places: m.places.map(([name, x, z, r, blend]) => [name, x * m.scale, z * m.scale, r, blend]),
});

export const MAPS = {
  island: def({
    name: "Military Island", environment: "Coastal military", size: "Large, 806 m across",
    blurb: "A walled fort in the middle, villages along the coast and long roads through the forest. Bring a car.",
    features: ["Fort with hangars and watchtowers", "Bunkers and an abandoned garrison", "Radar station on the north hill", "Beaches and pine forest"],
    seed: 7741, radius: 288, scale: 1.4,
    places: [["Fort Kestrel", 5, -15, 58, 34], ["Marrow", -130, 68, 42, 26], ["Saltby", 98, 122, 38, 26], ["Dunmoor Farm", 142, -62, 34, 24], ["Old Garrison", -128, -88, 32, 24], ["Radar Hill", 28, -165, 20, 22], ["South Landing", -28, 172, 27, 20], ["Halden", 66, 58, 34, 24], ["Quarry Camp", -54, -156, 27, 22]],
    roads: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 6], [2, 6], [2, 3], [1, 4], [0, 7], [7, 2], [8, 4], [8, 5]], trails: [[3, 5], [0, 6], [7, 3]],
  }),
  valley: def({
    name: "Green Valley", environment: "Farmland and forest", size: "Large, 750 m across",
    blurb: "A shallow river between wooded hills. Tall grass and hedgerows hide anyone willing to crawl.",
    features: ["Fields of tall grass", "River with fords and bridges", "Two villages, a chapel and a mill", "Dense forest on both slopes"],
    seed: 5210, radius: 250, scale: 1.5,
    places: [["Ashford", -70, 10, 42, 24], ["Mill Crossing", -2, -95, 30, 22], ["Cooper's Farm", 86, 70, 34, 24], ["Chapel Hill", -120, -110, 26, 24], ["Timber Yard", 130, -24, 30, 24], ["Long Meadow", -64, 130, 34, 24], ["South Ford", -24, 184, 26, 20], ["Riverside", 58, 2, 34, 22], ["Eastfield", 66, -158, 28, 24]],
    roads: [[0, 1], [0, 2], [2, 4], [4, 1], [1, 3], [0, 5], [5, 6], [2, 6], [3, 0], [0, 7], [7, 4], [7, 2], [8, 1], [8, 4]], trails: [[3, 1], [5, 2], [8, 3]],
  }),
  desert: def({
    name: "Desert Outpost", environment: "Desert", size: "Large, 720 m across",
    blurb: "Open sand between compounds, so crossing takes timing. Long shots pay off here.",
    features: ["Khadra, a mud-brick town with roof access", "Airstrip and warehouse depot", "Ruined fort", "Mesas, boulders and dry riverbeds"],
    seed: 3307, radius: 240, scale: 1.5,
    places: [["Khadra", 0, 10, 46, 26], ["Depot 9", 125, -60, 38, 24], ["Qasr Ruins", -130, -70, 34, 24], ["Airstrip", -95, 108, 48, 26], ["Fuel Stop", 110, 92, 28, 22], ["Rock Gate", 15, -152, 28, 24], ["Wadi Camp", -74, -150, 27, 24], ["Tarif", 22, 128, 34, 24]],
    roads: [[0, 1], [0, 2], [0, 3], [0, 4], [0, 5], [1, 4], [2, 6], [6, 5], [7, 0], [7, 3], [7, 4]], trails: [[2, 3], [1, 5]],
  }),
  urban: def({
    name: "Urban Warfare", environment: "Abandoned city", size: "Medium, 480 m across",
    blurb: "City blocks at close range. Clear flats room by room or cross between roofs on plank bridges.",
    features: ["Flats with stairs up to every roof", "Plank bridges between rooftops", "Hospital, market hall and rail yard", "Wrecked cars and street barricades"],
    seed: 9120, radius: 240, scale: 1,
    places: [["Central Square", 0, 0, 36, 0], ["Station Road", 92, -46, 36, 0], ["Old Quarter", -92, 46, 36, 0], ["Market Hall", 0, 92, 36, 0], ["Hospital", -46, -92, 36, 0], ["Rail Yard", 92, 92, 36, 0]],
    roads: [], trails: [],
  }),
  mountain: def({
    name: "Mountain Base", environment: "Alpine", size: "Large, 696 m across",
    blurb: "A base on a snow-capped summit with roads winding up to it. Whoever holds the top sees everything below.",
    features: ["Summit station with sniper lookouts", "Concrete tunnel hall", "Cliff barracks and cable depot", "Pine forest below the snow line"],
    seed: 1864, radius: 240, scale: 1.45,
    places: [["Summit Station", 10, -20, 30, 30], ["Cliff Barracks", -118, 44, 36, 26], ["Tunnel Gate", 104, 74, 32, 26], ["Pine Camp", -72, -136, 28, 24], ["Cable Depot", 122, -98, 34, 24], ["Signal Ridge", -14, 146, 24, 24], ["Lowerfell", 28, -158, 34, 26], ["Lodge", -146, -58, 27, 24]],
    roads: [[0, 1], [0, 2], [1, 3], [3, 4], [4, 2], [2, 5], [5, 1], [6, 3], [6, 4], [7, 1], [7, 3]], trails: [[0, 3], [0, 6], [0, 5]],
  }),
};
export type MapId = keyof typeof MAPS;
export const MAP_IDS = Object.keys(MAPS) as MapId[];
