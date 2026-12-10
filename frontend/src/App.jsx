import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import "maplibre-gl/dist/maplibre-gl.css";
import "./App.css";

import { SceneController } from "./lib/scene";
import { api } from "./lib/api";
import { UNITS, SERVICE_PROFILES, LANDMARKS } from "./data/places";
import { bounds as lineBounds, haversine, offset } from "./lib/geo";
import { reverseLabel, CATALOG } from "./lib/geocode";
import { VEHICLE_TYPES } from "./lib/vehicles";

import TopBar from "./components/TopBar";
import { ExplorePanel, RoutePanel, DispatchPanel } from "./components/ModePanels";
import { ALGO_LABEL } from "./data/algos";
import AlgoPanel from "./components/AlgoPanel";
import { SimPanel, SimDashboard, VehicleCard } from "./components/Sim";
import Icon from "./components/Icon";
import PinEditor from "./components/PinEditor";
import GlobalSearch from "./components/GlobalSearch";
import { savedPlaces } from "./lib/saved";
import { useSavedPlaces } from "./lib/useSaved";
import TrafficPanel from "./components/TrafficPanel";
import BuildingCard from "./components/BuildingCard";
import { CameraDock, Readout, Minimap, BootScreen, KeyHelp, Toasts } from "./components/Hud";

const DEFAULT_OPTS = { terrain: true, labels: true, buildings: true, traffic: true, cars: true, googleTiles: false };
const TRAFFIC_REFRESH_MS = 180_000;
const ROUTE_PAD = (rightOpen) => ({ top: 110, bottom: 170, left: 400, right: rightOpen ? 430 : 110 });
const FLEET_MIX = [
  ["sedan", 0.32],
  ["suv", 0.18],
  ["taxi", 0.18],
  ["motorcycle", 0.14],
  ["bus", 0.09],
  ["truck", 0.09],
];
const pickType = () => {
  let r = Math.random();
  for (const [t, w] of FLEET_MIX) if ((r -= w) <= 0) return t;
  return "sedan";
};

