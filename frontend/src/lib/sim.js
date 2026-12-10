// FleetSim — multi-vehicle traffic simulation on real engine routes.
//
// Three independent clocks/speeds (never mixed):
//   * vehicle speed     — each vehicle's target speed in km/h (what the speedometer shows)
//   * playback speed    — how fast simulation time runs vs. wall time (0.25x … 8x)
//   * simulation time   — the clock the physics integrates over
//
// Vehicles are MapLibre Markers (map-aligned SVG silhouettes) moved every animation frame.
// React only receives a throttled snapshot (≈5 Hz) so the UI never re-renders per frame.
import * as maplibregl from "maplibre-gl";
import { measure, along, bearing, lerpAngle, clamp, fc, EMPTY, sliceLine } from "./geo";
import { VEHICLE_TYPES, vehicleSVG } from "./vehicles";
import { smoothPath } from "./smooth";

const KMH = 1 / 3.6;
const TURN_LOOKAHEAD_M = 160;
const HEADING_LOOKAHEAD_M = 3;
const FIXED_DT = 1 / 120; // physics sub-step (s of simulation time)

// SVG viewBox geometry per silhouette family: [viewBoxWidth, viewBoxHeight, bodyLengthUnits]
const BOX = {
  car: [26, 56, 50],
  bus: [32, 126, 119],
  truck: [31, 96, 89.5],
  motorcycle: [15, 26, 22],
};
export const boxFor = (type) => BOX[type === "bus" || type === "truck" || type === "motorcycle" ? type : "car"];

let nextId = 1;

/** Turning radius (m) used to round each vehicle type's path through junctions. */
export const turnRadius = (type) => (type === "bus" || type === "truck" || type === "fire" ? 14 : type === "motorcycle" ? 6 : 9);

/**
 * Corner severity per vertex for a smoothed path: the total heading change within ±win metres,
 * so an arc spread over many small vertices still reads as one 90° corner.
 */
export function cornerAngles(m, win = 14) {
  const raw = turnAngles(m);
  const { cum } = m;
  const n = cum.length;
  const out = new Float32Array(n);
  let lo = 0;
  let hi = 0;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    while (hi < n && cum[hi] - cum[i] <= win) sum += raw[hi++];
    while (cum[i] - cum[lo] > win) sum -= raw[lo++];
    out[i] = Math.min(180, sum);
  }
  return out;
}

/** Turn angle (deg, 0..180) at every interior vertex of a measured line. */
export function turnAngles(m) {
  const { coords } = m;
  const out = new Float32Array(coords.length);
  for (let i = 1; i < coords.length - 1; i++) {
    const a = bearing(coords[i - 1], coords[i]);
    const b = bearing(coords[i], coords[i + 1]);
    out[i] = Math.abs(((b - a + 540) % 360) - 180);
  }
  return out;
}

export class FleetSim {
  constructor(map, { onSnapshot, onSelect, layer } = {}) {
    this.map = map;
    this.layer = layer; // VehicleLayer (three.js models)
    this.onSnapshot = onSnapshot;
    this.onSelect = onSelect;
    this.vehicles = [];
    this.playing = true;
    this.playback = 1;
    this.simTime = 0;
    this.completed = 0;
    this.loop = true;
    this.showVehicles = true;
    this.showRoutes = true;
    this.selectedId = null;
    this.follow = false;
    this.acc = 0;
    this.lastSnap = 0;
    this.reducedMotion = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    this._onZoom = () => this._applyScale();
    map.on("zoom", this._onZoom);
    this._applyScale();
  }

  destroy() {
    this.map.off("zoom", this._onZoom);
    this.vehicles.forEach((v) => {
      v.marker.remove();
      this.layer?.remove(`sim-${v.id}`);
    });
    this.vehicles = [];
  }

