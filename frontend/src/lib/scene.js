// SceneController — owns the MapLibre instance and every animated 3D element.
// React only calls its methods; one requestAnimationFrame loop drives the world.
import * as maplibregl from "maplibre-gl";
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { buildStyle, buildMinimapStyle, THEMES } from "./style";
import {
  EMPTY,
  fc,
  measure,
  along,
  sliceLine,
  orientedRect,
  circle,
  ring,
  simplify,
  wallQuads,
  ringArea,
  centroid,
  haversine,
  lerpAngle,
  clamp,
  bounds,
  bearing,
} from "./geo";
import { LEVEL_META } from "../data/places";
import { FleetSim, cornerAngles, turnRadius } from "./sim";
import { VEHICLE_TYPES } from "./vehicles";
import { VehicleLayer } from "./vehicleLayer";
import { serviceModel } from "./models3d";
import { smoothPath } from "./smooth";
import { AlgoExplorer } from "./explorer";
import { harvestAreas } from "./areas";
import { addFacades } from "./facades";

const REDUCED_MOTION = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

// MapLibre v6 resolves its worker relative to the bundle; point it at the emitted asset instead
maplibregl.setWorkerUrl(workerUrl);

const CAR_COLORS = { NORMAL: "#f4f3ee", SLOW: "#ffb020", TRAFFIC_JAM: "#ff3b5c" };
const LEVEL_SPEED = { NORMAL: 16, SLOW: 7, TRAFFIC_JAM: 2 }; // m/s
const LEVEL_SPACING = { NORMAL: 230, SLOW: 120, TRAFFIC_JAM: 55 }; // meters between cars
const MAX_CARS = 320;
const TIME_SCALE = 4.5; // ambient traffic runs a little faster than real time so motion reads

const poly = (coordinates, props) => ({ type: "Feature", properties: props, geometry: { type: "Polygon", coordinates } });
const line = (coordinates, props = {}) => ({ type: "Feature", properties: props, geometry: { type: "LineString", coordinates } });

function hexagon(center, r) {
  return circle(center, r, 6);
}

export class SceneController {
  constructor(container, opts) {
    this.cb = opts.callbacks || {};
    this.theme = opts.theme || "night";
    this.opts = { terrain: true, labels: true, googleTiles: false, buildings: true, traffic: true, cars: true };
    this.mode = "explore";
    this.data = {};
    this.keys = new Set();
    this.lanes = [];
    this.cars = [];
    this.vehicle = null;
    this.incident = null;
    this.routeM = null;
    this.orbit = false;
    this.chase = false;
    this.markers = [];
    this.last = performance.now();
    this.frame = 0;
    this.hoverRaf = null;
    this.destroyed = false;

    this.map = new maplibregl.Map({
      container,
      style: buildStyle(this.theme, this.opts),
      center: [73.06, 33.69],
      zoom: 10.6,
      pitch: 0,
      bearing: 0,
      maxPitch: 82,
      minZoom: 9,
      maxBounds: [
        [72.6, 33.35],
        [73.5, 33.98],
      ],
      canvasContextAttributes: { antialias: true },
      attributionControl: { compact: true },
      fadeDuration: 150,
    });

    const m = this.map;
    m.on("load", () => {
      this.vlayer = new VehicleLayer(m);
      this.vlayer.setTheme(this.theme);
      m.addLayer(this.vlayer);
      this.sim = new FleetSim(m, {
        layer: this.vlayer,
        onSnapshot: (snap) => this.cb.onSim?.(snap),
        onSelect: (id) => this.cb.onSimSelect?.(id),
      });
      this.algo = new AlgoExplorer(m, { onState: (st) => this.cb.onAlgo?.(st) });
      this.ready = true;
      this.cb.onReady?.();
    });
    m.on("idle", () => this.cb.onIdle?.());
    // facade textures are generated, so register them up-front and whenever a style asks for one
    m.on("style.load", () => {
      addFacades(m);
      this.vlayer?.attach();
    });
    m.on("styleimagemissing", (e) => e.id?.startsWith("facade-") && addFacades(m));
    // build the searchable area index (sectors, neighbourhoods…) as vector tiles arrive.
    // (Not on "idle": animated traffic keeps the map repainting, so it rarely goes idle.)
    const harvest = () => {
      clearTimeout(this._harvestT);
      this._harvestT = setTimeout(() => harvestAreas(m), 400);
    };
    m.on("sourcedata", (e) => e.sourceId === "omt" && e.isSourceLoaded && harvest());
    m.on("moveend", harvest);
    // right-click (without dragging) → "pin this spot"
    m.on("mousedown", (e) => {
      if (e.originalEvent.button === 2) this._rightDown = { x: e.point.x, y: e.point.y };
    });
    m.on("contextmenu", (e) => {
      const d = this._rightDown;
      this._rightDown = null;
      if (d && Math.hypot(d.x - e.point.x, d.y - e.point.y) > 5) return;
      e.originalEvent.preventDefault();
      this.cb.onContextPin?.({ coords: [e.lngLat.lng, e.lngLat.lat], point: [e.point.x, e.point.y] });
    });
    m.on("error", (e) => {
      // tile / network errors are non-fatal; surface once for the boot screen
      if (!this.ready) this.cb.onLoadError?.(e?.error?.message || "Map error");
    });
    m.on("move", () => this._emitCamera());
    m.on("click", (e) => this._onClick(e));
    m.on("mousemove", (e) => this._onMouseMove(e));
    m.on("mouseout", () => this._setHover(null));
    for (const ev of ["mousedown", "touchstart", "wheel"]) {
      m.on(ev, () => {
        if (this.orbit) this.setOrbit(false, true);
        if (this.chase && ev !== "wheel") this.setChase(false, true);
      });
    }

    this._onKeyDown = (e) => {
      if (e.target.closest?.("input, select, textarea")) return;
      const k = e.key.toLowerCase();
      if ("wasdqerfzx".includes(k) && k.length === 1) {
        this.keys.add(k);
        if (this.orbit) this.setOrbit(false, true);
        e.preventDefault();
      }
    };
    this._onKeyUp = (e) => this.keys.delete(e.key.toLowerCase());
    this._onBlur = () => this.keys.clear();
    window.addEventListener("keydown", this._onKeyDown);
    window.addEventListener("keyup", this._onKeyUp);
    window.addEventListener("blur", this._onBlur);

    this._loop = this._loop.bind(this);
    this.raf = requestAnimationFrame(this._loop);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("keydown", this._onKeyDown);
    window.removeEventListener("keyup", this._onKeyUp);
    window.removeEventListener("blur", this._onBlur);
    this.markers.forEach((mk) => mk.remove());
    this.minimap?.remove();
    this.map.remove();
  }

