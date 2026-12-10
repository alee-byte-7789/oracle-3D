#pragma once

#include "Graph.h"
#include <vector>
#include <cstdint>

struct SearchResult {
    bool found = false;
    std::vector<uint32_t> path;
    std::vector<Edge> path_edges;
    uint32_t nodes_explored = 0;
    double total_cost = 0.0;
};

// Optional exploration trace (for visualisation). When set, every algorithm appends:
//   node                 -> node was expanded (popped / settled)
//   node | TRACE_DISCOVER -> node was first discovered (entered the frontier)
// Thread-local, so concurrent searches never share a buffer. nullptr = tracing off (default).
constexpr uint32_t TRACE_DISCOVER = 0x80000000u;
void setSearchTrace(std::vector<uint32_t>* trace);

enum class CostMode {
    DISTANCE,
    TIME
};

SearchResult BFS(const Graph& graph, uint32_t start, uint32_t goal);

SearchResult DFS(const Graph& graph, uint32_t start, uint32_t goal);

SearchResult Dijkstra(
    const Graph& graph,
    uint32_t start,
    uint32_t goal,
    CostMode mode
);

SearchResult AStar(
    const Graph& graph,
    uint32_t start,
    uint32_t goal,
    CostMode mode
);