"""
Live traffic for ORACLE, backed by Google Maps Platform.

  * Routes API  (computeRoutes + TRAFFIC_ON_POLYLINE)  -> per-segment congestion on named corridors
  * Routes API  (computeRouteMatrix, TRAFFIC_AWARE)    -> live ETAs used to re-rank dispatch units
  * Map Tiles API (layerTraffic overlay)               -> citywide traffic raster, proxied so the key stays server-side

Set GOOGLE_MAPS_API_KEY in the environment or in a `.env` file at the project root.
Without a key every endpoint still works, but returns a clearly labelled SIMULATED model
(time-of-day profile on top of the C++ engine's own routes) so the UI can be demoed offline.
"""
from __future__ import annotations

import hashlib
import json
import math
import os
import random
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any, Callable, Optional

ROOT = Path(__file__).resolve().parents[2]
CORRIDORS_FILE = Path(__file__).with_name("corridors.json")

PKT = timezone(timedelta(hours=5))  # Pakistan Standard Time (no DST)


# ------------------------------------------------------------------------------
# Config
# ------------------------------------------------------------------------------
def _load_dotenv() -> None:
    env = ROOT / ".env"
    if not env.exists():
        return
    for line in env.read_text(encoding="utf-8").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip().strip('"').strip("'"))


_load_dotenv()

API_KEY = os.environ.get("GOOGLE_MAPS_API_KEY", "").strip()
CACHE_TTL_S = int(os.environ.get("TRAFFIC_CACHE_TTL", "180"))
TILE_TTL_S = int(os.environ.get("TRAFFIC_TILE_TTL", "120"))
HTTP_TIMEOUT_S = 12

ROUTES_URL = "https://routes.googleapis.com/directions/v2:computeRoutes"
MATRIX_URL = "https://routes.googleapis.com/distanceMatrix/v2:computeRouteMatrix"
TILE_SESSION_URL = "https://tile.googleapis.com/v1/createSession"
TILE_URL = "https://tile.googleapis.com/v1/2dtiles/{z}/{x}/{y}"

LEVELS = ("NORMAL", "SLOW", "TRAFFIC_JAM")

# A router injected by main.py: (from_lat, from_lon, to_lat, to_lon) -> (coords[[lon,lat]], time_s, dist_m) | None
Router = Callable[[float, float, float, float], Optional[tuple[list, float, float]]]
_router: Optional[Router] = None


def set_router(fn: Router) -> None:
    global _router
    _router = fn


def provider() -> str:
    return "google" if API_KEY else "simulated"


def load_corridors() -> list[dict[str, Any]]:
    return json.loads(CORRIDORS_FILE.read_text(encoding="utf-8"))["corridors"]


# ------------------------------------------------------------------------------
# Small helpers
# ------------------------------------------------------------------------------
class GoogleError(RuntimeError):
    pass