  // ------------------------------------------------------------------ vehicles
  /** coords: [[lon,lat],...] from the engine. meta: { type, kmh, from, to, routeKm, routeMin } */
  add(coords, meta = {}) {
    if (!coords || coords.length < 2) return null;
    const type = VEHICLE_TYPES[meta.type] ? meta.type : "sedan";
    const spec = VEHICLE_TYPES[type];
    const m = measure(smoothPath(coords, turnRadius(type)));
    if (m.length < 5) return null;
    const id = nextId++;

    const el = document.createElement("div");
    el.className = this.layer ? "veh veh--hit" : "veh";
    el.dataset.type = type;
    const inner = document.createElement("div");
    inner.className = "veh__body";
    inner.innerHTML = vehicleSVG(type, meta.color);
    el.appendChild(inner);
    el.addEventListener("click", (e) => {
      e.stopPropagation();
      this.select(id);
    });

    const marker = new maplibregl.Marker({ element: el, rotationAlignment: "map", pitchAlignment: "map" })
      .setLngLat(coords[0])
      .addTo(this.map);

    const v = {
      id,
      type,
      spec,
      m,
      turns: cornerAngles(m),
      d: 0,
      v: 0, // m/s
      targetKmh: meta.kmh ?? spec.defaultKmh,
      heading: bearing(coords[0], coords[1]),
      paused: false,
      done: false,
      trips: 0,
      odometer: 0,
      from: meta.from || "Start",
      to: meta.to || "Destination",
      routeKm: meta.routeKm ?? m.length / 1000,
      engineMin: meta.routeMin ?? null,
      el,
      inner,
      marker,
    };
    this._size(v);
    this.layer?.add(`sim-${id}`, type, {
      lngLat: m.coords[0],
      bearing: v.heading,
      flashing: type === "police" || type === "ambulance" || type === "fire",
      glow: type === "police" ? [0xff2030, 0x2a6bff] : type === "ambulance" ? [0xff2030, 0xffffff] : type === "fire" ? [0xff2030, 0xffb020] : null,
    });
    this.vehicles.push(v);
    this._drawRoutes();
    this._emit(true);
    return id;
  }

  remove(id) {
    const i = this.vehicles.findIndex((v) => v.id === id);
    if (i < 0) return;
    this.vehicles[i].marker.remove();
    this.layer?.remove(`sim-${id}`);
    this.vehicles.splice(i, 1);
    if (this.selectedId === id) this.select(null);
    this._drawRoutes();
    this._emit(true);
  }

  clear() {
    this.vehicles.forEach((v) => {
      v.marker.remove();
      this.layer?.remove(`sim-${v.id}`);
    });
    this.vehicles = [];
    this.simTime = 0;
    this.completed = 0;
    this.select(null);
    this._drawRoutes();
    this._emit(true);
  }

  restart() {
    for (const v of this.vehicles) {
      v.d = 0;
      v.v = 0;
      v.done = false;
      v.trips = 0;
      v.odometer = 0;
      v.heading = bearing(v.m.coords[0], v.m.coords[1]);
      this._place(v);
    }
    this.simTime = 0;
    this.completed = 0;
    this._drawRoutes();
    this._emit(true);
  }

  // ------------------------------------------------------------------ controls
  setPlaying(p) {
    this.playing = p;
    this._emit(true);
  }
  setPlayback(x) {
    this.playback = x;
    this._emit(true);
  }
  setGlobalSpeed(kmh) {
    this.vehicles.forEach((v) => (v.targetKmh = kmh));
    this._emit(true);
  }
  setVehicleSpeed(id, kmh) {
    const v = this.get(id);
    if (v) v.targetKmh = kmh;
    this._emit(true);
  }
  toggleVehiclePause(id) {
    const v = this.get(id);
    if (v) v.paused = !v.paused;
    this._emit(true);
  }
  setLoop(on) {
    this.loop = on;
    this._emit(true);
  }
  setShowVehicles(on) {
    this.showVehicles = on;
    this.vehicles.forEach((v) => {
      v.el.style.display = on ? "" : "none";
      this.layer?.update(`sim-${v.id}`, { visible: on });
    });
  }
  setShowRoutes(on) {
    this.showRoutes = on;
    this._drawRoutes();
  }
  select(id) {
    this.selectedId = id;
    this.vehicles.forEach((v) => {
      v.el.classList.toggle("is-selected", v.id === id);
      this.layer?.update(`sim-${v.id}`, { selected: v.id === id });
    });
    if (id == null) this.follow = false;
    this._drawRoutes();
    this.onSelect?.(id);
    this._emit(true);
  }
  setFollow(on) {
    this.follow = on && this.selectedId != null;
    const v = this.get(this.selectedId);
    if (this.follow && v) this.map.easeTo({ center: v.marker.getLngLat(), zoom: Math.max(this.map.getZoom(), 16), duration: 700 });
    this._emit(true);
  }
  get(id) {
    return this.vehicles.find((v) => v.id === id);
  }

