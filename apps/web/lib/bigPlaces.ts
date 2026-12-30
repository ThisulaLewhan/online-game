/**
 * Where the big places of every royale map lie: name, x, z and radius in metres. The lobby shows them on its small map without
 * building the whole map first. test/bigPlaces.test.ts compares this with the maps and says when it is out of date.
 */
export const BIG_PLACES: Record<string, [string, number, number, number][]> = {
  "island-S": [["Prison", 3, 101, 57], ["School", 180, 70, 53]],
  "island-L": [["Military Base", 445, -470, 65], ["Nuclear Plant", 546, 375, 73], ["Shipyard", 319, -592, 62], ["Container Yard", -552, -298, 61], ["City", -144, 567, 66], ["Airport", 262, -50, 80], ["Prison", 398, -277, 57], ["School", 357, 375, 53]],
  "island-XL": [["Military Base", 597, -132, 65], ["Nuclear Plant", 877, 1088, 73], ["Shipyard", -436, 1383, 62], ["Container Yard", 428, -304, 61], ["City", 556, 1050, 66], ["Airport", 962, -462, 80], ["Prison", 824, -909, 57], ["School", -714, -470, 53]],
  "valley-S": [["Prison", 91, -142, 57]],
  "valley-L": [["Military Base", -431, -443, 65], ["Nuclear Plant", 32, -419, 73], ["Shipyard", 122, -580, 62], ["Container Yard", -191, -626, 61], ["City", -54, 393, 66], ["Airport", 400, -490, 80], ["Prison", 584, 124, 57], ["School", -178, 507, 53]],
  "desert-S": [["Prison", 33, 141, 57], ["School", -90, -163, 53]],
  "desert-L": [["Military Base", -458, -376, 65], ["Nuclear Plant", 608, -42, 73], ["Shipyard", 51, 635, 62], ["Container Yard", 405, -567, 61], ["City", -541, 376, 66], ["Airport", 487, 196, 80], ["Prison", 555, -366, 57], ["School", 246, 463, 53]],
  "urban-S": [["Prison", -138, -92, 57]],
  "urban-L": [["Military Base", 481, 467, 65], ["Nuclear Plant", -618, -267, 73], ["Shipyard", -464, 521, 62], ["Container Yard", -476, -442, 61], ["City", -597, 313, 66], ["Airport", 476, -469, 80], ["Prison", 636, 301, 57], ["School", 624, -278, 53]],
  "mountain-S": [["School", 14, 63, 53]],
  "mountain-L": [["Military Base", 304, 544, 65], ["Nuclear Plant", 410, -446, 73], ["Shipyard", 404, 364, 62], ["Container Yard", 461, 119, 61], ["City", 499, -256, 66], ["Airport", -266, -533, 80], ["Prison", -551, 105, 57], ["School", 89, 625, 53]],
};