def _post_json(url: str, body: dict, field_mask: str) -> Any:
    req = urllib.request.Request(
        url,
        data=json.dumps(body).encode(),
        method="POST",
        headers={
            "Content-Type": "application/json",
            "X-Goog-Api-Key": API_KEY,
            "X-Goog-FieldMask": field_mask,
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as r:
            return json.loads(r.read().decode())
    except urllib.error.HTTPError as e:
        detail = e.read().decode(errors="replace")[:400]
        raise GoogleError(f"Google API {e.code}: {detail}") from e
    except urllib.error.URLError as e:
        raise GoogleError(f"Google API unreachable: {e.reason}") from e


def _secs(v: Optional[str]) -> float:
    """'123s' -> 123.0"""
    if not v:
        return 0.0
    return float(str(v).rstrip("s") or 0)


def decode_polyline(encoded: str) -> list[list[float]]:
    """Google encoded polyline -> [[lon, lat], ...]"""
    coords, index, lat, lng = [], 0, 0, 0
    while index < len(encoded):
        for is_lng in (False, True):
            shift = result = 0
            while True:
                b = ord(encoded[index]) - 63
                index += 1
                result |= (b & 0x1F) << shift
                shift += 5
                if b < 0x20:
                    break
            delta = ~(result >> 1) if result & 1 else (result >> 1)
            if is_lng:
                lng += delta
            else:
                lat += delta
        coords.append([round(lng / 1e5, 6), round(lat / 1e5, 6)])
    return coords


def _haversine_m(a: list[float], b: list[float]) -> float:
    lon1, lat1, lon2, lat2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = math.sin((lat2 - lat1) / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(h))


def _level_from_ratio(ratio: float) -> str:
    if ratio < 1.2:
        return "NORMAL"
    if ratio < 1.6:
        return "SLOW"
    return "TRAFFIC_JAM"


def _summary(duration_s: float, static_s: float, dist_m: float) -> dict[str, Any]:
    ratio = duration_s / static_s if static_s > 0 else 1.0
    return {
        "distance_km": round(dist_m / 1000, 2),
        "duration_min": round(duration_s / 60, 1),
        "static_min": round(static_s / 60, 1),
        "delay_min": round(max(0.0, duration_s - static_s) / 60, 1),
        "ratio": round(ratio, 2),
        "avg_kmh": round((dist_m / 1000) / (duration_s / 3600), 1) if duration_s > 0 else None,
        "level": _level_from_ratio(ratio),
    }


def _now_iso() -> str:
    return datetime.now(PKT).isoformat(timespec="seconds")


# ------------------------------------------------------------------------------
# Google: computeRoutes with traffic on polyline
# ------------------------------------------------------------------------------
def _latlng(lat: float, lon: float) -> dict:
    return {"location": {"latLng": {"latitude": lat, "longitude": lon}}}


def google_route(from_lat: float, from_lon: float, to_lat: float, to_lon: float) -> dict[str, Any]:
    data = _post_json(
        ROUTES_URL,
        {
            "origin": _latlng(from_lat, from_lon),
            "destination": _latlng(to_lat, to_lon),
            "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_AWARE_OPTIMAL",
            "extraComputations": ["TRAFFIC_ON_POLYLINE"],
            "languageCode": "en-US",
            "units": "METRIC",
        },
        "routes.duration,routes.staticDuration,routes.distanceMeters,"
        "routes.polyline.encodedPolyline,routes.travelAdvisory.speedReadingIntervals",
    )
    routes = data.get("routes") or []
    if not routes:
        raise GoogleError("Google returned no route for this pair.")
    r = routes[0]
    coords = decode_polyline(r["polyline"]["encodedPolyline"])
    segments = []
    for iv in (r.get("travelAdvisory") or {}).get("speedReadingIntervals", []):
        # proto3 omits zero-valued fields, so a missing start index means 0
        s = int(iv.get("startPolylinePointIndex", 0))
        e = int(iv.get("endPolylinePointIndex", len(coords) - 1))
        if e > s:
            segments.append({"level": iv.get("speed", "NORMAL"), "coordinates": coords[s : e + 1]})
    if not segments:
        segments = [{"level": "NORMAL", "coordinates": coords}]

    out = _summary(_secs(r.get("duration")), _secs(r.get("staticDuration")), float(r.get("distanceMeters", 0)))
    out.update({"coordinates": coords, "segments": segments})
    return out


def google_matrix(origins: list[tuple[float, float]], dest: tuple[float, float]) -> list[Optional[dict]]:
    data = _post_json(
        MATRIX_URL,
        {
            "origins": [{"waypoint": _latlng(*o)} for o in origins],
            "destinations": [{"waypoint": _latlng(*dest)}],
            "travelMode": "DRIVE",
            "routingPreference": "TRAFFIC_AWARE",
        },
        "originIndex,destinationIndex,duration,staticDuration,distanceMeters,condition",
    )
    out: list[Optional[dict]] = [None] * len(origins)
    for el in data if isinstance(data, list) else []:
        i = int(el.get("originIndex", 0))
        if el.get("condition") != "ROUTE_EXISTS" or not (0 <= i < len(origins)):
            continue
        out[i] = _summary(_secs(el.get("duration")), _secs(el.get("staticDuration")), float(el.get("distanceMeters", 0)))
    return out


# ------------------------------------------------------------------------------
# Simulated model (no key): Islamabad rush-hour profile over engine geometry
# ------------------------------------------------------------------------------
def _rush_factor(dt: datetime) -> float:
    """Congestion multiplier on free-flow time for a given local time."""
    h = dt.hour + dt.minute / 60
    def bump(center, width, height):
        return height * math.exp(-((h - center) ** 2) / (2 * width ** 2))
    base = 1.05 + bump(8.75, 0.9, 0.65) + bump(13.75, 0.8, 0.30) + bump(17.9, 1.2, 0.80)
    if dt.weekday() == 6:  # Sunday: lighter
        base = 1 + (base - 1) * 0.45
    elif dt.weekday() == 4 and 12.5 <= h <= 14.5:  # Friday prayers
        base += 0.25
    return base


def _seeded(*parts: Any) -> random.Random:
    return random.Random(int(hashlib.md5("|".join(map(str, parts)).encode()).hexdigest()[:12], 16))


def _sim_segments(key: str, coords: list, base_ratio: float) -> tuple[list[dict], float]:
    """Split a line into ~400 m chunks and give each a congestion level. Returns (segments, mean_ratio)."""
    bucket = int(time.time() // 300)  # changes every 5 minutes
    rng = _seeded(key, bucket)
    segments, chunk, acc, ratios, weights = [], [coords[0]], 0.0, [], []
    target = rng.uniform(300, 600)
    hotspot = rng.random()  # where along the corridor the worst jam sits (0..1)
    total = sum(_haversine_m(a, b) for a, b in zip(coords, coords[1:])) or 1.0
    walked = 0.0
    for a, b in zip(coords, coords[1:]):
        d = _haversine_m(a, b)
        chunk.append(b)
        acc += d
        walked += d
        if acc >= target or b is coords[-1]:
            pos = walked / total
            local = base_ratio * (1 + 0.55 * math.exp(-((pos - hotspot) ** 2) / 0.02)) * rng.uniform(0.85, 1.15)
            local = max(1.0, local)
            segments.append({"level": _level_from_ratio(local), "coordinates": chunk})
            ratios.append(local)
            weights.append(acc)
            chunk, acc, target = [b], 0.0, rng.uniform(300, 600)
    if len(chunk) > 1:
        segments.append({"level": _level_from_ratio(base_ratio), "coordinates": chunk})
        ratios.append(base_ratio)
        weights.append(acc)
    w = sum(weights) or 1.0
    return segments, sum(r * wt for r, wt in zip(ratios, weights)) / w


def sim_route(key: str, from_lat: float, from_lon: float, to_lat: float, to_lon: float) -> dict[str, Any]:
    if _router is None:
        raise GoogleError("No router available for simulation.")
    res = _router(from_lat, from_lon, to_lat, to_lon)
    if not res:
        raise GoogleError("Corridor endpoints are off the road network.")
    coords, time_s, dist_m = res
    rng = _seeded(key, "corridor-weight")
    base = 1 + (_rush_factor(datetime.now(PKT)) - 1) * rng.uniform(0.6, 1.35)
    segments, mean_ratio = _sim_segments(key, coords, base)
    out = _summary(time_s * mean_ratio, time_s, dist_m)
    out.update({"coordinates": coords, "segments": segments})
    return out


# ------------------------------------------------------------------------------
# Public API used by FastAPI
# ------------------------------------------------------------------------------
_cache_lock = threading.Lock()
_corridor_cache: dict[str, Any] = {"at": 0.0, "data": None}


def corridors_report(force: bool = False) -> dict[str, Any]:
    with _cache_lock:
        if not force and _corridor_cache["data"] and time.time() - _corridor_cache["at"] < CACHE_TTL_S:
            return _corridor_cache["data"]

    src = provider()
    corridors = load_corridors()

    def one(c: dict) -> dict:
        (flat, flon), (tlat, tlon) = c["from"], c["to"]
        try:
            r = google_route(flat, flon, tlat, tlon) if src == "google" else sim_route(c["id"], flat, flon, tlat, tlon)
            return {"id": c["id"], "name": c["name"], "label": c.get("label", ""), "ok": True, **r}
        except GoogleError as e:
            return {"id": c["id"], "name": c["name"], "label": c.get("label", ""), "ok": False, "error": str(e)}

    with ThreadPoolExecutor(max_workers=6) as pool:
        results = list(pool.map(one, corridors))

    ok = [r for r in results if r["ok"]]
    errors = [r["error"] for r in results if not r["ok"]]
    data = {
        "source": src,
        "updated_at": _now_iso(),
        "ttl_s": CACHE_TTL_S,
        "corridors": sorted(ok, key=lambda r: -r["delay_min"]),
        "failed": [{"id": r["id"], "name": r["name"], "error": r["error"]} for r in results if not r["ok"]],
        "summary": {
            "monitored": len(results),
            "jammed": sum(1 for r in ok if r["level"] == "TRAFFIC_JAM"),
            "slow": sum(1 for r in ok if r["level"] == "SLOW"),
            "total_delay_min": round(sum(r["delay_min"] for r in ok), 1),
            "city_index": round(sum(r["ratio"] for r in ok) / len(ok), 2) if ok else None,
        },
    }
    if not ok and errors:
        data["error"] = errors[0]
    with _cache_lock:
        _corridor_cache.update(at=time.time(), data=data)
    return data


def route_traffic(from_lat: float, from_lon: float, to_lat: float, to_lon: float) -> dict[str, Any]:
    src = provider()
    key = f"route:{from_lat:.4f},{from_lon:.4f}>{to_lat:.4f},{to_lon:.4f}"
    r = google_route(from_lat, from_lon, to_lat, to_lon) if src == "google" else sim_route(key, from_lat, from_lon, to_lat, to_lon)
    return {"source": src, "updated_at": _now_iso(), **r}


def dispatch_eta(origins: list[tuple[float, float]], dest: tuple[float, float]) -> dict[str, Any]:
    src = provider()
    if src == "google":
        rows = google_matrix(origins, dest)
    else:
        factor = _rush_factor(datetime.now(PKT))
        rows = []
        for i, o in enumerate(origins):
            res = _router(o[0], o[1], dest[0], dest[1]) if _router else None
            if not res:
                rows.append(None)
                continue
            _, t, d = res
            ratio = max(1.0, 1 + (factor - 1) * _seeded("eta", i, o, int(time.time() // 300)).uniform(0.5, 1.5))
            rows.append(_summary(t * ratio, t, d))
    return {"source": src, "updated_at": _now_iso(), "results": rows}


# ------------------------------------------------------------------------------
# Map Tiles API: traffic raster overlay (proxied)
# ------------------------------------------------------------------------------
_tile_session: dict[str, Any] = {"token": None, "expiry": 0.0, "error": None}
_tile_cache: dict[tuple[int, int, int], tuple[float, bytes, str]] = {}
_tile_lock = threading.Lock()


def _session_token() -> str:
    with _tile_lock:
        if _tile_session["token"] and time.time() < _tile_session["expiry"] - 300:
            return _tile_session["token"]
        req = urllib.request.Request(
            f"{TILE_SESSION_URL}?key={urllib.parse.quote(API_KEY)}",
            data=json.dumps(
                {
                    "mapType": "roadmap",
                    "language": "en-US",
                    "region": "PK",
                    "layerTypes": ["layerTraffic"],
                    "overlay": True,
                    "highDpi": True,
                    "scale": "scaleFactor2x",
                }
            ).encode(),
            method="POST",
            headers={"Content-Type": "application/json"},
        )
        try:
            with urllib.request.urlopen(req, timeout=HTTP_TIMEOUT_S) as r:
                body = json.loads(r.read().decode())
        except urllib.error.HTTPError as e:
            msg = e.read().decode(errors="replace")[:300]
            _tile_session["error"] = msg
            raise GoogleError(f"Map Tiles session failed ({e.code}): {msg}") from e
        except urllib.error.URLError as e:
            raise GoogleError(f"Map Tiles API unreachable: {e.reason}") from e
        _tile_session.update(token=body["session"], expiry=float(body.get("expiry", time.time() + 3600)), error=None)
        return body["session"]


def traffic_tile(z: int, x: int, y: int) -> tuple[bytes, str]:
    if not API_KEY:
        raise GoogleError("No GOOGLE_MAPS_API_KEY configured.")
    k = (z, x, y)
    hit = _tile_cache.get(k)
    if hit and time.time() - hit[0] < TILE_TTL_S:
        return hit[1], hit[2]
    token = _session_token()
    url = TILE_URL.format(z=z, x=x, y=y) + f"?session={urllib.parse.quote(token)}&key={urllib.parse.quote(API_KEY)}"
    try:
        with urllib.request.urlopen(url, timeout=HTTP_TIMEOUT_S) as r:
            data, ctype = r.read(), r.headers.get("Content-Type", "image/png")
    except urllib.error.HTTPError as e:
        raise GoogleError(f"Tile {z}/{x}/{y} failed ({e.code})") from e
    except urllib.error.URLError as e:
        raise GoogleError(f"Map Tiles API unreachable: {e.reason}") from e
    if len(_tile_cache) > 2000:
        _tile_cache.clear()
    _tile_cache[k] = (time.time(), data, ctype)
    return data, ctype