  // ------------------------------------------------------------------ per frame
  /** Called by the scene's rAF loop with real elapsed seconds. */
  tick(dtReal, now) {
    if (!this.vehicles.length) return;
    if (this.playing) {
      this.acc += Math.min(dtReal, 0.1) * this.playback;
      let steps = 0;
      while (this.acc >= FIXED_DT && steps < 2000) {
        this._step(FIXED_DT);
        this.acc -= FIXED_DT;
        this.simTime += FIXED_DT;
        steps++;
      }
    }
    for (const v of this.vehicles) this._place(v);

    const sel = this.follow ? this.get(this.selectedId) : null;
    if (sel && !this.map.isMoving()) this.map.jumpTo({ center: sel.marker.getLngLat() });

    if (now - this.lastSnap > 200) {
      this.lastSnap = now;
      if (this.selectedId != null) this._drawSelectedProgress();
      this._emit(false);
    }
  }

  _step(dt) {
    for (const v of this.vehicles) {
      if (v.done || v.paused) {
        v.v = Math.max(0, v.v - v.spec.decel * dt);
        if (v.paused && v.v > 0) this._advance(v, v.v * dt);
        continue;
      }
      const target = v.targetKmh * KMH;
      const remaining = v.m.length - v.d;

      // corner speed: slow for sharp turns within braking range
      let allowed = target;
      const { cum } = v.m;
      let i = this._vertexAhead(v);
      while (i < cum.length - 1 && cum[i] - v.d < TURN_LOOKAHEAD_M) {
        const ang = v.turns[i];
        if (ang > 18) {
          const vCorner = Math.max(4.2, target * clamp(1 - ang / 140, 0.22, 1)); // ≥ 15 km/h
          const dist = Math.max(0, cum[i] - v.d);
          allowed = Math.min(allowed, Math.sqrt(vCorner * vCorner + 2 * v.spec.decel * 0.6 * dist));
        }
        i++;
      }
      // arrive: smooth stop at the destination
      allowed = Math.min(allowed, Math.sqrt(2 * v.spec.decel * 0.55 * Math.max(0, remaining - 1)));

      const dv = allowed - v.v;
      v.v += dv > 0 ? Math.min(dv, v.spec.accel * dt) : Math.max(dv, -v.spec.decel * dt);
      v.v = Math.max(0, v.v);
      this._advance(v, v.v * dt);

      if (v.m.length - v.d < 0.6 && v.v < 0.6) {
        v.done = true;
        v.v = 0;
        v.trips++;
        this.completed++;
        if (this.loop) this._turnAround(v);
      }
    }
  }

  _advance(v, ds) {
    v.d = Math.min(v.m.length, v.d + ds);
    v.odometer += ds;
  }

  _turnAround(v) {
    const back = v.m.coords.slice().reverse();
    v.m = measure(back);
    v.turns = cornerAngles(v.m);
    v.d = 0;
    v.done = false;
    [v.from, v.to] = [v.to, v.from];
    this._drawRoutes();
  }

