import random
import subprocess
from pathlib import Path
import networkx as nx
import osmnx as ox

ROOT = Path(__file__).resolve().parents[1]
GRAPHML = ROOT / "data" / "raw" / "islamabad_drive.graphml"
BIN = ROOT / "data" / "processed" / "graph.bin"
EXE = ROOT / "engine" / "validate.exe"

print("Loading GraphML for reference...")
G = ox.load_graphml(GRAPHML)
scc = max(nx.strongly_connected_components(G), key=len)
G = G.subgraph(scc).copy()
node_ids = sorted(G.nodes)

random.seed(42)
pairs = [(random.randrange(len(node_ids)), random.randrange(len(node_ids))) for _ in range(100)]

print(f"Running 100 random OD pairs...\n")
max_delta = 0.0
mismatches = 0

for i, (src_idx, dst_idx) in enumerate(pairs):
    osm_src = node_ids[src_idx]
    osm_dst = node_ids[dst_idx]
    
    # NetworkX reference
    try:
        nx_dist = nx.shortest_path_length(G, osm_src, osm_dst, weight="length")
    except nx.NetworkXNoPath:
        nx_dist = float('inf')
        
    # C++ Engine
    out = subprocess.check_output([str(EXE), str(BIN), str(src_idx), str(dst_idx)], text=True)
    cpp_dist = float(out.strip().split("=")[1])
    
    if nx_dist == float('inf') and cpp_dist == float('inf'):
        continue
        
    delta = abs(nx_dist - cpp_dist)
    if delta > max_delta:
        max_delta = delta
        
    if delta > 0.01: # 1 cm tolerance (due to float vs double)
        mismatches += 1
        print(f"❌ Mismatch pair {i}: NX={nx_dist:.4f} CPP={cpp_dist:.4f} Δ={delta:.4f}")

print(f"\nResults: {100 - mismatches}/100 pairs matched.")
print(f"Max difference: {max_delta:.6f} meters")
if mismatches == 0:
    print("✅ SUCCESS: C++ Dijkstra perfectly matches NetworkX.")