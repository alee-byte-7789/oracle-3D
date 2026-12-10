import pickle
from pathlib import Path

import osmnx as ox

ROOT = Path(__file__).resolve().parents[2]
RAW = ROOT / "data" / "raw" / "islamabad_drive.graphml"
OUT = ROOT / "data" / "processed" / "edge_geometry.pkl"

G = ox.load_graphml(RAW)

# Between two nodes there can be parallel edges: keep the shortest one, as routing does
best = {}   # (osm_u, osm_v) -> (length, coords or None)
for u, v, d in G.edges(data=True):
    key = (int(u), int(v))
    length = float(d.get("length", 0.0))
    if key in best and best[key][0] <= length:
        continue
    geom = d.get("geometry")
    coords = [(round(x, 6), round(y, 6)) for x, y in geom.coords] if geom is not None else None
    best[key] = (length, coords)

# Straight edges have no geometry: the API falls back to the two node positions
geometry = {k: c for k, (_, c) in best.items() if c is not None}

with open(OUT, "wb") as f:
    pickle.dump(geometry, f)
print(f"{len(best)} edges, {len(geometry)} with curved geometry -> {OUT}")