  _vertexAhead(v) {
    const { cum } = v.m;
    let lo = 0;
    let hi = cum.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (cum[mid] <= v.d) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  _place(v) {
    const p = along(v.m, v.d).pos;
    const ahead = along(v.m, Math.min(v.m.length, v.d + HEADING_LOOKAHEAD_M)).pos;
    const behind = along(v.m, Math.max(0, v.d - HEADING_LOOKAHEAD_M)).pos;
    if (ahead[0] !== behind[0] || ahead[1] !== behind[1]) {
      const target = bearing(behind, ahead);
      v.heading = this.reducedMotion ? target : lerpAngle(v.heading, target, 0.35);
    }
    v.marker.setLngLat(p);
    v.marker.setRotation(v.heading);
    this.layer?.update(`sim-${v.id}`, { lngLat: p, bearing: v.heading });
  }

  // ------------------------------------------------------------------ visuals
  _pxPerMeter() {
    const z = this.map.getZoom();
    const lat = this.map.getCenter().lat;
    const real = (512 * 2 ** z) / (40075016.7 * Math.cos((lat * Math.PI) / 180));
    // with 3D models the click target matches the model's on-screen size
    if (this.layer) return real * this.layer._exaggeration();
    return clamp(real * 2.2, 5.2, 70);
  }

  _size(v) {
    const [vw, vh, body] = boxFor(v.type);
    // small vehicles (motorcycles) keep a readable minimum on screen
    const ppm = Math.max(this._pxPerMeter(), (this.layer ? 22 : 15) / v.spec.length);
    const unit = (v.spec.length / body) * ppm;
    v.inner.style.width = `${vw * unit}px`;
    v.inner.style.height = `${vh * unit}px`;
  }

  _applyScale() {
    this.vehicles?.forEach((v) => this._size(v));
  }

  _drawRoutes() {
    const src = this.map.getSource("sim-routes");
    if (!src) return;
    if (!this.showRoutes) {
      src.setData(EMPTY);
      this.map.getSource("sim-progress")?.setData(EMPTY);
      return;
    }
    src.setData(
      fc(
        this.vehicles.map((v) => ({
          type: "Feature",
          properties: { color: v.spec.color, sel: v.id === this.selectedId },
          geometry: { type: "LineString", coordinates: v.m.coords },
        }))
      )
    );
    this._drawSelectedProgress();
  }

  _drawSelectedProgress() {
    const src = this.map.getSource("sim-progress");
    if (!src) return;
    const v = this.get(this.selectedId);
    if (!v || !this.showRoutes || v.d < 1) return src.setData(EMPTY);
    src.setData(fc([{ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: sliceLine(v.m, 0, v.d) } }]));
  }

  // ------------------------------------------------------------------ React snapshot
  _emit(force) {
    if (!this.onSnapshot) return;
    const vs = this.vehicles.map((v) => {
      const remaining = Math.max(0, v.m.length - v.d);
      const cruise = Math.max(1, v.targetKmh * KMH);
      return {
        id: v.id,
        type: v.type,
        label: v.spec.label,
        color: v.spec.color,
        kmh: v.v / KMH,
        targetKmh: v.targetKmh,
        paused: v.paused,
        done: v.done,
        progress: v.m.length ? v.d / v.m.length : 0,
        travelledKm: v.odometer / 1000,
        remainingKm: remaining / 1000,
        routeKm: v.m.length / 1000,
        etaS: v.done ? 0 : remaining / cruise,
        trips: v.trips,
        from: v.from,
        to: v.to,
      };
    });
    const moving = vs.filter((v) => !v.paused && !v.done && v.kmh > 0.5);
    this.onSnapshot({
      force,
      playing: this.playing,
      playback: this.playback,
      loop: this.loop,
      simTime: this.simTime,
      completed: this.completed,
      selectedId: this.selectedId,
      follow: this.follow,
      vehicles: vs,
      stats: {
        total: vs.length,
        active: moving.length,
        avgKmh: moving.length ? moving.reduce((s, v) => s + v.kmh, 0) / moving.length : 0,
        routeKm: vs.reduce((s, v) => s + v.routeKm, 0),
        travelledKm: vs.reduce((s, v) => s + v.travelledKm, 0),
        progress: vs.length ? vs.reduce((s, v) => s + v.progress, 0) / vs.length : 0,
      },
    });
  }
}
