import pickle
from pathlib import Path
from typing import Any, Literal

import numpy as np
from fastapi import Body, FastAPI, HTTPException, Query
from fastapi.responses import Response
from fastapi.middleware.cors import CORSMiddleware

from backend.api import engine, traffic

# ==============================================================================
# Configuration & File Paths
# ==============================================================================
ROOT = Path(__file__).resolve().parents[2]
GRAPH_BIN = ROOT / "data" / "processed" / "graph.bin"
GEOMETRY_PKL = ROOT / "data" / "processed" / "edge_geometry.pkl"

# Maximum allowed distance (in meters) from a clicked point to the nearest road node
MAX_SNAP_M = 2000

# ==============================================================================
# Data Initialization (Loaded at Startup)
# ==============================================================================
# Parse the binary node table directly from graph.bin:
# Layout: 16-byte file header, followed by 24-byte records (8B OSM ID, 8B lat, 8B lon)
raw_graph = GRAPH_BIN.read_bytes()
num_nodes = int(np.frombuffer(raw_graph, dtype="<u4", count=1, offset=8)[0])

node_table = np.frombuffer(
    raw_graph,
    dtype=np.dtype([("osm", "<i8"), ("lat", "<f8"), ("lon", "<f8")]),
    count=num_nodes,
    offset=16,
)

# Convert columns to standard Python lists for fast O(1) index lookups during requests
OSM: list[int] = node_table["osm"].tolist()
LAT: list[float] = node_table["lat"].tolist()
LON: list[float] = node_table["lon"].tolist()

# Load precomputed road curvatures: maps (osm_u, osm_v) -> [(lon, lat), ...]
with open(GEOMETRY_PKL, "rb") as f:
    GEOMETRY: dict[tuple[int, int], list[tuple[float, float]]] = pickle.load(f)

# ==============================================================================
# FastAPI App & Type Definitions
# ==============================================================================
app = FastAPI(
    title="ORACLE Routing API",
    description="High-performance pathfinding API supporting multiple search algorithms.",
    version="1.0.0",
)

# Enable CORS so frontend clients (e.g., React/Leaflet/Mapbox) can query the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Strict literal types for FastAPI query validation and OpenAPI docs
Algo = Literal["bfs", "dfs", "dijkstra", "astar"]
Mode = Literal["distance", "time"]


# ==============================================================================
# Helper Functions
# ==============================================================================
def snap_or_400(lat: float, lon: float, label: str) -> tuple[int, float]:
    """
    Snap a raw geographic coordinate to the nearest graph node.
    Raises an HTTP 400 error if the coordinate is outside the road network bounds.
    """
    node, dist = engine.snap(lat, lon)
    if dist > MAX_SNAP_M:
        raise HTTPException(
            status_code=400,
            detail=f"{label} point is {dist:.0f} m from the nearest road (max {MAX_SNAP_M} m).",
        )
    return node, dist


def build_polyline(path: list[int]) -> list[tuple[float, float]]:
    """
    Expand a sequence of internal node indices into a detailed GeoJSON-compatible
    [lon, lat] coordinate list that follows true road curves.
    """
    if len(path) == 1:
        return [(LON[path[0]], LAT[path[0]])]

    coords: list[tuple[float, float]] = []
    for u, v in zip(path, path[1:]):
        # Look up curved edge geometry using original OSM node IDs; fallback to straight line
        seg = GEOMETRY.get((OSM[u], OSM[v]))
        if seg is None:
            seg = [(LON[u], LAT[u]), (LON[v], LAT[v])]

        # Append segment while skipping the shared junction vertex to avoid duplicates
        coords.extend(seg if not coords else seg[1:])

    return coords


# ==============================================================================
# API Routes
# ==============================================================================
@app.get("/health", tags=["System"])
def health() -> dict[str, Any]:
    """
    Health check endpoint.
    Verifies the API is responsive and returns the total number of loaded graph nodes.
    """
    return {
        "status": "ok",
        "nodes": engine.NUM_NODES,
    }