  // ---------------------------------------------------------------- data plumbing
  set(id, data) {
    this.data[id] = data;
    const src = this.map.getSource(id);
    if (src) src.setData(data);
  }

  _reapply() {
    for (const [id, d] of Object.entries(this.data)) this.map.getSource(id)?.setData(d);
    this._applyVisibility();
  }

  setTheme(theme) {
    if (theme === this.theme) return;
    this.theme = theme;
    this.map.setStyle(buildStyle(theme, this.opts), { diff: true });
    this.vlayer?.setTheme(theme);
    this.map.once("styledata", () => {
      this._reapply();
      this.vlayer?.attach();
    });
    if (this.minimap) {
      this.minimap.setStyle(buildMinimapStyle(theme), { diff: true });
      this.minimap.once("styledata", () => this.minimap.getSource("traffic")?.setData(this.data.traffic || EMPTY));
    }
    if (this.routeColor) this._setRouteGradient(this.routeProgress ?? -1);
  }

  /** Algorithm mode: hide traffic, ambient cars and stations so the search reads clearly. */
  _setFocus(on) {
    this.focus = on;
    this._applyVisibility();
    this.markers.forEach((mk) => (mk.getElement().style.display = on ? "none" : ""));
    this.vlayer?.items.forEach((it) => it.parked && (it.visible = !on));
  }

  setOption(key, value) {
    this.opts[key] = value;
    this._applyVisibility();
  }

  _applyVisibility() {
    const m = this.map;
    if (!m.isStyleLoaded() && !this.ready) return;
    const vis = (on) => (on ? "visible" : "none");
    const set = (id, on) => m.getLayer(id) && m.setLayoutProperty(id, "visibility", vis(on));
    set("buildings-3d", this.opts.buildings);
    set("buildings-roof", this.opts.buildings);
    set("building-hover", this.opts.buildings);
    set("building-selected", this.opts.buildings);
    for (const id of ["road-label", "poi-label", "place-label", "city-label"]) set(id, this.opts.labels);
    set("hillshade", this.opts.terrain);
    const traf = this.opts.traffic && !this.focus;
    for (const id of ["traffic-casing", "traffic-glow", "traffic-line"]) set(id, traf);
    set("traffic-cars", this.opts.cars && traf);
    set("stations-3d", !this.focus);
    set("google-traffic", this.opts.googleTiles);
    const wantTerrain = this.opts.terrain;
    const hasTerrain = !!m.getTerrain?.();
    if (wantTerrain && !hasTerrain) m.setTerrain({ source: "terrain-dem", exaggeration: 1.15 });
    if (!wantTerrain && hasTerrain) m.setTerrain(null);
  }

  setMode(mode) {
    this.mode = mode;
    this._setFocus(mode === "algo");
    this._setHover(null);
    this.map.getCanvas().style.cursor = mode === "explore" ? "" : "crosshair";
  }

  // ---------------------------------------------------------------- camera
  flyTo(p, opts = {}) {
    this.setChase(false, true);
    this.map.flyTo({
      center: p.center,
      zoom: p.zoom,
      pitch: p.pitch,
      bearing: p.bearing,
      speed: 0.75,
      curve: 1.5,
      essential: true,
      ...opts,
    });
  }

