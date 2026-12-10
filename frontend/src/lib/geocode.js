// Place search for the route inputs.
//   1. built-in catalogue (landmarks + emergency stations) — instant, works offline
//   2. Photon (OpenStreetMap geocoder by Komoot) — free, no key, limited to the Islamabad area
//   3. recent picks, kept in localStorage
import { LANDMARKS, UNITS } from "../data/places";

const BBOX = "72.80,33.50,73.30,33.85"; // W,S,E,N — Islamabad / Rawalpindi
const PHOTON = "https://photon.komoot.io";
const RECENT_KEY = "oracle.recent.places";

export const CATALOG = [
  ...LANDMARKS.filter((l) => l.id !== "overview").map((l) => ({ id: `lm-${l.id}`, name: l.name, sub: "Landmark", coords: l.center, kind: "landmark" })),
  ...UNITS.map((u) => ({ id: `u-${u.id}`, name: u.name, sub: u.code, coords: u.coords, kind: "station" })),
];

function norm(s) {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
// "G-9/4", "g 9 4", "g94" all compact to "g94"
const compact = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** 0 = exact, 1 = prefix, 2 = word match, null = no match */
function score(q, text) {
  const cq = compact(q);
  const ct = compact(text);
  if (!cq) return null;
  if (ct === cq) return 0;
  if (ct.startsWith(cq)) return 1;
  const words = norm(q).split(" ");
  const hay = norm(text);
  if (words.every((w) => hay.includes(w))) return 2;
  if (cq.length >= 2 && ct.includes(cq)) return 3;
  return null;
}

function rank(list, q, text, limit) {
  return list
    .map((p) => ({ p, s: score(q, text(p)) }))
    .filter((x) => x.s != null)
    .sort((a, b) => a.s - b.s || a.p.name.length - b.p.name.length)
    .slice(0, limit)
    .map((x) => x.p);
}

/** Local search across saved pins, areas (sectors etc.) and the landmark/station catalogue. */
export function searchLocal(q, { saved = [], areas = [] } = {}) {
  if (!compact(q)) return { saved: [], areas: [], places: [] };
  return {
    saved: rank(saved, q, (p) => `${p.name} ${p.sub || ""}`, 5),
    areas: rank(areas, q, (p) => p.name, 6),
    places: rank(CATALOG, q, (p) => `${p.name} ${p.sub}`, 4),
  };
}

export function searchCatalog(q, limit = 5) {
  return rank(CATALOG, q, (p) => `${p.name} ${p.sub}`, limit);
}

function photonLabel(p) {
  const pr = p.properties || {};
  const name = pr.name || pr.street || "Unnamed place";
  const sub = [pr.district || pr.locality, pr.city || pr.county].filter(Boolean).join(", ");
  return { name, sub: sub || (pr.osm_value || "").replace(/_/g, " ") };
}

export async function searchOnline(q, signal) {
  if (q.trim().length < 3) return [];
  const url = `${PHOTON}/api/?q=${encodeURIComponent(q)}&bbox=${BBOX}&limit=6&lang=en`;
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`Search ${res.status}`);
  const data = await res.json();
  return (data.features || []).map((f, i) => {
    const { name, sub } = photonLabel(f);
    return { id: `ph-${f.properties?.osm_id ?? i}`, name, sub, coords: f.geometry.coordinates, kind: "search" };
  });
}

/** Best-effort place name for a clicked point; falls back to coordinates. */
export async function reverseLabel(coords, signal) {
  const fallback = `${coords[1].toFixed(4)}, ${coords[0].toFixed(4)}`;
  try {
    const res = await fetch(`${PHOTON}/reverse?lon=${coords[0]}&lat=${coords[1]}&limit=1&lang=en`, { signal });
    if (!res.ok) return fallback;
    const f = (await res.json()).features?.[0];
    if (!f) return fallback;
    const { name, sub } = photonLabel(f);
    return sub ? `${name}, ${sub.split(",")[0]}` : name;
  } catch {
    return fallback;
  }
}

export function loadRecent() {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").slice(0, 6);
  } catch {
    return [];
  }
}

export function pushRecent(place) {
  try {
    const list = loadRecent().filter((p) => p.name !== place.name);
    list.unshift({ id: `r-${place.name}`, name: place.name, sub: place.sub || "Recent", coords: place.coords, kind: "recent" });
    localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, 6)));
  } catch {
    /* storage unavailable */
  }
}