@app.get("/route", tags=["Routing"])
def route(
    from_lat: float = Query(..., description="Starting latitude"),
    from_lon: float = Query(..., description="Starting longitude"),
    to_lat: float = Query(..., description="Destination latitude"),
    to_lon: float = Query(..., description="Destination longitude"),
    algo: Algo = Query("astar", description="Pathfinding algorithm to execute"),
    mode: Mode = Query("time", description="Optimization metric ('time' or 'distance')"),
) -> dict[str, Any]:
    """
    Calculate the optimal route between two geographic coordinates.

    - **Snaps** start and end coordinates to the nearest road network nodes.
    - **Computes** the path using the chosen algorithm (`astar`, `dijkstra`, `bfs`, `dfs`).
    - **Returns** trip metrics (distance, duration, execution time) and a GeoJSON `LineString`.
    """
    s, ds = snap_or_400(from_lat, from_lon, "Start")
    t, dt = snap_or_400(to_lat, to_lon, "End")

    result = engine.route(s, t, algo, mode)
    if not result["found"]:
        raise HTTPException(
            status_code=404,
            detail="No valid route found between the selected points.",
        )

    return {
        "algo": algo,
        "mode": mode,
        "distance_km": round(result["distance_m"] / 1000, 3),
        "time_min": round(result["time_s"] / 60, 2),
        "explored": result["explored"],
        "engine_ms": round(result["ms"], 3),
        "start": {"node": s, "lat": LAT[s], "lon": LON[s], "snap_m": round(ds)},
        "end": {"node": t, "lat": LAT[t], "lon": LON[t], "snap_m": round(dt)},
        "geometry": {
            "type": "LineString",
            "coordinates": build_polyline(result["nodes"]),
        },
    }


@app.get("/compare", tags=["Routing"])
def compare(
    from_lat: float = Query(..., description="Starting latitude"),
    from_lon: float = Query(..., description="Starting longitude"),
    to_lat: float = Query(..., description="Destination latitude"),
    to_lon: float = Query(..., description="Destination longitude"),
    mode: Mode = Query("time", description="Optimization metric ('time' or 'distance')"),
    algos: str = Query("dijkstra,astar,bfs", description="Comma-separated algorithms to benchmark"),
    geometry: bool = Query(False, description="Include each algorithm's route geometry"),
) -> list[dict[str, Any]]:
    """
    Benchmark multiple algorithms on the exact same trip.

    Used to populate frontend comparison panels with side-by-side metrics
    (nodes explored, execution speed in ms, total distance, and travel time).
    With `geometry=true` each entry also carries its route, so alternatives can be drawn.
    """
    s, _ = snap_or_400(from_lat, from_lon, "Start")
    t, _ = snap_or_400(to_lat, to_lon, "End")

    wanted = [a.strip() for a in algos.split(",") if a.strip() in engine.ALGOS] or ["dijkstra", "astar", "bfs"]
    benchmarks = []
    for algo in wanted:
        result = engine.route(s, t, algo, mode)
        entry = {
            "algo": algo,
            "found": result["found"],
            "distance_km": round(result["distance_m"] / 1000, 3),
            "time_min": round(result["time_s"] / 60, 2),
            "explored": result["explored"],
            "engine_ms": round(result["ms"], 3),
        }
        if geometry and result["found"]:
            entry["geometry"] = {"type": "LineString", "coordinates": build_polyline(result["nodes"])}
        benchmarks.append(entry)

    return benchmarks


@app.get("/explore", tags=["Routing"])
def explore(
    from_lat: float = Query(..., description="Starting latitude"),
    from_lon: float = Query(..., description="Starting longitude"),
    to_lat: float = Query(..., description="Destination latitude"),
    to_lon: float = Query(..., description="Destination longitude"),
    algo: Algo = Query("astar", description="Pathfinding algorithm to trace"),
    mode: Mode = Query("time", description="Optimization metric ('time' or 'distance')"),
    max_events: int = Query(160_000, ge=1_000, le=400_000, description="Cap on returned trace events"),
) -> dict[str, Any]:
    """
    Run a search in the C++ engine and return its **real exploration order** for visualisation.

    - `coords`: flat `[lon, lat, lon, lat, ...]` for every node that appears in the trace
    - `events`: integers `i*2 + k` — node `coords[i]`, `k = 0` discovered (frontier), `k = 1` expanded (visited)
    - `path`: the final route geometry
    """
    if not engine.HAS_TRACE:
        raise HTTPException(status_code=501, detail="Engine build has no tracing support. Rebuild oracle_engine.dll from the current sources.")
    s, ds = snap_or_400(from_lat, from_lon, "Start")
    t, dt = snap_or_400(to_lat, to_lon, "End")
    r = engine.route_traced(s, t, algo, mode, max_events)

    local: dict[int, int] = {}
    coords: list[float] = []
    events: list[int] = []
    for e in r["events"]:
        node = e & 0x7FFFFFFF
        kind = 0 if e & engine.TRACE_DISCOVER else 1
        i = local.get(node)
        if i is None:
            i = local[node] = len(local)
            coords.append(round(LON[node], 6))
            coords.append(round(LAT[node], 6))
        events.append(i * 2 + kind)

    return {
        "algo": algo,
        "mode": mode,
        "found": r["found"],
        "distance_km": round(r["distance_m"] / 1000, 3),
        "time_min": round(r["time_s"] / 60, 2),
        "explored": r["explored"],
        "engine_ms": round(r["ms"], 3),
        "start": {"node": s, "lat": LAT[s], "lon": LON[s], "snap_m": round(ds)},
        "end": {"node": t, "lat": LAT[t], "lon": LON[t], "snap_m": round(dt)},
        "coords": coords,
        "events": events,
        "events_total": r["events_total"],
        "truncated": r["events_total"] > len(events),
        "path": {"type": "LineString", "coordinates": build_polyline(r["nodes"]) if r["found"] else []},
    }


