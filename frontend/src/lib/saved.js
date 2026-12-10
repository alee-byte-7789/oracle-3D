// User-pinned places, named however the user likes. Stored in localStorage, shared app-wide.
const KEY = "oracle.saved.places";
const listeners = new Set();

function read() {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || "[]");
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

let cache = read();

function write(list) {
  cache = list;
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
  } catch {
    /* storage full / unavailable */
  }
  listeners.forEach((fn) => fn(cache));
}

export const savedPlaces = {
  all: () => cache,
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
  add(name, coords, note = "") {
    const place = { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`, name: name.trim(), note: note.trim(), coords, created: Date.now() };
    write([place, ...cache]);
    return place;
  },
  update(id, patch) {
    write(cache.map((p) => (p.id === id ? { ...p, ...patch, name: (patch.name ?? p.name).trim() } : p)));
  },
  remove(id) {
    write(cache.filter((p) => p.id !== id));
  },
};
