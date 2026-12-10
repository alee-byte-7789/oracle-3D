import { fixName } from "../data/renames";
// Area index (sectors, sub-sectors, markaz, neighbourhoods, villages) harvested from the map's own
// OpenStreetMap "place" labels as tiles load. Persisted, so it's complete after the first city view.
const KEY = "oracle.areas.v2";
const KINDS = new Set(["suburb", "neighbourhood", "quarter", "village", "hamlet", "town", "city", "isolated_dwelling", "locality", "poi"]);
const BBOX = [72.75, 33.45, 73.35, 33.9];

let areas = new Map();
try {
  for (const a of JSON.parse(localStorage.getItem(KEY) || "[]")) areas.set(a.name, a);
} catch {
  areas = new Map();
}
let dirty = false;

const KIND_LABEL = {
  suburb: "Sector / area",
  neighbourhood: "Neighbourhood",
  quarter: "Quarter",
  village: "Village",
  hamlet: "Hamlet",
  town: "Town",
  city: "City",
  locality: "Locality",
  isolated_dwelling: "Locality",
};

/** Pull place labels out of the vector tiles currently loaded in the map. */
export function harvestAreas(map) {
  let feats;
  try {
    feats = map.querySourceFeatures("omt", { sourceLayer: "place" });
  } catch {
    return;
  }
  try {
    // named POIs (hostels, schools, cafés…) so they are searchable too
    feats = feats.concat(map.querySourceFeatures("omt", { sourceLayer: "poi" }).map((f) => ({ geometry: f.geometry, properties: { ...f.properties, class: "poi", sub: f.properties?.subclass || f.properties?.class } })));
  } catch {
    /* ignore */
  }
  for (const f of feats) {
    const p = f.properties || {};
    if (!KINDS.has(p.class) || f.geometry?.type !== "Point") continue;
    const name = fixName(p["name:en"] || p.name_en || p.name);
    if (!name || areas.has(name)) continue;
    const [lon, lat] = f.geometry.coordinates;
    if (lon < BBOX[0] || lon > BBOX[2] || lat < BBOX[1] || lat > BBOX[3]) continue;
    areas.set(name, { name, kind: p.class, sub: p.sub, coords: [+lon.toFixed(6), +lat.toFixed(6)] });
    dirty = true;
  }
  if (dirty && areas.size < 8000) {
    dirty = false;
    try {
      localStorage.setItem(KEY, JSON.stringify([...areas.values()]));
    } catch {
      /* ignore */
    }
  }
}

const cap = (s) => String(s).replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export function allAreas() {
  return [...areas.values()].map((a) => ({ id: `a-${a.name}`, name: a.name, sub: a.kind === "poi" ? cap(a.sub || "Place") : KIND_LABEL[a.kind] || "Area", coords: a.coords, kind: "area" }));
}
