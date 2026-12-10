from pathlib import Path
import networkx as nx
import osmnx as ox

ROOT = Path(__file__).resolve().parents[2]
RAW_DIR = ROOT / "data" / "raw"
PROCESSED_DIR = ROOT / "data" / "processed"
RAW_DIR.mkdir(parents=True, exist_ok=True)
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)

# (west, south, east, north)
bbox = (72.85, 33.55, 73.20, 33.78)

print("Downloading Islamabad road network...")
G = ox.graph_from_bbox(bbox=bbox, network_type="drive",
                       simplify=True, retain_all=True)

# Add speed (km/h) and travel_time (seconds) to every edge
G = ox.add_edge_speeds(G)
G = ox.add_edge_travel_times(G)

print("Nodes:", len(G.nodes))
print("Edges:", len(G.edges))

# Connectivity check: routing only makes sense inside one strongly connected piece
scc = list(nx.strongly_connected_components(G))
largest = max(scc, key=len)
print("Strongly connected components:", len(scc))
print("Largest component:", len(largest), "nodes")

ox.io.save_graphml(G, filepath=RAW_DIR / "islamabad_drive.graphml")

# GeoJSON export (list-valued attributes must become strings)
nodes, edges = ox.graph_to_gdfs(G)
nodes = nodes.reset_index()
edges = edges.reset_index()
for col in edges.columns:
    if col != "geometry" and edges[col].map(lambda x: isinstance(x, list)).any():
        edges[col] = edges[col].astype(str)

nodes.to_file(PROCESSED_DIR / "islamabad_nodes.geojson", driver="GeoJSON")
edges.to_file(PROCESSED_DIR / "islamabad_edges.geojson", driver="GeoJSON")
print("Done. Files written to data/raw and data/processed")