  intro(p) {
    if (REDUCED_MOTION) return this.map.jumpTo({ center: p.center, zoom: p.zoom, pitch: p.pitch, bearing: p.bearing });
    this.map.flyTo({ center: p.center, zoom: p.zoom, pitch: p.pitch, bearing: p.bearing, duration: 5200, curve: 1.2, essential: true });
  }

  fitLine(coords, padding) {
    const b = bounds(coords);
    this.map.fitBounds(b, { padding, maxZoom: 16, pitch: Math.max(55, this.map.getPitch()), bearing: this.map.getBearing(), duration: 1400, essential: true });
  }

  resetNorth() {
    this.map.easeTo({ bearing: 0, duration: 700 });
  }

  setPitch(p) {
    this.map.easeTo({ pitch: p, duration: 700 });
  }

  zoomBy(d) {
    this.map.easeTo({ zoom: this.map.getZoom() + d, duration: 350 });
  }

  setOrbit(on, fromUser = false) {
    if (this.orbit === on) return;
    this.orbit = on;
    if (on) {
      this.setChase(false, true);
      if (this.map.getPitch() < 45) this.map.easeTo({ pitch: 62, duration: 900 });
    }
    if (fromUser) this.cb.onOrbit?.(on);
  }

  setChase(on, fromUser = false) {
    if (this.chase === on) return;
    this.chase = on && !!this.vehicle;
    if (this.chase) this.orbit = false;
    if (fromUser || (on && !this.chase)) this.cb.onChase?.(this.chase);
  }

  _emitCamera() {
    const now = performance.now();
    if (this._camAt && now - this._camAt < 80) return;
    this._camAt = now;
    const m = this.map;
    const c = m.getCenter();
    this.cb.onCamera?.({ zoom: m.getZoom(), pitch: m.getPitch(), bearing: m.getBearing(), center: [c.lng, c.lat] });
    if (this.minimap) this.minimap.jumpTo({ center: c, zoom: Math.max(8.5, m.getZoom() - 3.2) });
  }

  attachMinimap(container) {
    if (this.minimap) this.minimap.remove();
    const m = this.map;
    this.minimap = new maplibregl.Map({
      container,
      style: buildMinimapStyle(this.theme),
      center: m.getCenter(),
      zoom: Math.max(8.5, m.getZoom() - 3.2),
      interactive: false,
      attributionControl: false,
    });
    this.minimap.on("load", () => this.minimap.getSource("traffic")?.setData(this.data.traffic || EMPTY));
    const onClick = (ev) => {
      if (!this.minimap) return;
      const r = container.getBoundingClientRect();
      const ll = this.minimap.unproject([ev.clientX - r.left, ev.clientY - r.top]);
      this.map.easeTo({ center: ll, duration: 900 });
    };
    container.addEventListener("click", onClick);
    return () => {
      container.removeEventListener("click", onClick);
      this.minimap?.remove();
      this.minimap = null;
    };
  }

  // ---------------------------------------------------------------- picking
  /** One-shot "pick a point on the map" (used by the search boxes). */
  setPickHandler(fn) {
    this.pickHandler = fn;
    this.map.getCanvas().style.cursor = fn ? "crosshair" : this.mode === "explore" ? "" : "crosshair";
  }

  _onClick(e) {
    if (this.pickHandler) {
      const fn = this.pickHandler;
      this.setPickHandler(null);
      fn([e.lngLat.lng, e.lngLat.lat]);
      return;
    }
    if (this.mode === "explore") {
      const f = this._pickBuilding(e.point);
      this.selectBuilding(f, e.lngLat);
      return;
    }
    this.cb.onMapClick?.([e.lngLat.lng, e.lngLat.lat]);
  }

  _onMouseMove(e) {
    if (this.hoverRaf) return;
    this.hoverRaf = requestAnimationFrame(() => {
      this.hoverRaf = null;
      if (this.destroyed) return;
      let elev = null;
      try {
        const z = this.map.queryTerrainElevation?.(e.lngLat);
        if (typeof z === "number") elev = z / (this.map.getTerrain()?.exaggeration || 1);
      } catch {
        /* no terrain */
      }
      this.cb.onCursor?.({ lng: e.lngLat.lng, lat: e.lngLat.lat, elev });
      if (this.mode !== "explore" || !this.opts.buildings) return;
      const f = this._pickBuilding(e.point);
      this._setHover(f);
      this.map.getCanvas().style.cursor = f ? "pointer" : "";
    });
  }

