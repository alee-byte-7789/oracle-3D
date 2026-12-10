"""
Export the largest SCC of the Islamabad road network to a compact binary format
for fast loading in C++.

Format (little-endian):
  Header:
    magic          : 8 bytes  ("ORACLE01")
    num_nodes      : uint32
    num_edges      : uint32
  Nodes (num_nodes entries, sorted by node index):
    osm_id         : int64
    lat            : float64
    lon            : float64
  Edges (num_edges entries, sorted by source index):
    from_idx       : uint32
    to_idx         : uint32
    length_m       : float32
    travel_time_s  : float32
    road_class     : uint8   (encoded enum)
"""
import json
import struct
from pathlib import Path

import networkx as nx
import osmnx as ox

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "islamabad_drive.graphml"
OUT_BIN = ROOT / "data" / "processed" / "graph.bin"
OUT_META = ROOT / "data" / "processed" / "graph.meta.json"

# Speed assumptions by OSM highway class (km/h). Tune later.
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
ROAD_CLASS_ENUM = {name: i for i, name in enumerate(SPEED_KMH.keys())}
ROAD_CLASS_ENUM["other"] = len(ROAD_CLASS_ENUM)

def speed_for(highway):
    if isinstance(highway, list):
        highway = highway[0]
    return SPEED_KMH.get(highway, 30)

def road_class_for(highway):
    if isinstance(highway, list):
        highway = highway[0]
    return ROAD_CLASS_ENUM.get(highway, ROAD_CLASS_ENUM["other"])

def main():
    print("Loading GraphML...")
    G = ox.load_graphml(RAW)
    print(f"  loaded: {len(G.nodes)} nodes, {len(G.edges)} edges")

    print("Finding largest strongly connected component...")
    sccs = list(nx.strongly_connected_components(G))
    largest = max(sccs, key=len)
    G = G.subgraph(largest).copy()
    print(f"  SCC nodes: {len(G.nodes)}  edges: {len(G.edges)}")

    # Stable node ordering by OSM id so indices are deterministic
    node_ids = sorted(G.nodes)
    idx_of = {nid: i for i, nid in enumerate(node_ids)}
    print(f"  node index range: 0..{len(node_ids)-1}")

    # Prepare node records
    nodes_rec = []
    for nid in node_ids:
        d = G.nodes[nid]
        nodes_rec.append((int(nid), float(d["y"]), float(d["x"])))  # lat, lon

    # Prepare edge records
    edges_rec = []
    skipped = 0
    for u, v, d in G.edges(data=True):
        if u not in idx_of or v not in idx_of:
            skipped += 1
            continue
        length = float(d.get("length", 0.0))
        if length <= 0.0 or length != length:  # zero or NaN
            length = 1.0  # tiny floor so time is finite
        hw = d.get("highway", "other")
        speed_ms = speed_for(hw) * 1000.0 / 3600.0
        travel_time = length / speed_ms
        edges_rec.append((
            idx_of[u], idx_of[v],
            length,
            travel_time,
            road_class_for(hw),
        ))
    print(f"  edges written: {len(edges_rec)}  (skipped: {skipped})")

    # Sort edges by from_idx for cache-friendly adjacency building in C++
    edges_rec.sort(key=lambda e: (e[0], e[1]))

    # Write binary
    print(f"Writing {OUT_BIN} ...")
    with open(OUT_BIN, "wb") as f:
        f.write(b"ORACLE01")
        f.write(struct.pack("<II", len(nodes_rec), len(edges_rec)))
        for nid, lat, lon in nodes_rec:
            f.write(struct.pack("<qdd", nid, lat, lon))
        for u, v, length, tt, rc in edges_rec:
            f.write(struct.pack("<IIffB", u, v, length, tt, rc))
    size_mb = OUT_BIN.stat().st_size / (1024 * 1024)
    print(f"  wrote {size_mb:.2f} MB")

    # Sidecar metadata
    meta = {
        "source": str(RAW.name),
        "num_nodes": len(nodes_rec),
        "num_edges": len(edges_rec),
        "scc_component_size": len(nodes_rec),
        "road_classes": ROAD_CLASS_ENUM,
        "speed_kmh": SPEED_KMH,
    }
    OUT_META.write_text(json.dumps(meta, indent=2))
    print(f"Metadata: {OUT_META}")
    print("Done.")

if __name__ == "__main__":
    main()