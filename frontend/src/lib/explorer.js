// AlgoExplorer — replays the C++ engine's REAL exploration trace (from GET /explore).
// Every dot that appears is a node the algorithm actually discovered / settled, in order.
//
//   discover event -> node enters the frontier (amber)
//   expand event   -> node leaves the frontier and becomes visited (violet→cyan by order)
//
// Updates go through GeoJSON diffs (updateData) so long traces stay smooth; large seeks rebuild.
import { fc, EMPTY } from "./geo";

const REBUILD_THRESHOLD = 4000;

export class AlgoExplorer {
  constructor(map, { onState } = {}) {
    this.map = map;
    this.onState = onState;
    this.data = null;
    this.step = 0;
    this.playing = false;
    this.rate = 400; // events per second
    this.acc = 0;
    this.lastEmit = 0;
    this.pathShown = false;
  }

  load(data) {
    this.data = data;
    const n = data.events.length;
    const nodes = data.coords.length / 2;
    // order of expansion per node → colour ramp; prefix counts for stats at any step
    this.visitOrder = new Int32Array(nodes).fill(-1);
    this.visitedAt = new Int32Array(n + 1);
    this.frontierAt = new Int32Array(n + 1);
    this.expandIdx = [];
    let visited = 0;
    let frontier = 0;
    for (let i = 0; i < n; i++) {
      const e = data.events[i];
      const node = e >> 1;
      if (e & 1) {
        visited++;
        frontier = Math.max(0, frontier - 1);
        if (this.visitOrder[node] < 0) this.visitOrder[node] = visited;
        this.expandIdx.push(i);
      } else frontier++;
      this.visitedAt[i + 1] = visited;
      this.frontierAt[i + 1] = frontier;
    }
    this.totalVisited = visited;
    this.step = 0;
    this.acc = 0;
    this.pathShown = false;
    this._rebuild();
    this._setEndpoints();
    this.map.getSource("algo-path")?.setData(EMPTY);
    this._emit(true);
  }

  clear() {
    this.data = null;
    this.playing = false;
    for (const s of ["algo-visited", "algo-frontier", "algo-current", "algo-path", "algo-endpoints"]) this.map.getSource(s)?.setData(EMPTY);
    this._emit(true);
  }

  get total() {
    return this.data ? this.data.events.length : 0;
  }

  // ---------------------------------------------------------------- controls
  play() {
    if (!this.data) return;
    if (this.step >= this.total) this.seek(0);
    this.playing = true;
    this._emit(true);
  }
  pause() {
    this.playing = false;
    this._emit(true);
  }
  setRate(r) {
    this.rate = r;
    this._emit(true);
  }
  reset() {
    this.playing = false;
    this.seek(0);
  }
  /** Jump to the next / previous expansion (one "real" algorithm step). */
  next() {
    this.playing = false;
    const i = this.expandIdx.find((x) => x >= this.step);
    this.seek(i == null ? this.total : i + 1);
  }
  prev() {
    this.playing = false;
    let target = 0;
    for (let k = this.expandIdx.length - 1; k >= 0; k--) {
      if (this.expandIdx[k] < this.step - 1) {
        target = this.expandIdx[k] + 1;
        break;
      }
    }
    this.seek(target);
  }
  finish() {
    this.playing = false;
    this.seek(this.total);
  }

  seek(target) {
    if (!this.data) return;
    target = Math.max(0, Math.min(this.total, Math.round(target)));
    if (target === this.step) return this._emit(true);
    if (Math.abs(target - this.step) > REBUILD_THRESHOLD) {
      this.step = target;
      this._rebuild();
    } else if (target > this.step) {
      this._forward(target);
    } else {
      this._backward(target);
    }
    this._syncPath();
    this._emit(true);
  }

  tick(dt, now) {
    if (!this.playing || !this.data) return;
    this.acc += dt * this.rate;
    const n = Math.floor(this.acc);
    if (n <= 0) return;
    this.acc -= n;
    const target = Math.min(this.total, this.step + n);
    if (target - this.step > REBUILD_THRESHOLD) {
      this.step = target;
      this._rebuild();
    } else this._forward(target);
    if (this.step >= this.total) {
      this.playing = false;
      this._syncPath();
      this._emit(true);
    } else if (now - this.lastEmit > 120) this._emit(false);
  }

  // ---------------------------------------------------------------- rendering
  _coord(node) {
    const c = this.data.coords;
    return [c[node * 2], c[node * 2 + 1]];
  }

  _visitedFeature(node) {
    return {
      type: "Feature",
      id: node,
      properties: { k: this.visitOrder[node] / Math.max(1, this.totalVisited) },
      geometry: { type: "Point", coordinates: this._coord(node) },
    };
  }

