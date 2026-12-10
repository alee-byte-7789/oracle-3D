
import csv
import time
from pathlib import Path

import networkx as nx
import osmnx as ox


ROOT = Path(__file__).resolve().parents[1]

GRAPHML = ROOT / "data" / "raw" / "islamabad_drive.graphml"
PAIRS_FILE = ROOT / "tests" / "benchmark_pairs.csv"
OUTPUT_FILE = ROOT / "tests" / "benchmark_networkx_results.csv"

REPETITIONS = 5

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


def calculate_edge_weights(edge):

    length = float(edge.get("length", 0.0))

    if length <= 0.0 or length != length:
        length = 1.0

    highway = edge.get("highway", "other")

    if isinstance(highway, list):
        highway = highway[0] if highway else "other"

    speed_kmh = SPEED_KMH.get(highway, 30)
    speed_ms = speed_kmh * 1000.0 / 3600.0

    return length, length / speed_ms


def prepare_graph_weights(G):

    print("Precomputing NetworkX edge weights...")

    if G.is_multigraph():

        for u, v, key, data in G.edges(keys=True, data=True):

            distance, travel_time = calculate_edge_weights(data)

            data["oracle_distance"] = distance
            data["oracle_time"] = travel_time

    else:

        for u, v, data in G.edges(data=True):

            distance, travel_time = calculate_edge_weights(data)

            data["oracle_distance"] = distance
            data["oracle_time"] = travel_time

    print("Edge weights prepared.")


def load_pairs():

    pairs = []

    with open(PAIRS_FILE, "r", newline="") as file:

        reader = csv.DictReader(file)

        for row in reader:
            pairs.append((
                int(row["src"]),
                int(row["dst"])
            ))

    return pairs


def main():

    print("Loading GraphML...")

    G = ox.load_graphml(GRAPHML)

    scc = max(nx.strongly_connected_components(G), key=len)
    G = G.subgraph(scc).copy()

    node_ids = sorted(G.nodes)

    print(f"Reference graph: {len(node_ids)} nodes")

    # Prepare weights before starting algorithm timers.
    prepare_graph_weights(G)

    pairs = load_pairs()

    print(f"Loaded OD pairs: {len(pairs)}")
    print(f"Repetitions: {REPETITIONS}")

    configurations = [
        ("DISTANCE", "oracle_distance"),
        ("TIME", "oracle_time"),
    ]

    results = []

    print("\nStarting NetworkX benchmark...")

    for pair_id, (src_idx, dst_idx) in enumerate(pairs):

        osm_src = node_ids[src_idx]
        osm_dst = node_ids[dst_idx]

        for mode, weight_attribute in configurations:

            # Warm-up, excluded from measurements.
            nx.shortest_path_length(
                G, osm_src, osm_dst, weight=weight_attribute
            )

            for run in range(1, REPETITIONS + 1):

                start = time.perf_counter()

                cost = nx.shortest_path_length(
                    G, osm_src, osm_dst, weight=weight_attribute
                )

                elapsed_ms = (time.perf_counter() - start) * 1000.0

                results.append({
                    "pair_id": pair_id,
                    "src": src_idx,
                    "dst": dst_idx,
                    "algorithm": "NetworkX",
                    "mode": mode,
                    "run": run,
                    "elapsed_ms": elapsed_ms,
                    "optimized_cost": cost,
                    "found": 1
                })

        if (pair_id + 1) % 10 == 0:
            print(f"Processed {pair_id + 1} / {len(pairs)} pairs")

    # Write results after timing is complete.
    fieldnames = [
        "pair_id", "src", "dst", "algorithm",
        "mode", "run", "elapsed_ms",
        "optimized_cost", "found"
    ]

    with open(OUTPUT_FILE, "w", newline="") as file:

        writer = csv.DictWriter(file, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(results)

    print("\n========== NETWORKX BENCHMARK COMPLETE ==========")
    print(f"OD pairs: {len(pairs)}")
    print(f"Total measured runs: {len(results)}")

    for mode, _ in configurations:

        values = [
            row["elapsed_ms"]
            for row in results
            if row["mode"] == mode
        ]

        print(
            f"{mode} average runtime: "
            f"{sum(values) / len(values):.3f} ms/query"
        )

    print(f"Results saved to: {OUTPUT_FILE}")


if __name__ == "__main__":
    main()