export default function App() {
  const mapDiv = useRef(null);
  const sceneRef = useRef(null);
  const [sceneObj, setSceneObj] = useState(null);

  // ---------------------------------------------------------------- world state
  const [theme, setTheme] = useState("night");
  const [opts, setOpts] = useState(DEFAULT_OPTS);
  const [mode, setMode] = useState("explore");
  const [ready, setReady] = useState(false);
  const [booted, setBooted] = useState(false);
  const [boot, setBoot] = useState({ engine: "pending", map: "pending", traffic: "pending" });
  const [camera, setCamera] = useState({ zoom: 10.6, pitch: 0, bearing: 0 });
  const [cursor, setCursor] = useState(null);
  const [orbit, setOrbit] = useState(false);
  const [chase, setChase] = useState(false);
  const [hudHidden, setHudHidden] = useState(false);
  const [showKeys, setShowKeys] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [engineInfo, setEngineInfo] = useState(null);

  const [panelOpen, setPanelOpen] = useState(true);

  // route + algorithm modes share the same start / destination
  const [points, setPoints] = useState([null, null]);
  const [labels, setLabels] = useState(["", ""]);
  const [picking, setPicking] = useState(null);
  const [algo, setAlgo] = useState("astar");
  const [optimize, setOptimize] = useState("time");
  const [routes, setRoutes] = useState([]);
  const [routeIdx, setRouteIdx] = useState(0);
  const [routeLoading, setRouteLoading] = useState(false);
  const [turns, setTurns] = useState(0);
  const [compare, setCompare] = useState([]);
  const route = routes[routeIdx] || null;

  // algorithm visualiser
  const [viz, setViz] = useState(null);
  const [vizState, setVizState] = useState(null);
  const [vizLoading, setVizLoading] = useState(false);

  // simulation
  const [simSnap, setSimSnap] = useState(null);
  const [newType, setNewType] = useState("sedan");
  const [globalKmh, setGlobalKmh] = useState(50);
  const [spawning, setSpawning] = useState(false);
  const [simPending, setSimPending] = useState(null);
  const [simDisplay, setSimDisplay] = useState({ vehicles: true, routes: true });
  const [dashOpen, setDashOpen] = useState(true);
  const [live, setLive] = useState(null);
  const [liveState, setLiveState] = useState("idle");
  const [showLive, setShowLive] = useState(true);

  // dispatch mode
  const [category, setCategory] = useState("hospital");
  const [visibleTypes, setVisibleTypes] = useState({ hospital: true, fire: true, police: true });
  const [dispatch, setDispatch] = useState(null);
  const [progress, setProgress] = useState(0);

  // explore
  const [building, setBuilding] = useState(null);
  const saved = useSavedPlaces();
  const [pinEditor, setPinEditor] = useState(null);
  const [pinPicking, setPinPicking] = useState(false);
  const [searchResult, setSearchResult] = useState(null);

  // traffic
  const [trafficStatus, setTrafficStatus] = useState(null);
  const [traffic, setTraffic] = useState(null);
  const [trafficLoading, setTrafficLoading] = useState(false);
  const [trafficError, setTrafficError] = useState("");
  const [focusCorridor, setFocusCorridor] = useState(null);
  const [trafficOpen, setTrafficOpen] = useState(true);

  const toast = useCallback((text, kind = "error") => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5200);
  }, []);

  // refs for callbacks that the scene calls
  const modeRef = useRef(mode);
  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);
  const handlers = useRef({});

  // ---------------------------------------------------------------- scene lifecycle
  useEffect(() => {
    const scene = new SceneController(mapDiv.current, {
      theme: "night",
      callbacks: {
        onReady: () => {
          setSceneObj(scene);
          setReady(true);
          setBoot((b) => ({ ...b, map: "ok" }));
        },
        onLoadError: () => setBoot((b) => (b.map === "pending" ? { ...b, map: "warn" } : b)),
        onCamera: setCamera,
        onCursor: setCursor,
        onBuilding: (info) => setBuilding(info),
        onMapClick: (pt) => handlers.current.mapClick?.(pt),
        onStation: (u) => handlers.current.station?.(u),
        onOrbit: setOrbit,
        onChase: setChase,
        onVehicle: (p) => setProgress(p),
        onSim: (snap) => setSimSnap(snap),
        onAlgo: (st) => setVizState(st),
        onContextPin: (x) => handlers.current.contextPin?.(x),
        onSavedClick: (p, pt) => setPinEditor({ mode: "edit", place: p, coords: p.coords, point: pt }),
      },
    });
    sceneRef.current = scene;
    window.__oracle = scene; // handy for debugging in devtools
    return () => scene.destroy();
  }, []);

  // engine health + traffic provider — polled, so the badges recover when the backend comes up later
  const [backendUp, setBackendUp] = useState(false);
  useEffect(() => {
    let alive = true;
    const check = () => {
      api
        .health()
        .then((h) => {
          if (!alive) return;
          setEngineInfo(h);
          setBackendUp(true);
          setBoot((b) => ({ ...b, engine: "ok" }));
        })
        .catch(() => {
          if (!alive) return;
          setEngineInfo(null);
          setBackendUp(false);
          setBoot((b) => ({ ...b, engine: "fail" }));
        });
      api
        .trafficStatus()
        .then((st) => {
          if (!alive) return;
          setTrafficStatus(st);
          setBoot((b) => ({ ...b, traffic: st.provider === "google" ? "ok" : "warn" }));
        })
        .catch(() => {
          if (!alive) return;
          setTrafficStatus(null);
          setBoot((b) => ({ ...b, traffic: "fail" }));
        });
    };
    check();
    const id = setInterval(check, 8000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);

  // leave the boot screen when the map is up (or after a grace period)
  useEffect(() => {
    if (booted) return;
    const settled = boot.map !== "pending" && boot.engine !== "pending" && boot.traffic !== "pending";
    const t = setTimeout(() => setBooted(true), settled ? 900 : 9000);
    return () => clearTimeout(t);
  }, [boot, booted]);

  useEffect(() => {
    if (booted && ready) sceneRef.current?.intro(LANDMARKS[0]);
  }, [booted, ready]);

  // ---------------------------------------------------------------- scene sync
  useEffect(() => {
    if (ready) sceneRef.current.setTheme(theme);
  }, [theme, ready]);

  useEffect(() => {
    if (ready) sceneRef.current.setSaved(saved);
  }, [ready, saved]);

  useEffect(() => {
    if (!ready) return;
    for (const [k, v] of Object.entries(opts)) sceneRef.current.setOption(k, v);
  }, [opts, ready]);

  useEffect(() => {
    if (ready) sceneRef.current.setMode(mode);
  }, [mode, ready]);

  useEffect(() => {
    if (ready) sceneRef.current.setOrbit(orbit);
  }, [orbit, ready]);

  useEffect(() => {
    if (ready) sceneRef.current.setChase(chase);
  }, [chase, ready]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current.setStations(UNITS, SERVICE_PROFILES, visibleTypes, dispatch?.winner?.id);
  }, [ready, visibleTypes, dispatch?.winner?.id]);

  useEffect(() => {
    if (!ready) return;
    if ((mode === "explore" || mode === "sim" || mode === "dispatch") && searchResult) return sceneRef.current.setPoints([searchResult.coords], "search");
    const pins = mode === "route" || mode === "algo" ? points : mode === "sim" && simPending ? [simPending.coords] : [];
    sceneRef.current.setPoints(pins);
  }, [ready, points, mode, simPending, searchResult]);

  useEffect(() => {
    if (!ready) return;
    sceneRef.current.setTraffic(opts.traffic ? traffic : null, focusCorridor);
  }, [ready, traffic, focusCorridor, opts.traffic]);

  useEffect(() => {
    if (ready) sceneRef.current.setLiveRoute(showLive && mode === "route" ? live : null);
  }, [ready, live, showLive, mode]);

  // ---------------------------------------------------------------- traffic feed
  const loadTraffic = useCallback(
    async (refresh = false) => {
      setTrafficLoading(true);
      try {
        const d = await api.corridors(refresh);
        setTraffic(d);
        setTrafficError(d.corridors.length ? "" : d.error || "No corridor data returned.");
      } catch (e) {
        setTrafficError(e.message);
      } finally {
        setTrafficLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!opts.traffic) return;
    const first = setTimeout(() => loadTraffic(false), 0);
    const id = setInterval(() => loadTraffic(false), TRAFFIC_REFRESH_MS);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [opts.traffic, loadTraffic, backendUp]);

  const focusOnCorridor = (c) => {
    if (!c) return setFocusCorridor(null);
    setFocusCorridor(c.id);
    const b = lineBounds(c.coordinates);
    sceneRef.current.map.fitBounds(b, { padding: { top: 120, bottom: 160, left: 380, right: 420 }, pitch: 60, bearing: camera.bearing, duration: 1500, essential: true });
  };

  // ---------------------------------------------------------------- shared start / destination
  const setPlace = useCallback((i, place) => {
    setPoints((p) => {
      const n = [...p];
      n[i] = place.coords;
      return n;
    });
    setLabels((l) => {
      const n = [...l];
      n[i] = place.label || `${place.coords[1].toFixed(4)}, ${place.coords[0].toFixed(4)}`;
      return n;
    });
    if (!place.label) {
      reverseLabel(place.coords).then((label) =>
        setLabels((l) => {
          const n = [...l];
          n[i] = label;
          return n;
        })
      );
    }
  }, []);

  const resetRouteResults = useCallback(() => {
    const scene = sceneRef.current;
    scene?.stopVehicle();
    scene?.setRoute(null);
    scene?.setRouteAlts(null);
    scene?.setTurns(null);
    scene?.setLiveRoute(null);
    setRoutes([]);
    setRouteIdx(0);
    setCompare([]);
    setLive(null);
    setLiveState("idle");
    setTurns(0);
  }, []);

  const clearPlace = (i) => {
    resetRouteResults();
    setPoints((p) => p.map((x, k) => (k === i ? null : x)));
    setLabels((l) => l.map((x, k) => (k === i ? "" : x)));
  };
  const swapPlaces = () => {
    setPoints((p) => [p[1], p[0]]);
    setLabels((l) => [l[1], l[0]]);
  };
  const pickOnMap = (i) => {
    const scene = sceneRef.current;
    if (picking === i) {
      scene.setPickHandler(null);
      return setPicking(null);
    }
    setPicking(i);
    scene.setPickHandler((pt) => {
      setPicking(null);
      setPlace(i, { coords: pt });
    });
  };
  const places = { points, labels, onSet: setPlace, onClear: clearPlace, onSwap: swapPlaces, onPickOnMap: pickOnMap, picking };

  // ---------------------------------------------------------------- route mode
  // primary route + real alternatives (other objective, BFS) + benchmark
  useEffect(() => {
    const [a, b] = points;
    if (!ready || mode !== "route" || !a || !b) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      setRouteLoading(true);
      setLiveState("loading");
    });
    const other = optimize === "time" ? "distance" : "time";
    const objective = (m) => (m === "time" ? "Fastest" : "Shortest");
    Promise.all([
      api.route(a, b, algo, optimize),
      api.route(a, b, "astar", other).catch(() => null),
      algo === "bfs" ? null : api.compare(a, b, optimize, { algos: "bfs", geometry: true }).catch(() => null),
    ])
      .then(([main, alt, bfs]) => {
        if (cancelled) return;
        const pack = (r, key, label, note, color) => ({
          key,
          label,
          note,
          color,
          coords: r.geometry.coordinates,
          time_min: r.time_min,
          distance_km: r.distance_km,
          explored: r.explored,
          engine_ms: r.engine_ms,
        });
        const list = [pack(main, "main", `${ALGO_LABEL[algo]} · ${objective(optimize)}`, "Selected algorithm", "#c8ff2e")];
        const same = (r) => Math.abs(r.distance_km - main.distance_km) < 0.02 && Math.abs(r.time_min - main.time_min) < 0.05;
        if (alt && !same(alt)) list.push(pack(alt, "alt", `A* · ${objective(other)}`, `Optimised for ${other}`, "#4cc9f0"));
        const bf = bfs?.[0];
        if (bf?.geometry && !same(bf)) list.push(pack({ ...bf, geometry: bf.geometry }, "bfs", "BFS · fewest segments", "Ignores speed & length", "#9b7bff"));
        setRoutes(list);
        setRouteIdx(0);
        sceneRef.current.fitLine(main.geometry.coordinates, ROUTE_PAD(trafficOpen));
      })
      .catch((e) => {
        if (cancelled) return;
        setRoutes([]);
        toast(e.message);
      })
      .finally(() => !cancelled && setRouteLoading(false));
    api
      .compare(a, b, optimize, { algos: "dijkstra,astar,bfs,dfs" })
      .then((d) => !cancelled && setCompare(Array.isArray(d) ? d : []))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [points, algo, optimize, mode, ready]);

  // draw the selected route + alternatives
  useEffect(() => {
    const scene = sceneRef.current;
    if (!ready || mode !== "route") return;
    const sel = routes[routeIdx];
    if (!sel) {
      scene.setRoute(null);
      scene.setRouteAlts(null);
      scene.setTurns(null);
      return;
    }
    scene.setRoute(sel.coords, "#c8ff2e", "#8fbf00");
    scene.setRouteAlts(routes.filter((_, i) => i !== routeIdx).map((r) => ({ coords: r.coords, color: r.color })));
    setTurns(scene.setTurns(sel.coords));
  }, [routes, routeIdx, mode, ready]);

  // live traffic ETA for the same trip (only when the points change)
  useEffect(() => {
    const [a, b] = points;
    if (mode !== "route" || !a || !b) return;
    let cancelled = false;
    api
      .trafficRoute(a, b)
      .then((d) => {
        if (cancelled) return;
        setLive(d);
        setLiveState("ok");
      })
      .catch((e) => {
        if (cancelled) return;
        setLive(null);
        setLiveState(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [points, mode]);

  // ---------------------------------------------------------------- algorithm visualiser
  const runViz = async () => {
    const [a, b] = points;
    if (!a || !b) return;
    setVizLoading(true);
    try {
      const d = await api.explore(a, b, algo, optimize);
      setViz(d);
      const scene = sceneRef.current;
      scene.algo.load(d);
      const pts = [];
      for (let i = 0; i < d.coords.length; i += 2) pts.push([d.coords[i], d.coords[i + 1]]);
      if (pts.length > 1) scene.fitLine(pts, ROUTE_PAD(trafficOpen));
      setTimeout(() => scene.algo.play(), 900);
    } catch (e) {
      toast(e.message);
    } finally {
      setVizLoading(false);
    }
  };
  // a new start/goal/algorithm makes the old trace stale
  useEffect(() => {
    sceneRef.current?.algo?.clear();
    const id = requestAnimationFrame(() => setViz(null));
    return () => cancelAnimationFrame(id);
  }, [points, algo, optimize]);
  const vizControls = {
    play: () => sceneRef.current.algo.play(),
    pause: () => sceneRef.current.algo.pause(),
    next: () => sceneRef.current.algo.next(),
    prev: () => sceneRef.current.algo.prev(),
    reset: () => sceneRef.current.algo.reset(),
    finish: () => sceneRef.current.algo.finish(),
    seek: (n) => sceneRef.current.algo.seek(n),
    setRate: (r) => sceneRef.current.algo.setRate(r),
  };

  // ---------------------------------------------------------------- simulation
  const addVehicle = useCallback(
    async (a, b, type, fromLabel, toLabel) => {
      const r = await api.route(a, b, "astar", "time");
      return sceneRef.current.sim.add(r.geometry.coordinates, {
        type,
        kmh: globalKmh,
        from: fromLabel,
        to: toLabel,
        routeKm: r.distance_km,
        routeMin: r.time_min,
      });
    },
    [globalKmh]
  );

  const spawnFleet = async (n) => {
    setSpawning(true);
    const anchors = CATALOG.map((p) => ({ name: p.name, coords: p.coords }));
    const jitter = (c) => offset(c, (Math.random() - 0.5) * 1100, (Math.random() - 0.5) * 1100);
    const jobs = [];
    let guard = 0;
    while (jobs.length < n && guard++ < n * 20) {
      const A = anchors[Math.floor(Math.random() * anchors.length)];
      const B = anchors[Math.floor(Math.random() * anchors.length)];
      const d = haversine(A.coords, B.coords);
      if (A === B || d < 1500 || d > 11000) continue;
      jobs.push([A, B]);
    }
    let ok = 0;
    for (let i = 0; i < jobs.length; i += 4) {
      const batch = jobs.slice(i, i + 4).map(([A, B]) =>
        addVehicle(jitter(A.coords), jitter(B.coords), pickType(), A.name, B.name)
          .then((id) => id && ok++)
          .catch(() => {})
      );
      await Promise.all(batch);
    }
    setSpawning(false);
    if (ok < n) toast(`Added ${ok} of ${n} vehicles (some points were off the road network).`, ok ? "info" : "error");
  };

  const simControls = {
    setPlaying: (p) => sceneRef.current.sim.setPlaying(p),
    setPlayback: (x) => sceneRef.current.sim.setPlayback(x),
    setGlobalSpeed: (k) => sceneRef.current.sim.setGlobalSpeed(k),
    restart: () => sceneRef.current.sim.restart(),
    clear: () => sceneRef.current.sim.clear(),
    resetCamera: () => sceneRef.current.flyTo(LANDMARKS[0]),
    setLoop: (on) => sceneRef.current.sim.setLoop(on),
    addOnRoute: () => {
      if (!route) return;
      sceneRef.current.sim.add(route.coords, { type: newType, kmh: globalKmh, from: labels[0] || "Start", to: labels[1] || "Destination", routeKm: route.distance_km, routeMin: route.time_min });
    },
    spawnFleet,
    select: (id) => {
      const sim = sceneRef.current.sim;
      sim.select(id);
      const v = sim.get(id);
      if (v) sceneRef.current.map.easeTo({ center: v.marker.getLngLat(), zoom: Math.max(15, sceneRef.current.map.getZoom()), duration: 800 });
    },
    setVehicleSpeed: (id, k) => sceneRef.current.sim.setVehicleSpeed(id, k),
    toggleVehiclePause: (id) => sceneRef.current.sim.toggleVehiclePause(id),
    setFollow: (on) => sceneRef.current.sim.setFollow(on),
    remove: (id) => sceneRef.current.sim.remove(id),
  };
  const setDisplay = (k, v) => {
    if (k === "traffic") return setOpts((o) => ({ ...o, traffic: v }));
    setSimDisplay((d) => ({ ...d, [k]: v }));
    if (k === "vehicles") sceneRef.current.sim.setShowVehicles(v);
    if (k === "routes") sceneRef.current.sim.setShowRoutes(v);
  };
  const selectedVehicle = simSnap?.vehicles?.find((v) => v.id === simSnap.selectedId) || null;

  const previewDrive = () => {
    if (!route) return;
    const scene = sceneRef.current;
    if (progress > 0 && progress < 1) {
      scene.stopVehicle();
      setProgress(0);
      setChase(false);
      return;
    }
    const mins = live?.duration_min ?? route.time_min;
    setProgress(0.0001);
    scene.startVehicle(route.coords, SERVICE_PROFILES.police, Math.min(40000, Math.max(14000, mins * 2200)), () => {});
    setChase(true);
  };

  // ---------------------------------------------------------------- dispatch mode
  const runDispatch = async (incident) => {
    const scene = sceneRef.current;
    const cat = category;
    const profile = SERVICE_PROFILES[cat];
    const fleet = UNITS.filter((u) => u.type === cat);
    scene.stopVehicle();
    scene.setRoute(null);
    scene.setIncident(incident, profile.color);
    setProgress(0);
    setDispatch({ loading: true, category: cat, incident, candidates: [], winner: null });

    const enginePromise = Promise.all(
      fleet.map((u) =>
        api
          .route(u.coords, incident, "astar", "time")
          .then((r) => ({ ...u, ...r, found: true }))
          .catch(() => ({ ...u, found: false }))
      )
    );
    const livePromise = api.eta(fleet.map((u) => u.coords), incident).catch((e) => ({ error: e.message }));
    const [eng, liveEta] = await Promise.all([enginePromise, livePromise]);

    const candidates = eng
      .map((u, i) => {
        const lv = liveEta?.results?.[i] || null;
        const engineMin = u.found ? u.time_min / profile.speedFactor : null;
        const liveMin = lv ? lv.duration_min / profile.speedFactor : null;
        return { ...u, engine_min: engineMin, live: lv, eta_min: liveMin ?? engineMin };
      })
      .filter((c) => c.found && c.eta_min != null)
      .sort((a, b) => a.eta_min - b.eta_min);

    if (!candidates.length) {
      setDispatch(null);
      scene.setIncident(null);
      toast(`No reachable ${profile.unitLabel.toLowerCase()} for that location.`);
      return;
    }
    const winner = candidates[0];
    setDispatch({
      loading: false,
      category: cat,
      incident,
      candidates,
      winner,
      liveSource: liveEta?.source,
      liveError: liveEta?.error,
      arrived: false,
    });
    scene.setRoute(winner.geometry.coordinates, profile.color, profile.glow);
    scene.fitLine(winner.geometry.coordinates, { top: 120, bottom: 170, left: 400, right: trafficOpen ? 430 : 110 });
    setTimeout(() => {
      scene.startVehicle(winner.geometry.coordinates, profile, Math.min(20000, Math.max(7000, winner.eta_min * 850)), () =>
        setDispatch((d) => (d ? { ...d, arrived: true } : d))
      );
    }, 1300);
  };

  // ---------------------------------------------------------------- click routing from the scene
  // (refreshed after every render so the scene always calls the latest closures)
  useEffect(() => {
    handlers.current.mapClick = (pt) => {
      const m = modeRef.current;
      if (m === "route" || m === "algo") {
        if (handlers.current.pendingDest) {
          const dest = handlers.current.pendingDest;
          handlers.current.pendingDest = null;
          setPlace(0, { coords: pt });
          setPlace(1, { coords: dest, label: "Selected building" });
          return;
        }
        if (!points[0]) setPlace(0, { coords: pt });
        else if (!points[1]) setPlace(1, { coords: pt });
        else {
          resetRouteResults();
          setPoints([null, null]);
          setLabels(["", ""]);
          setPlace(0, { coords: pt });
        }
      } else if (m === "sim") {
        if (!simPending) {
          setSimPending({ coords: pt });
        } else {
          const a = simPending.coords;
          setSimPending(null);
          Promise.all([reverseLabel(a), reverseLabel(pt)]).then(([fa, fb]) =>
            addVehicle(a, pt, newType, fa, fb).catch((e) => toast(e.message))
          );
        }
      } else if (m === "dispatch") runDispatch(pt);
    };
    handlers.current.contextPin = ({ coords, point }) => setPinEditor({ mode: "new", coords, point });
    handlers.current.station = (u) => {
      const p = SERVICE_PROFILES[u.type];
      sceneRef.current.flyTo({ center: u.coords, zoom: 16.4, pitch: 66, bearing: camera.bearing + 30 });
      toast(`${p.badge} ${u.code} · ${u.name}`, "info");
    };
  });

  // ---------------------------------------------------------------- mode switching
  const clearAll = useCallback(() => {
    const scene = sceneRef.current;
    resetRouteResults();
    scene?.setIncident(null);
    scene?.setPickHandler(null);
    setPoints([null, null]);
    setLabels(["", ""]);
    setPicking(null);
    setDispatch(null);
    setProgress(0);
    setChase(false);
    handlers.current.pendingDest = null;
  }, [resetRouteResults]);

  const switchMode = (m) => {
    if (m === mode) return;
    const scene = sceneRef.current;
    scene?.stopVehicle();
    scene?.setIncident(null);
    scene?.setPickHandler(null);
    setPicking(null);
    setDispatch(null);
    setProgress(0);
    setChase(false);
    setSimPending(null);
    if (mode === "algo") scene?.algo?.clear();
    if (m !== "route") {
      scene?.setRoute(null);
      scene?.setRouteAlts(null);
      scene?.setTurns(null);
      scene?.setLiveRoute(null);
    }
    if (m !== "explore") {
      setBuilding(null);
      scene?.selectBuilding(null);
    }
    setPanelOpen(true);
    setMode(m);
  };

  // building card actions
  const routeToBuilding = () => {
    const c = building.center;
    clearAll();
    switchMode("route");
    toast("Click a start point — destination set to the selected building.", "info");
    // destination goes in once the start is clicked
    handlers.current.pendingDest = c;
  };
  const dispatchToBuilding = () => {
    const c = building.center;
    clearAll();
    switchMode("dispatch");
    setTimeout(() => runDispatch(c), 50);
  };

  // ---------------------------------------------------------------- saved places
  const projectPt = (c) => {
    const p = sceneRef.current.map.project(c);
    return [p.x, p.y];
  };
  const savePin = (name, note) => {
    if (pinEditor.mode === "edit") {
      savedPlaces.update(pinEditor.place.id, { name, note });
      toast(`Updated “${name.trim()}”.`, "info");
    } else {
      savedPlaces.add(name, pinEditor.coords, note);
      toast(`Saved “${name.trim()}” — search it from any box.`, "info");
    }
    setPinEditor(null);
  };
  const routeToSaved = (p) => {
    setPinEditor(null);
    if (mode !== "route" && mode !== "algo") switchMode("route");
    setPlace(1, { coords: p.coords, label: p.name });
    if (!points[0]) toast(`Destination: ${p.name}. Now set a start point.`, "info");
  };
  const exploreSearch = {
    result: searchResult,
    pick: (place) => {
      setSearchResult(place);
      sceneRef.current.flyTo({ center: place.coords, zoom: 16.2, pitch: 58, bearing: camera.bearing });
    },
    clear: () => setSearchResult(null),
    directions: () => {
      const r = searchResult;
      setSearchResult(null);
      switchMode("route");
      setPlace(1, { coords: r.coords, label: r.label });
      toast(`Destination: ${r.label}. Now set a start point.`, "info");
    },
    save: () => setPinEditor({ mode: "new", coords: searchResult.coords, point: projectPt(searchResult.coords), name: searchResult.label }),
  };

  const savedActions = {
    picking: pinPicking,
    pin: () => {
      const scene = sceneRef.current;
      if (pinPicking) {
        scene.setPickHandler(null);
        return setPinPicking(false);
      }
      setPinPicking(true);
      scene.setPickHandler((pt) => {
        setPinPicking(false);
        setPinEditor({ mode: "new", coords: pt, point: projectPt(pt) });
      });
    },
    fly: (p) => sceneRef.current.flyTo({ center: p.coords, zoom: 16.6, pitch: 60, bearing: camera.bearing }),
    route: routeToSaved,
    edit: (p) => {
      sceneRef.current.map.easeTo({ center: p.coords, duration: 600 });
      setTimeout(() => setPinEditor({ mode: "edit", place: p, coords: p.coords, point: projectPt(p.coords) }), 650);
    },
  };

  // ---------------------------------------------------------------- global shortcuts
  useEffect(() => {
    const onKey = (e) => {
      if (e.target.closest?.("input, select, textarea")) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === "h") setHudHidden((v) => !v);
      else if (k === "o") setOrbit((v) => !v);
      else if (k === "c") setChase((v) => !v);
      else if (k === "t") setTheme((v) => (v === "night" ? "day" : "night"));
      else if (k === "?" || k === "/") setShowKeys((v) => !v);
      else if (k === " ") {
        const sc = sceneRef.current;
        if (modeRef.current === "algo" && sc?.algo?.data) {
          e.preventDefault();
          sc.algo.playing ? sc.algo.pause() : sc.algo.play();
        } else if (modeRef.current === "sim" && sc?.sim?.vehicles.length) {
          e.preventDefault();
          sc.sim.setPlaying(!sc.sim.playing);
        }
      }
      else if (k === "escape") {
        setShowKeys(false);
        setBuilding(null);
        sceneRef.current?.selectBuilding(null);
        sceneRef.current?.sim?.select(null);
        sceneRef.current?.setPickHandler(null);
        setPicking(null);
        setPinPicking(false);
        setPinEditor(null);
      } else if (/^[1-8]$/.test(k)) {
        const lm = LANDMARKS[Number(k) - 1];
        if (lm) sceneRef.current?.flyTo(lm);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const toggleOpt = (k) => setOpts((o) => ({ ...o, [k]: !o[k] }));

  const panelProps = useMemo(
    () => ({ visibleTypes, setVisibleTypes }),
    [visibleTypes]
  );

  return (
    <div className={`app theme-${theme} ${hudHidden ? "hud-hidden" : ""}`}>
      <div ref={mapDiv} className="map" />
      <div className="vignette" />

      <TopBar
        mode={mode}
        onMode={switchMode}
        theme={theme}
        onTheme={() => setTheme((t) => (t === "night" ? "day" : "night"))}
        opts={opts}
        onToggle={toggleOpt}
        engineInfo={engineInfo}
        trafficStatus={trafficStatus}
        onHelp={() => setShowKeys(true)}
        trafficShown={mode === "sim" ? dashOpen : opts.traffic && trafficOpen}
        onTrafficPanel={() => {
          if (mode === "sim") return setDashOpen((v) => !v);
          if (!opts.traffic) {
            setOpts((o) => ({ ...o, traffic: true }));
            setTrafficOpen(true);
          } else setTrafficOpen((v) => !v);
        }}
      />

      <aside className={`left-stack ${panelOpen ? "" : "is-collapsed"}`}>
        <button
          className="panel-toggle"
          onClick={() => setPanelOpen((v) => !v)}
          aria-label={panelOpen ? "Collapse panel" : "Expand panel"}
          aria-expanded={panelOpen}
          data-tip={panelOpen ? "Collapse" : "Expand"}
        >
          <Icon name={panelOpen ? "left" : "right"} size={16} />
        </button>
        <div className="left-stack__inner" key={mode}>
          {mode === "explore" && <ExplorePanel camera={camera} onFly={(lm) => sceneRef.current.flyTo(lm)} saved={saved} savedActions={savedActions} {...panelProps} />}
          {mode === "route" && (
            <RoutePanel
              places={places}
              algo={algo}
              setAlgo={setAlgo}
              optimize={optimize}
              setOptimize={setOptimize}
              routes={routes}
              routeIdx={routeIdx}
              setRouteIdx={setRouteIdx}
              loading={routeLoading}
              turns={turns}
              compare={compare}
              live={live}
              liveState={liveState}
              showLive={showLive}
              setShowLive={setShowLive}
              onDrive={previewDrive}
              onSimulate={() => {
                simControls.addOnRoute();
                toast(`${VEHICLE_TYPES[newType].label} added on this route — open Simulation to control it.`, "info");
              }}
              onReset={clearAll}
              progress={progress}
            />
          )}
          {mode === "algo" && (
            <AlgoPanel
              places={places}
              algo={algo}
              setAlgo={setAlgo}
              optimize={optimize}
              setOptimize={setOptimize}
              onRun={runViz}
              loading={vizLoading}
              result={viz}
              state={vizState}
              controls={vizControls}
            />
          )}
          {mode === "sim" && (
            <SimPanel
              sim={simSnap}
              controls={simControls}
              newType={newType}
              setNewType={setNewType}
              globalKmh={globalKmh}
              setGlobalKmh={setGlobalKmh}
              canUseRoute={!!route}
              spawning={spawning}
              pending={!!simPending}
              display={{ ...simDisplay, traffic: opts.traffic }}
              setDisplay={setDisplay}
            />
          )}
          {mode === "dispatch" && (
            <DispatchPanel
              category={category}
              setCategory={(c) => {
                setCategory(c);
                setVisibleTypes((v) => ({ ...v, [c]: true }));
                clearAll();
              }}
              dispatch={dispatch}
              progress={progress}
              onReset={clearAll}
              onChase={() => setChase(true)}
              {...panelProps}
            />
          )}
        </div>
      </aside>

      {mode === "sim" && dashOpen ? (
        <SimDashboard sim={simSnap} traffic={opts.traffic ? traffic : null} onClose={() => setDashOpen(false)} />
      ) : (
        opts.traffic && (
          <TrafficPanel
            open={trafficOpen}
            setOpen={setTrafficOpen}
            data={traffic}
            status={trafficStatus}
            loading={trafficLoading}
            error={trafficError}
            focus={focusCorridor}
            onFocus={focusOnCorridor}
            onRefresh={() => loadTraffic(true)}
            googleTiles={opts.googleTiles}
            onGoogleTiles={() => toggleOpt("googleTiles")}
            extraAction={
              mode === "sim" ? (
                <button className="icon-btn sm" onClick={() => setDashOpen(true)} data-tip="Simulation stats" aria-label="Simulation stats">
                  <Icon name="activity" size={14} />
                </button>
              ) : null
            }
          />
        )
      )}

      {selectedVehicle && (
        <VehicleCard v={selectedVehicle} follow={simSnap.follow} controls={simControls} onClose={() => sceneRef.current.sim.select(null)} />
      )}

      {building && mode === "explore" && !selectedVehicle && (
        <BuildingCard
          info={building}
          onClose={() => {
            setBuilding(null);
            sceneRef.current.selectBuilding(null);
          }}
          onFocus={() => {
            sceneRef.current.focusBuilding(building);
            setTimeout(() => setOrbit(true), 2200);
          }}
          onRoute={routeToBuilding}
          onDispatch={dispatchToBuilding}
          onSave={() => setPinEditor({ mode: "new", coords: building.center, point: projectPt(building.center), name: building.poi?.name || "" })}
        />
      )}

      <CameraDock
        landmarks={LANDMARKS}
        onFly={(lm) => sceneRef.current.flyTo(lm)}
        orbit={orbit}
        onOrbit={() => setOrbit((v) => !v)}
        chase={chase}
        canChase={progress > 0 && progress < 1}
        onChase={() => setChase((v) => !v)}
        pitch={camera.pitch}
        onPitch={() => sceneRef.current.setPitch(camera.pitch > 20 ? 0 : 62)}
        onZoom={(d) => sceneRef.current.zoomBy(d)}
      />

      <Readout camera={camera} cursor={cursor} onNorth={() => sceneRef.current.resetNorth()} />
      {ready && <Minimap scene={sceneObj} bearing={camera.bearing} pitch={camera.pitch} />}

      <button className="hud-restore" onClick={() => setHudHidden(false)}>
        Show HUD <kbd>H</kbd>
      </button>

      {(mode === "explore" || mode === "sim" || mode === "dispatch") && <GlobalSearch search={exploreSearch} />}

      {pinEditor && (
        <PinEditor
          key={`${pinEditor.mode}-${pinEditor.place?.id || pinEditor.coords.join(",")}`}
          editor={pinEditor}
          onSave={savePin}
          onDelete={() => {
            savedPlaces.remove(pinEditor.place.id);
            toast(`Deleted “${pinEditor.place.name}”.`, "info");
            setPinEditor(null);
          }}
          onRoute={() => routeToSaved(pinEditor.place)}
          onClose={() => setPinEditor(null)}
        />
      )}

      <Toasts items={toasts} />
      {showKeys && <KeyHelp onClose={() => setShowKeys(false)} />}
      <BootScreen boot={boot} done={booted} engineInfo={engineInfo} />
    </div>
  );
}