  _frontierFeature(node) {
    return { type: "Feature", id: node, properties: {}, geometry: { type: "Point", coordinates: this._coord(node) } };
  }

  _rebuild() {
    const ev = this.data.events;
    const visited = new Set();
    const frontier = new Set();
    for (let i = 0; i < this.step; i++) {
      const node = ev[i] >> 1;
      if (ev[i] & 1) {
        frontier.delete(node);
        visited.add(node);
      } else if (!visited.has(node)) frontier.add(node);
    }
    this.visited = visited;
    this.frontier = frontier;
    this.map.getSource("algo-visited")?.setData(fc([...visited].map((n) => this._visitedFeature(n))));
    this.map.getSource("algo-frontier")?.setData(fc([...frontier].map((n) => this._frontierFeature(n))));
    this._setCurrent();
  }

  _forward(target) {
    const ev = this.data.events;
    const addV = [];
    const addF = [];
    const remF = [];
    for (let i = this.step; i < target; i++) {
      const node = ev[i] >> 1;
      if (ev[i] & 1) {
        if (this.frontier.delete(node)) remF.push(node);
        if (!this.visited.has(node)) {
          this.visited.add(node);
          addV.push(this._visitedFeature(node));
        }
      } else if (!this.visited.has(node) && !this.frontier.has(node)) {
        this.frontier.add(node);
        addF.push(this._frontierFeature(node));
      }
    }
    this.step = target;
    this._diff("algo-visited", { add: addV });
    // a node can be added and removed within one batch; apply removals after adds
    const addedNow = new Set(addF.map((f) => f.id));
    this._diff("algo-frontier", { add: addF.filter((f) => this.frontier.has(f.id)), remove: remF.filter((n) => !addedNow.has(n)) });
    this._setCurrent();
  }

  _backward(target) {
    const ev = this.data.events;
    const remV = [];
    const addF = [];
    const remF = [];
    for (let i = this.step - 1; i >= target; i--) {
      const node = ev[i] >> 1;
      if (ev[i] & 1) {
        if (this.visited.delete(node)) {
          remV.push(node);
          this.frontier.add(node);
          addF.push(this._frontierFeature(node));
        }
      } else if (this.frontier.delete(node)) {
        remF.push(node);
      }
    }
    this.step = target;
    this._diff("algo-visited", { remove: remV });
    const stillF = addF.filter((f) => this.frontier.has(f.id));
    const gone = new Set(remF);
    this._diff("algo-frontier", { add: stillF.filter((f) => !gone.has(f.id)), remove: remF });
    this._setCurrent();
  }

  _diff(id, d) {
    const src = this.map.getSource(id);
    if (!src || ((!d.add || !d.add.length) && (!d.remove || !d.remove.length))) return;
    if (src.updateData) src.updateData(d);
  }

  _setCurrent() {
    const src = this.map.getSource("algo-current");
    if (!src) return;
    if (this.step === 0 || this.step > this.total) return src.setData(EMPTY);
    // last expanded node up to this step
    const ev = this.data.events;
    for (let i = this.step - 1; i >= 0; i--) {
      if (ev[i] & 1) return src.setData(fc([{ type: "Feature", properties: {}, geometry: { type: "Point", coordinates: this._coord(ev[i] >> 1) } }]));
    }
    src.setData(EMPTY);
  }

  _setEndpoints() {
    const d = this.data;
    this.map.getSource("algo-endpoints")?.setData(
      fc([
        { type: "Feature", properties: { kind: "start" }, geometry: { type: "Point", coordinates: [d.start.lon, d.start.lat] } },
        { type: "Feature", properties: { kind: "end" }, geometry: { type: "Point", coordinates: [d.end.lon, d.end.lat] } },
      ])
    );
  }

  _syncPath() {
    const done = this.step >= this.total && this.data?.found;
    if (done === this.pathShown) return;
    this.pathShown = done;
    this.pathT0 = performance.now();
    this.map.getSource("algo-path")?.setData(done ? fc([{ type: "Feature", properties: {}, geometry: this.data.path }]) : EMPTY);
  }

  /** Path draw-on animation progress (0..1), driven by the scene loop. */
  pathReveal(now) {
    if (!this.pathShown) return null;
    return Math.min(1, (now - this.pathT0) / 1100);
  }

  // ---------------------------------------------------------------- React snapshot
  _emit(force) {
    this.lastEmit = performance.now();
    if (!this.onState) return;
    const s = this.step;
    this.onState({
      force,
      loaded: !!this.data,
      playing: this.playing,
      rate: this.rate,
      step: s,
      total: this.total,
      visited: this.data ? this.visitedAt[s] : 0,
      frontier: this.data ? this.frontier?.size ?? this.frontierAt[s] : 0,
      totalVisited: this.totalVisited || 0,
      done: this.data ? s >= this.total : false,
    });
  }
}
