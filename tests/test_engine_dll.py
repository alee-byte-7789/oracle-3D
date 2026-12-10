import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from backend.api import engine

a, da = engine.snap(33.7295, 73.0372)   # Faisal Mosque (approx.)
b, db = engine.snap(33.7078, 73.0551)   # Centaurus Mall (approx.)
print(f"Start node {a} ({da:.0f} m from click) -> End node {b} ({db:.0f} m from click)\n")

print(f"{'algo':9} {'mode':9} {'km':>7} {'min':>7} {'explored':>9} {'ms':>8}")
for algo, mode in [("bfs", "distance"), ("dfs", "distance"),
                   ("dijkstra", "distance"), ("dijkstra", "time"),
                   ("astar", "distance"), ("astar", "time")]:
    r = engine.route(a, b, algo, mode)
    print(f"{algo:9} {mode:9} {r['distance_m']/1000:7.2f} {r['time_s']/60:7.2f} "
          f"{r['explored']:9d} {r['ms']:8.3f}")
    
    r = engine.route(a, a, "astar", "distance")      # start == goal: the trivial query
print(f"\nstart == goal: {r['explored']} node, {r['ms']:.3f} ms")

for algo in ("dijkstra", "astar"):
    ms = sum(engine.route(a, b, algo, "distance")["ms"] for _ in range(200)) / 200
    print(f"{algo}: {ms:.3f} ms avg over 200 warm runs")