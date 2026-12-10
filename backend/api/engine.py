import ctypes
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
DLL_PATH = ROOT / "engine" / ("oracle_engine.dll" if sys.platform == "win32" else "liboracle_engine.so")
GRAPH_PATH = ROOT / "data" / "processed" / "graph.bin"

ALGOS = {"bfs": 0, "dfs": 1, "dijkstra": 2, "astar": 3}
MODES = {"distance": 0, "time": 1}

_lib = ctypes.CDLL(str(DLL_PATH))

_lib.oracle_load.argtypes = [ctypes.c_char_p]
_lib.oracle_load.restype = ctypes.c_int
_lib.oracle_node_count.restype = ctypes.c_uint32
_lib.oracle_snap.argtypes = [ctypes.c_double, ctypes.c_double,
                             ctypes.POINTER(ctypes.c_uint32), ctypes.POINTER(ctypes.c_double)]
_lib.oracle_snap.restype = ctypes.c_int
_lib.oracle_route.argtypes = [ctypes.c_uint32, ctypes.c_uint32, ctypes.c_int, ctypes.c_int,
                              ctypes.POINTER(ctypes.c_uint32), ctypes.c_int,
                              ctypes.POINTER(ctypes.c_double)]
_lib.oracle_route.restype = ctypes.c_int

# Exploration tracing (added for the algorithm visualiser). Older DLL builds don't export it.
HAS_TRACE = hasattr(_lib, "oracle_route_traced")
if HAS_TRACE:
    _lib.oracle_route_traced.argtypes = [ctypes.c_uint32, ctypes.c_uint32, ctypes.c_int, ctypes.c_int,
                                         ctypes.POINTER(ctypes.c_uint32), ctypes.c_int,
                                         ctypes.POINTER(ctypes.c_double),
                                         ctypes.POINTER(ctypes.c_uint32), ctypes.c_int,
                                         ctypes.POINTER(ctypes.c_int)]
    _lib.oracle_route_traced.restype = ctypes.c_int

if not _lib.oracle_load(str(GRAPH_PATH).encode()):
    raise RuntimeError(f"Could not load {GRAPH_PATH}")
NUM_NODES = _lib.oracle_node_count()


def snap(lat, lon):
    """Nearest road node to a lat/lon -> (node_index, distance_m)."""
    node = ctypes.c_uint32()
    dist = ctypes.c_double()
    _lib.oracle_snap(lat, lon, ctypes.byref(node), ctypes.byref(dist))
    return node.value, dist.value


def route(start, goal, algo="astar", mode="time"):
    buf = (ctypes.c_uint32 * NUM_NODES)()     # per call, so concurrent requests don't clash
    stats = (ctypes.c_double * 4)()
    n = _lib.oracle_route(start, goal, ALGOS[algo], MODES[mode], buf, NUM_NODES, stats)
    if n < 0:
        raise ValueError(f"oracle_route failed with code {n}")
    return {
        "found": n > 0,
        "nodes": list(buf[:n]),
        "distance_m": stats[0],
        "time_s": stats[1],
        "explored": int(stats[2]),
        "ms": stats[3],
    }

TRACE_DISCOVER = 0x80000000


def route_traced(start, goal, algo="astar", mode="time", max_events=200_000):
    """Like route(), plus the real exploration order from the C++ search.

    events: list of (node_index, kind) where kind is "discover" (entered frontier) or "expand" (settled).
    """
    if not HAS_TRACE:
        raise RuntimeError("Engine build has no tracing support — rebuild oracle_engine.dll from the current sources.")
    buf = (ctypes.c_uint32 * NUM_NODES)()
    stats = (ctypes.c_double * 4)()
    ev = (ctypes.c_uint32 * max_events)()
    total = ctypes.c_int()
    n = _lib.oracle_route_traced(start, goal, ALGOS[algo], MODES[mode], buf, NUM_NODES, stats,
                                 ev, max_events, ctypes.byref(total))
    if n < 0:
        raise ValueError(f"oracle_route_traced failed with code {n}")
    m = min(total.value, max_events)
    raw = ev[:m]
    return {
        "found": n > 0,
        "nodes": list(buf[:n]),
        "distance_m": stats[0],
        "time_s": stats[1],
        "explored": int(stats[2]),
        "ms": stats[3],
        "events": raw,
        "events_total": total.value,
    }
