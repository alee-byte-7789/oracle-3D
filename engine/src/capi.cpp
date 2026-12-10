#include "../include/Graph.h"
#include "../include/Algorithms.h"
#include "../include/SpatialIndex.h"

#include <algorithm>
#include <chrono>
#include <vector>
#include <cstdint>

#ifdef _WIN32
#define ORACLE_API extern "C" __declspec(dllexport)
#else
#define ORACLE_API extern "C"
#endif

static Graph g_graph;
static SpatialIndex g_index;
static bool g_loaded = false;

// Returns 1 on success, 0 on failure
ORACLE_API int oracle_load(const char* path) {
    g_graph = Graph();
    g_loaded = g_graph.loadBinary(path);
    if (g_loaded) g_index.build(g_graph);
    return g_loaded ? 1 : 0;
}

ORACLE_API uint32_t oracle_node_count() {
    return g_loaded ? g_graph.nodeCount() : 0;
}

// Nearest road node to a lat/lon. Returns 1 on success.
ORACLE_API int oracle_snap(double lat, double lon, uint32_t* out_node, double* out_dist_m) {
    if (!g_loaded) return 0;
    *out_node = g_index.nearest(lat, lon, out_dist_m);
    return 1;
}

// algo: 0 BFS, 1 DFS, 2 Dijkstra, 3 A*      mode: 0 distance, 1 time
// stats: [0] distance_m  [1] time_s  [2] nodes explored  [3] elapsed ms
// Returns number of nodes in the path, 0 if no path, -1 bad input, -2 buffer too small.
ORACLE_API int oracle_route(uint32_t start, uint32_t goal, int algo, int mode,
                            uint32_t* out_nodes, int max_nodes, double* stats) {
    if (!g_loaded || start >= g_graph.nodeCount() || goal >= g_graph.nodeCount()) return -1;
    CostMode m = (mode == 0) ? CostMode::DISTANCE : CostMode::TIME;

    auto t0 = std::chrono::steady_clock::now();
    SearchResult r;
    if      (algo == 0) r = BFS(g_graph, start, goal);
    else if (algo == 1) r = DFS(g_graph, start, goal);
    else if (algo == 2) r = Dijkstra(g_graph, start, goal, m);
    else if (algo == 3) r = AStar(g_graph, start, goal, m);
    else return -1;
    double ms = std::chrono::duration<double, std::milli>(std::chrono::steady_clock::now() - t0).count();

    stats[0] = stats[1] = 0.0;
    stats[2] = r.nodes_explored;
    stats[3] = ms;
    if (!r.found) return 0;
    if (static_cast<int>(r.path.size()) > max_nodes) return -2;

    for (size_t i = 0; i < r.path.size(); i++) out_nodes[i] = r.path[i];
    for (const Edge& e : r.path_edges) {      // one Edge per step, as your output shows
        stats[0] += e.length_m;
        stats[1] += e.travel_time_s;
    }
    return static_cast<int>(r.path.size());
}
// Same as oracle_route, but also records the exploration order.
// out_events receives up to max_events entries (node, or node | 0x80000000 for "discovered").
// *out_event_count is set to the TOTAL number of events (may exceed max_events = truncated).
ORACLE_API int oracle_route_traced(uint32_t start, uint32_t goal, int algo, int mode,
                                   uint32_t* out_nodes, int max_nodes, double* stats,
                                   uint32_t* out_events, int max_events, int* out_event_count) {
    std::vector<uint32_t> trace;
    trace.reserve(1 << 16);
    setSearchTrace(&trace);
    int n = oracle_route(start, goal, algo, mode, out_nodes, max_nodes, stats);
    setSearchTrace(nullptr);
    *out_event_count = static_cast<int>(trace.size());
    int m = std::min(static_cast<int>(trace.size()), max_events);
    for (int i = 0; i < m; i++) out_events[i] = trace[i];
    return n;
}
