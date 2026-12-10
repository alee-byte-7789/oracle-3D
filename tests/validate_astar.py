import random
import subprocess
from pathlib import Path

import networkx as nx
import osmnx as ox


ROOT = Path(__file__).resolve().parents[1]

GRAPHML = ROOT / "data" / "raw" / "islamabad_drive.graphml"
BIN = ROOT / "data" / "processed" / "graph.bin"
EXE = ROOT / "engine" / "validate_astar.exe"


# Same speed assumptions as export_binary.py
SPEED_KMH = {
    "motorway": 100, "motorway_link": 60,
    "trunk": 80, "trunk_link": 50,
    "primary": 60, "primary_link": 40,
    "secondary": 50, "secondary_link": 35,
    "tertiary": 40, "tertiary_link": 30,
    "residential": 30, "living_street": 20,
    "unclassified": 30, "service": 15,
    "road": 30,
}


def get_edge_cost(data, mode):

    # MultiDiGraph: data contains multiple keyed edge dictionaries.
    # DiGraph: data directly contains the edge attributes.
    if "length" in data:
        edge_records = [data]
    else:
        edge_records = list(data.values())

    best_cost = float("inf")

    for edge in edge_records:

        length = float(edge.get("length", 0.0))

        # Match exporter behavior: floor zero/NaN lengths to 1 metre
        if length <= 0.0 or length != length:
            length = 1.0

        highway = edge.get("highway", "other")

        if isinstance(highway, list):
            highway = highway[0] if highway else "other"

        speed_kmh = SPEED_KMH.get(highway, 30)
        speed_ms = speed_kmh * 1000.0 / 3600.0

        if mode == "distance":
            cost = length
        else:
            cost = length / speed_ms

        best_cost = min(best_cost, cost)

    return best_cost


def nx_weight_distance(u, v, data):
    return get_edge_cost(data, "distance")


def nx_weight_time(u, v, data):
    return get_edge_cost(data, "time")


def run_cpp(src, dst):

    out = subprocess.check_output(
        [str(EXE), str(BIN), str(src), str(dst)],
        text=True
    )

    results = {}

    for line in out.strip().splitlines():

        if "=" in line:
            key, value = line.split("=", 1)
            results[key] = float(value)

    return results


print("Loading GraphML for reference...")

G = ox.load_graphml(GRAPHML)

scc = max(nx.strongly_connected_components(G), key=len)
G = G.subgraph(scc).copy()

node_ids = sorted(G.nodes)

print(f"Reference graph: {len(node_ids)} nodes")

random.seed(42)

pairs = [
    (random.randrange(len(node_ids)), random.randrange(len(node_ids)))
    for _ in range(100)
]

print("Running 100 random OD pairs for both A* modes...\n")

max_dist_delta = 0.0
max_time_delta = 0.0

dist_mismatches = 0
time_mismatches = 0

TOLERANCE = 0.01  # 0.01 metres / seconds


for i, (src_idx, dst_idx) in enumerate(pairs):

    osm_src = node_ids[src_idx]
    osm_dst = node_ids[dst_idx]

    # NetworkX distance reference
    try:
        nx_dist = nx.shortest_path_length(
            G,
            osm_src,
            osm_dst,
            weight=nx_weight_distance
        )
    except nx.NetworkXNoPath:
        nx_dist = float("inf")

    # NetworkX travel-time reference
    try:
        nx_time = nx.shortest_path_length(
            G,
            osm_src,
            osm_dst,
            weight=nx_weight_time
        )
    except nx.NetworkXNoPath:
        nx_time = float("inf")

    # C++ A*
    cpp = run_cpp(src_idx, dst_idx)

    cpp_dist = cpp["DIST_M"]
    cpp_time = cpp["TIME_S"]

    # ---------- DISTANCE ----------

    if nx_dist == float("inf") and cpp_dist == float("inf"):
        dist_delta = 0.0
    else:
        dist_delta = abs(nx_dist - cpp_dist)

    max_dist_delta = max(max_dist_delta, dist_delta)

    if dist_delta > TOLERANCE:
        dist_mismatches += 1

        print(
            f"❌ DIST pair {i}: "
            f"NX={nx_dist:.6f} CPP={cpp_dist:.6f} "
            f"Δ={dist_delta:.6f}"
        )

    # ---------- TIME ----------

    if nx_time == float("inf") and cpp_time == float("inf"):
        time_delta = 0.0
    else:
        time_delta = abs(nx_time - cpp_time)

    max_time_delta = max(max_time_delta, time_delta)

    if time_delta > TOLERANCE:
        time_mismatches += 1

        print(
            f"❌ TIME pair {i}: "
            f"NX={nx_time:.6f} CPP={cpp_time:.6f} "
            f"Δ={time_delta:.6f}"
        )


print("\n========== A* VALIDATION ==========")

print(
    f"Distance: {100 - dist_mismatches}/100 matched"
)
print(
    f"Maximum distance difference: "
    f"{max_dist_delta:.6f} meters"
)

print(
    f"Time: {100 - time_mismatches}/100 matched"
)
print(
    f"Maximum time difference: "
    f"{max_time_delta:.6f} seconds"
)

if dist_mismatches == 0 and time_mismatches == 0:

    print("\n✅ SUCCESS: A* matches NetworkX in both modes.")

else:

    print("\n❌ VALIDATION FAILED: mismatches detected.")