  _pickBuilding(point) {
    if (!this.map.getLayer("buildings-3d")) return null;
    const f = this.map.queryRenderedFeatures(point, { layers: ["buildings-3d"] })[0];
    if (!f) return null;
    // Vector tiles often pack a whole block of buildings into one MultiPolygon.
    // Keep only the footprint under the cursor so a single building lights up.
    if (f.geometry.type !== "MultiPolygon") return { geometry: f.geometry, properties: f.properties, id: f.id };
    const parts = f.geometry.coordinates;
    const ground = this.map.unproject(point);
    const g = [ground.lng, ground.lat];
    const inside = (pt, r) => {
      let c = false;
      for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
        const [xi, yi] = r[i];
        const [xj, yj] = r[j];
        if (yi > pt[1] !== yj > pt[1] && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) c = !c;
      }
      return c;
    };
    let best = parts.find((poly) => inside(g, poly[0]));
    if (!best) {
      // clicked a facade: pick the footprint whose on-screen base sits just below the cursor
      let bestD = Infinity;
      for (const poly of parts) {
        const c = this.map.project(centroid(poly[0]));
        const dy = c.y - point.y;
        const d = Math.hypot(c.x - point.x, dy < 0 ? dy * 3 : dy * 0.35);
        if (d < bestD) {
          bestD = d;
          best = poly;
        }
      }
    }
    return { geometry: { type: "Polygon", coordinates: best }, properties: f.properties, id: f.id };
  }

  _buildingFeature(f) {
    const p = f.properties || {};
    return {
      type: "Feature",
      properties: { height: Math.max(Number(p.render_height) || 8, 4), base: Number(p.render_min_height) || 0 },
      geometry: f.geometry,
    };
  }

  _setHover(f) {
    const key = f ? JSON.stringify(f.geometry.coordinates[0]?.[0] ?? f.id) : null;
    if (key === this._hoverKey) return;
    this._hoverKey = key;
    this.set("building-hover", f ? fc([this._buildingFeature(f)]) : EMPTY);
  }

  selectBuilding(f, lngLat) {
    if (!f) {
      this.set("building-selected", EMPTY);
      this.cb.onBuilding?.(null);
      return;
    }
    const bf = this._buildingFeature(f);
    this.set("building-selected", fc([bf]));
    const rings = f.geometry.type === "Polygon" ? [f.geometry.coordinates[0]] : f.geometry.coordinates.map((p) => p[0]);
    const area = rings.reduce((s, r) => s + ringArea(r), 0);
    const c = centroid(rings[0]);
    const h = bf.properties.height;
    const hasHeight = f.properties?.render_height != null;

    // nearest named POI to the footprint → building identity
    let poi = null;
    try {
      const pois = this.map.querySourceFeatures("omt", { sourceLayer: "poi" });
      let best = 60;
      for (const pf of pois) {
        if (pf.geometry.type !== "Point") continue;
        const d = haversine(c, pf.geometry.coordinates);
        const name = pf.properties["name:en"] || pf.properties.name_en || pf.properties.name;
        if (d < best && name) {
          best = d;
          poi = { name, kind: (pf.properties.subclass || pf.properties.class || "").replace(/_/g, " "), dist: d };
        }
      }
    } catch {
      /* source not ready */
    }

    let elev = null;
    try {
      const z = this.map.queryTerrainElevation?.(lngLat || c);
      if (typeof z === "number") elev = z / (this.map.getTerrain()?.exaggeration || 1);
    } catch {
      /* ignore */
    }

    this.cb.onBuilding?.({
      center: c,
      height: h,
      base: bf.properties.base,
      floors: Math.max(1, Math.round((h - bf.properties.base) / 3.2)),
      estimated: !hasHeight,
      area,
      poi,
      elev,
    });
  }

  focusBuilding(info) {
    if (!info) return;
    this.map.flyTo({
      center: info.center,
      zoom: clamp(19 - Math.log2(Math.max(info.height, 10) / 8), 16.2, 18.4),
      pitch: 66,
      bearing: this.map.getBearing() + 40,
      speed: 0.9,
      essential: true,
    });
  }

  // ---------------------------------------------------------------- saved places (user pins)
  setSaved(list) {
    this.savedMarkers = this.savedMarkers || new Map();
    const keep = new Set();
    for (const p of list) {
      keep.add(p.id);
      const key = `${p.name}|${p.coords.join(",")}`;
      const have = this.savedMarkers.get(p.id);
      if (have && have.key === key) continue;
      have?.marker.remove();
      const el = document.createElement("button");
      el.className = "saved-pin";
      el.innerHTML = `<span class="saved-pin__icon"><svg viewBox="0 0 24 24" width="13" height="13" fill="currentColor"><path d="M6 3h12a1 1 0 0 1 1 1v17l-7-4-7 4V4a1 1 0 0 1 1-1z"/></svg></span><span class="saved-pin__name"></span>`;
      el.querySelector(".saved-pin__name").textContent = p.name;
      el.title = p.note ? `${p.name} — ${p.note}` : p.name;
      el.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const pt = this.map.project(p.coords);
        this.cb.onSavedClick?.(p, [pt.x, pt.y]);
      });
      const marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(p.coords).addTo(this.map);
      this.savedMarkers.set(p.id, { marker, key });
    }
    for (const [id, m] of this.savedMarkers) {
      if (!keep.has(id)) {
        m.marker.remove();
        this.savedMarkers.delete(id);
      }
    }
  }

  // ---------------------------------------------------------------- static scene objects
  /** Animated start / destination pins (HTML markers, drop-in animation). */
  setPoints(points, kind = "route") {
    this.pins = this.pins || [];
    const key = kind + JSON.stringify(points);
    if (key === this._pinKey) return;
    this._pinKey = key;
    this.pins.forEach((p) => p.remove());
    this.pins = points.filter(Boolean).map((p, i) => {
      const el = document.createElement("div");
      const search = kind === "search";
      el.className = `pin pin--${search ? "search" : i === 0 ? "start" : "end"}`;
      el.innerHTML = `<div class="pin__head"><span>${search ? "●" : i === 0 ? "A" : "B"}</span></div><div class="pin__shadow"></div>`;
      return new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(p).addTo(this.map);
    });
  }

  setStations(units, profiles, visible, winnerId) {
    const feats = [];
    for (const u of units) {
      if (!visible[u.type]) continue;
      const pr = profiles[u.type];
      const win = u.id === winnerId;
      const H = win ? 150 : 70;
      feats.push(poly([hexagon(u.coords, win ? 34 : 26)], { color: pr.color, base: 0, height: H }));
      feats.push(poly([hexagon(u.coords, win ? 40 : 31)], { color: "#ffffff", base: H, height: H + (win ? 10 : 6) }));
      feats.push(poly([hexagon(u.coords, win ? 52 : 40)], { color: pr.color, base: 0, height: 3 }));
    }
    this.set("stations", fc(feats));

    // parked 3D unit at each station (ambulance / fire truck / police car); the dispatched one leaves
    if (this.vlayer) {
      const keep = new Set();
      for (const u of units) {
        if (!visible[u.type] || u.id === winnerId) continue;
        const id = `park-${u.id}`;
        keep.add(id);
        if (!this.vlayer.has(id)) {
          const lngLat = [u.coords[0] + 30 / (111320 * Math.cos((u.coords[1] * Math.PI) / 180)), u.coords[1] - 42 / 110540];
          this.vlayer.add(id, serviceModel(u.type), { lngLat, bearing: 90, parked: true });
        }
        this.vlayer.update(id, { visible: !this.focus });
      }
      for (const id of [...this.vlayer.items.keys()]) if (id.startsWith("park-") && !keep.has(id)) this.vlayer.remove(id);
    }

    // floating HTML chips
    this.markers.forEach((mk) => mk.remove());
    this.markers = units
      .filter((u) => visible[u.type])
      .map((u) => {
        const pr = profiles[u.type];
        const el = document.createElement("button");
        el.className = `station-chip ${u.id === winnerId ? "is-winner" : ""}`;
        el.style.setProperty("--c", pr.color);
        el.innerHTML = `<span class="station-chip__icon">${pr.glyph}</span><span class="station-chip__code">${u.code}</span>`;
        el.title = u.name;
        el.addEventListener("click", (ev) => {
          ev.stopPropagation();
          this.cb.onStation?.(u);
        });
        if (this.focus) el.style.display = "none";
        return new maplibregl.Marker({ element: el, anchor: "bottom", offset: [0, -6] }).setLngLat(u.coords).addTo(this.map);
      });
  }

  setIncident(coords, color) {
    this.incident = coords ? { coords, color, t0: performance.now() } : null;
    if (!coords) {
      this.set("incident", EMPTY);
      this.set("incident-rings", EMPTY);
    }
  }

  setTraffic(data, focusId = null) {
    const feats = [];
    this.lanes = [];
    for (const c of data?.corridors || []) {
      for (const s of c.segments || []) {
        feats.push(line(s.coordinates, { color: LEVEL_META[s.level]?.color || "#22c55e", level: s.level, id: c.id, focus: c.id === focusId }));
      }
      if (!c.coordinates || c.coordinates.length < 2) continue;
      const m = measure(c.coordinates);
      // level lookup by distance
      const spans = [];
      let acc = 0;
      for (const s of c.segments || []) {
        const len = measure(s.coordinates).length;
        spans.push({ from: acc, to: acc + len, level: s.level });
        acc += len;
      }
      this.lanes.push({ id: c.id, m, spans });
    }
    this.set("traffic", fc(feats));
    this.minimap?.getSource("traffic")?.setData(fc(feats));
    this._spawnCars();
  }

  _levelAt(lane, d) {
    const k = d / (lane.m.length || 1);
    const scaled = k * (lane.spans.at(-1)?.to || 1);
    for (const s of lane.spans) if (scaled <= s.to) return s.level;
    return "NORMAL";
  }

  _spawnCars() {
    const cars = [];
    for (const lane of this.lanes) {
      const L = lane.m.length;
      let d = Math.random() * 80;
      while (d < L) {
        const lvl = this._levelAt(lane, d);
        cars.push({ lane, d, jitter: 0.8 + Math.random() * 0.4, lvl });
        d += LEVEL_SPACING[lvl] * (0.6 + Math.random() * 0.8);
      }
    }
    // keep a representative sample if very dense
    while (cars.length > MAX_CARS) cars.splice(Math.floor(Math.random() * cars.length), 1);
    this.cars = cars;
  }

  setRoute(coords, color, glow) {
    if (!coords || coords.length < 2) {
      this.routeM = null;
      this.routeColor = null;
      this.set("route", EMPTY);
      this.set("route-wall", EMPTY);
      return;
    }
    coords = smoothPath(coords, 9);
    this.routeM = measure(coords);
    this.routeColor = color;
    this.routeGlow = glow;
    this.routeProgress = -1;
    this.set("route", fc([line(coords, { color, glow })]));
    this.set("route-wall", EMPTY);
    this._wall = fc(wallQuads(simplify(coords, 6), 2.2).map((f) => ({ ...f, properties: { color: glow, height: 9 } })));
    // draw-on animation; the light wall rises once the line has been drawn
    this.revealT0 = REDUCED_MOTION ? -1e9 : performance.now();
    this._setRouteGradient(-1);
  }

  _revealProgress(now) {
    if (this.revealT0 == null) return 1;
    const t = clamp((now - this.revealT0) / 1300, 0, 1);
    return 1 - (1 - t) ** 3; // ease-out
  }

  /** Dim alternative routes under the main one. alts: [{coords, color}] */
  setRouteAlts(alts) {
    this.set("route-alts", fc((alts || []).map((a) => line(smoothPath(a.coords, 9), { color: a.color }))));
  }

  /** Small markers at real turns (> 40°) along the route, at least 80 m apart. Returns the count. */
  setTurns(coords) {
    if (!coords || coords.length < 3) {
      this.set("route-turns", EMPTY);
      return 0;
    }
    const simp = simplify(coords, 8);
    const pts = [];
    let last = null;
    for (let i = 1; i < simp.length - 1; i++) {
      const a = bearing(simp[i - 1], simp[i]);
      const b = bearing(simp[i], simp[i + 1]);
      const ang = Math.abs(((b - a + 540) % 360) - 180);
      if (ang > 40 && (!last || haversine(last, simp[i]) > 80)) {
        pts.push({ type: "Feature", properties: { ang }, geometry: { type: "Point", coordinates: simp[i] } });
        last = simp[i];
      }
    }
    this.set("route-turns", fc(pts));
    return pts.length;
  }

  _setRouteGradient(p) {
    if (!this.map.getLayer("route-line") || !this.routeColor) return;
    const c = this.routeColor;
    const reveal = this._revealProgress(performance.now());
    if (reveal < 1) {
      // draw-on: solid up to the pen, transparent after
      const r = clamp(reveal, 0.0001, 0.9989);
      const clear = "rgba(0,0,0,0)";
      this.map.setPaintProperty("route-line", "line-gradient", ["interpolate", ["linear"], ["line-progress"], 0, c, r, "#ffffff", r + 0.001, clear, 1, clear]);
      this.map.setPaintProperty("route-glow", "line-gradient", ["interpolate", ["linear"], ["line-progress"], 0, this.routeGlow, r, this.routeGlow, r + 0.001, clear, 1, clear]);
      return;
    }
    if (this._wall) {
      this.set("route-wall", this._wall);
      this._wall = null;
      this.map.setPaintProperty("route-glow", "line-gradient", ["interpolate", ["linear"], ["line-progress"], 0, this.routeGlow, 1, this.routeGlow]);
    }
    let g;
    if (p < 0 || REDUCED_MOTION) {
      // idle shimmer handled by loop; static fallback
      g = ["interpolate", ["linear"], ["line-progress"], 0, c, 1, c];
    } else {
      const a = clamp(p - 0.12, 0.0001, 0.9997);
      const b = clamp(p, a + 0.0001, 0.9998);
      const e = clamp(p + 0.015, b + 0.0001, 0.9999);
      g = ["interpolate", ["linear"], ["line-progress"], 0, c, a, c, b, "#ffffff", e, c, 1, c];
    }
    this.map.setPaintProperty("route-line", "line-gradient", g);
  }

  setLiveRoute(live) {
    if (!live?.segments) return this.set("route-live", EMPTY);
    this.set("route-live", fc(live.segments.map((s) => line(s.coordinates, { color: LEVEL_META[s.level]?.color || "#22c55e" }))));
  }

  /**
   * Drive a single responding vehicle along a route with simple physics:
   * accelerates, slows for corners, brakes to a stop at the destination.
   * durationMs is the target trip time (time-compressed for the demo).
   */
  startVehicle(coords, profile, durationMs, onDone) {
    this.stopVehicle();
    if (!coords || coords.length < 2) return;
    const type = profile?.model || serviceModel(profile?.key);
    const emergency = type === "police" || type === "ambulance" || type === "fire";
    const m = measure(smoothPath(coords, turnRadius(type)));
    if (m.length < 5) return;
    const spec = VEHICLE_TYPES[type];
    const cruise = m.length / Math.max(4, (durationMs / 1000) * 0.82); // m/s of sim distance
    this.vlayer?.add("drive", type, {
      lngLat: m.coords[0],
      bearing: bearing(m.coords[0], m.coords[1]),
      flashing: emergency,
      glow: !emergency ? null : type === "police" ? [0xff2030, 0x2a6bff] : type === "ambulance" ? [0xff2030, 0xffffff] : [0xff2030, 0xffb020],
    });
    this.vehicle = {
      m,
      turns: cornerAngles(m),
      profile,
      type,
      spec,
      cruise,
      accel: cruise / 2.2,
      decel: cruise / 1.6,
      d: 0,
      v: 0,
      heading: bearing(m.coords[0], m.coords[1]),
      camBearing: null,
      emergency,
      onDone,
      done: false,
      doneAt: 0,
    };
  }

  stopVehicle() {
    this.vlayer?.remove("drive");
    this.vehicle = null;
    this.set("vehicle", EMPTY);
    this.set("vehicle-beam", EMPTY);
    this.set("vehicle-trail", EMPTY);
    if (this.chase) this.setChase(false, true);
  }

  _driveStep(v, dt) {
    const { cum } = v.m;
    let allowed = v.cruise;
    // look ahead for corners within braking range
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= v.d) lo = mid;
      else hi = mid;
    }
    const look = v.cruise * 2.5;
    for (let i = hi; i < cum.length - 1 && cum[i] - v.d < look; i++) {
      const ang = v.turns[i];
      if (ang > 20) {
        const vc = v.cruise * clamp(1 - ang / 130, 0.28, 1);
        allowed = Math.min(allowed, Math.sqrt(vc * vc + 2 * v.decel * 0.6 * Math.max(0, cum[i] - v.d)));
      }
    }
    allowed = Math.min(allowed, Math.sqrt(2 * v.decel * 0.55 * Math.max(0, v.m.length - v.d - 0.5)));
    const dv = allowed - v.v;
    v.v = Math.max(0, v.v + (dv > 0 ? Math.min(dv, v.accel * dt) : Math.max(dv, -v.decel * dt)));
    v.d = Math.min(v.m.length, v.d + v.v * dt);
    if (v.m.length - v.d < 1 || (v.m.length - v.d < 4 && v.v < 0.5)) v.d = v.m.length;
  }

  // ---------------------------------------------------------------- per-frame
  _scale() {
    return clamp(2 ** (16.8 - this.map.getZoom()), 1.5, 9);
  }

  _loop(now) {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this._loop);
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.frame++;
    if (!this.ready) return;
    const m = this.map;

    // keyboard flight
    if (this.keys.size) {
      const k = this.keys;
      const px = 650 * dt;
      const dx = (k.has("d") ? px : 0) - (k.has("a") ? px : 0);
      const dy = (k.has("s") ? px : 0) - (k.has("w") ? px : 0);
      if (dx || dy) m.panBy([dx, dy], { duration: 0 });
      if (k.has("q")) m.setBearing(m.getBearing() - 70 * dt);
      if (k.has("e")) m.setBearing(m.getBearing() + 70 * dt);
      if (k.has("r")) m.setPitch(clamp(m.getPitch() + 40 * dt, 0, 82));
      if (k.has("f")) m.setPitch(clamp(m.getPitch() - 40 * dt, 0, 82));
      if (k.has("z")) m.setZoom(m.getZoom() + 1.3 * dt);
      if (k.has("x")) m.setZoom(m.getZoom() - 1.3 * dt);
    }

    if (this.orbit && !m.isMoving()) m.setBearing(m.getBearing() + 5 * dt);

    const s = this._scale();

    // ambient traffic (~30 fps)
    if (this.opts.cars && this.opts.traffic && this.cars.length && this.frame % 2 === 0) {
      const b = m.getBounds();
      const pad = 0.01;
      const feats = [];
      for (const car of this.cars) {
        const lvl = this._levelAt(car.lane, car.d);
        car.d += LEVEL_SPEED[lvl] * car.jitter * TIME_SCALE * dt * 2;
        if (car.d > car.lane.m.length) car.d -= car.lane.m.length;
        const { pos, heading } = along(car.lane.m, car.d);
        if (pos[0] < b.getWest() - pad || pos[0] > b.getEast() + pad || pos[1] < b.getSouth() - pad || pos[1] > b.getNorth() + pad) continue;
        const L = 4.4 * s;
        const W = 1.9 * s;
        const fy = -2.6 * s;
        feats.push(poly([orientedRect(pos, heading, L, W, 0, fy)], { color: CAR_COLORS[lvl], base: 0.2 * s, height: 1.2 * s }));
        feats.push(poly([orientedRect(pos, heading, L * 0.5, W * 0.86, -0.08 * L, fy)], { color: this.theme === "night" ? "#0b0c0f" : "#3a3c40", base: 1.2 * s, height: 1.75 * s }));
      }
      this.set("traffic-cars", fc(feats));
    } else if ((!this.opts.cars || !this.opts.traffic) && this.data["traffic-cars"]?.features?.length) {
      this.set("traffic-cars", EMPTY);
    }

    // incident beacon
    if (this.incident && this.frame % 2 === 0) {
      const { coords, color, t0 } = this.incident;
      const t = (now - t0) / 1000;
      const pulse = 0.5 + 0.5 * Math.sin(t * 4);
      this.set(
        "incident",
        fc([
          poly([circle(coords, 14 + pulse * 4, 32)], { color, base: 0, height: 520 }),
          poly([circle(coords, 5, 16)], { color: "#ffffff", base: 0, height: 560 }),
          poly([circle(coords, 30 + pulse * 6, 32)], { color, base: 0, height: 8 + pulse * 6 }),
        ])
      );
      const rings = [];
      for (let i = 0; i < 3; i++) {
        const k = ((t / 1.8 + i / 3) % 1 + 1) % 1;
        const r = 30 + k * 300;
        rings.push(poly(ring(coords, r, r + 6 + k * 10, 64), { color, opacity: (1 - k) * 0.7 }));
      }
      this.set("incident-rings", fc(rings));
    }

    // keep the searchable area index topped up from whatever tiles are loaded (cheap, every few seconds)
    if (!this._harvestAt || now - this._harvestAt > 3000) {
      this._harvestAt = now;
      harvestAreas(m);
    }

    // simulation fleet + algorithm replay
    this.sim?.tick(dt, now);
    this.algo?.tick(dt, now);
    const pr = this.algo?.pathReveal(now);
    if (pr != null && (pr < 1 || !this._algoPathDone)) {
      this._algoPathDone = pr >= 1;
      const r = clamp(pr, 0.0001, 0.9989);
      const clear = "rgba(0,0,0,0)";
      this.map.setPaintProperty(
        "algo-path",
        "line-gradient",
        pr >= 1 ? ["interpolate", ["linear"], ["line-progress"], 0, "#c8ff2e", 1, "#c8ff2e"] : ["interpolate", ["linear"], ["line-progress"], 0, "#c8ff2e", r, "#ffffff", r + 0.001, clear, 1, clear]
      );
    } else if (pr == null) this._algoPathDone = false;

    // route draw-on, then comet (when no vehicle is driving it)
    if (this.routeM && !this.vehicle && this._revealProgress(now) < 1) {
      this._setRouteGradient(-1);
    } else if (this.routeM && !this.vehicle && this.frame % 3 === 0) {
      const p = ((now / 2600) % 1.15) - 0.05;
      this._setRouteGradient(p < 0 || p > 1 ? -1 : p);
    }

    // responding vehicle
    const v = this.vehicle;
    if (v) {
      // own wall clock so the trip time holds even when frames are slow
      const vdt = v.last == null ? 0 : Math.min(0.5, (now - v.last) / 1000);
      v.last = now;
      if (!v.done) {
        const n = Math.max(1, Math.ceil(vdt / 0.01));
        for (let k = 0; k < n; k++) this._driveStep(v, vdt / n);
      }
      const raw = v.d / v.m.length;
      const look = Math.max(2.5, v.cruise * 0.12);
      const ahead = along(v.m, Math.min(v.m.length, v.d + look)).pos;
      const behind = along(v.m, Math.max(0, v.d - look)).pos;
      const pos = along(v.m, v.d).pos;
      if (ahead[0] !== behind[0] || ahead[1] !== behind[1]) v.heading = lerpAngle(v.heading, bearing(behind, ahead), clamp(vdt * 8, 0, 1));
      const H = v.heading;
      this.vlayer?.update("drive", { lngLat: pos, bearing: H, flashing: v.emergency && !v.done });
      if (!v.wallCleared) {
        // the glowing route curtain would hide the vehicle while it drives
        this.set("route-wall", EMPTY);
        v.wallCleared = true;
      }

      if (this.frame % 2 === 0) this.set("vehicle-trail", fc([line(sliceLine(v.m, Math.max(0, v.d - 900), v.d))]));
      if (this.routeM) this._setRouteGradient(clamp(raw, 0, 1));
      this.routeProgress = raw;
      if (this.frame % 4 === 0 || raw >= 1) this.cb.onVehicle?.(raw);

      if (this.chase && !m.isMoving()) {
        // smoothed chase cam: follow position, ease bearing toward heading
        v.camBearing = v.camBearing == null ? m.getBearing() : v.camBearing;
        v.camBearing = lerpAngle(v.camBearing, H, clamp(vdt * 1.6, 0, 1));
        m.jumpTo({ center: pos, bearing: v.camBearing, pitch: Math.max(m.getPitch(), 62), zoom: clamp(m.getZoom(), 18.1, 19.5) });
      }
      if (raw >= 1 && !v.done) {
        v.done = true;
        v.doneAt = now;
        v.onDone?.();
      }
      if (v.done && this.chase && now - v.doneAt > 1500) this.setChase(false, true);
    }
  }
}

export { THEMES };
