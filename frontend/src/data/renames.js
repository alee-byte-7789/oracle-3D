// Local name corrections for map labels and search (OSM names that differ from what people on the ground use).
// Keys are matched case-insensitively against the English/OSM name of a label or POI.
export const RENAMES = {
  "ghazali hostel 1": "Ghazali Hostel",
  "ghazali hostel-1": "Ghazali Hostel",
  "ghazali hostel i": "Ghazali Hostel",
  "ghazali 1": "Ghazali Hostel",
  "ghazali-1": "Ghazali Hostel",
  "ghazali hostel 2": "Beruni Hostel",
  "ghazali hostel-2": "Beruni Hostel",
  "ghazali hostel ii": "Beruni Hostel",
  "ghazali 2": "Beruni Hostel",
  "ghazali-2": "Beruni Hostel",
};

const RAW = ["coalesce", ["get", "name:en"], ["get", "name_en"], ["get", "name"]];

/** MapLibre text-field expression: English name with local corrections applied. */
export function nameExpr() {
  const pairs = Object.entries(RENAMES).flatMap(([k, v]) => [k, v]);
  return ["let", "n", RAW, ["match", ["downcase", ["var", "n"]], ...pairs, ["var", "n"]]];
}

export function fixName(name) {
  if (!name) return name;
  return RENAMES[name.trim().toLowerCase()] || name;
}