# ==============================================================================
# Live Traffic (Google Maps Platform, with simulated fallback)
# ==============================================================================
def _engine_router(from_lat: float, from_lon: float, to_lat: float, to_lon: float):
    """Engine-backed router used by the traffic simulator when no Google key is set."""
    s, ds = engine.snap(from_lat, from_lon)
    t, dt = engine.snap(to_lat, to_lon)
    if ds > MAX_SNAP_M or dt > MAX_SNAP_M:
        return None
    r = engine.route(s, t, "astar", "time")
    if not r["found"]:
        return None
    return [list(c) for c in build_polyline(r["nodes"])], r["time_s"], r["distance_m"]


traffic.set_router(_engine_router)


@app.get("/traffic/status", tags=["Traffic"])
def traffic_status() -> dict[str, Any]:
    """Which traffic provider is active (`google` when GOOGLE_MAPS_API_KEY is set, else `simulated`)."""
    return {
        "provider": traffic.provider(),
        "cache_ttl_s": traffic.CACHE_TTL_S,
        "corridors": len(traffic.load_corridors()),
        "tiles": traffic.provider() == "google",
    }


@app.get("/traffic/corridors", tags=["Traffic"])
def traffic_corridors(refresh: bool = Query(False, description="Bypass the cache")) -> dict[str, Any]:
    """Congestion report for the monitored corridors, with per-segment levels (NORMAL / SLOW / TRAFFIC_JAM)."""
    return traffic.corridors_report(force=refresh)


@app.get("/traffic/route", tags=["Traffic"])
def traffic_route(
    from_lat: float = Query(...),
    from_lon: float = Query(...),
    to_lat: float = Query(...),
    to_lon: float = Query(...),
) -> dict[str, Any]:
    """Live, traffic-aware ETA and congestion segments between two points."""
    try:
        return traffic.route_traffic(from_lat, from_lon, to_lat, to_lon)
    except traffic.GoogleError as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.post("/traffic/eta", tags=["Traffic"])
def traffic_eta(payload: dict[str, Any] = Body(..., examples=[{"origins": [[33.67, 73.06]], "destination": [33.70, 73.05]}])) -> dict[str, Any]:
    """Live ETAs from many origins ([lat, lon]) to one destination. Used to re-rank dispatch units."""
    try:
        origins = [(float(o[0]), float(o[1])) for o in payload["origins"]][:25]
        dest = (float(payload["destination"][0]), float(payload["destination"][1]))
    except (KeyError, TypeError, ValueError, IndexError):
        raise HTTPException(status_code=422, detail="Expected {origins: [[lat, lon], ...], destination: [lat, lon]}")
    try:
        return traffic.dispatch_eta(origins, dest)
    except traffic.GoogleError as e:
        raise HTTPException(status_code=502, detail=str(e))


@app.get("/traffic/tiles/{z}/{x}/{y}.png", tags=["Traffic"])
def traffic_tiles(z: int, x: int, y: int) -> Response:
    """Google traffic overlay tiles, proxied so the API key never reaches the browser."""
    try:
        data, ctype = traffic.traffic_tile(z, x, y)
    except traffic.GoogleError as e:
        raise HTTPException(status_code=404, detail=str(e))
    return Response(content=data, media_type=ctype, headers={"Cache-Control": f"public, max-age={traffic.TILE_TTL_S}"})


# Serve the built frontend (frontend/dist) from the same server when it exists (single-container deploy).
_DIST = ROOT / "frontend" / "dist"
if _DIST.is_dir():
    from fastapi.staticfiles import StaticFiles

    app.mount("/", StaticFiles(directory=_DIST, html=True), name="frontend")
