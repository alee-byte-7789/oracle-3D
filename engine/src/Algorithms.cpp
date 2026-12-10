
#include "../include/Algorithms.h"

#include <queue>
#include <stack>
#include <vector>
#include <algorithm>
#include <functional>
#include <limits>
#include <cmath>

// ================= EXPLORATION TRACE =================

static thread_local std::vector<uint32_t>* g_trace = nullptr;

void setSearchTrace(std::vector<uint32_t>* trace) { g_trace = trace; }

static inline void traceExpand(uint32_t n)   { if (g_trace) g_trace->push_back(n); }
static inline void traceDiscover(uint32_t n) { if (g_trace) g_trace->push_back(n | TRACE_DISCOVER); }

// ================= PATH RECONSTRUCTION =================

// Reconstruct an unweighted path (BFS / DFS)
// Records the exact edges selected during traversal
static void reconstructUnweightedRoute(
    SearchResult& result,
    const std::vector<int64_t>& parent,
    const std::vector<Edge>& parentEdge,
    uint32_t start,
    uint32_t goal
) {
    uint32_t current = goal;

    while (current != start) {

        if (parent[current] == -1) {
            result.found = false;
            result.path.clear();
            result.path_edges.clear();
            return;
        }

        result.path.push_back(current);
        result.path_edges.push_back(parentEdge[current]);

        current = static_cast<uint32_t>(parent[current]);
    }

    result.path.push_back(start);

    std::reverse(result.path.begin(), result.path.end());
    std::reverse(result.path_edges.begin(), result.path_edges.end());
}


// Reconstruct weighted route (Dijkstra / A*)
static void reconstructWeightedRoute(
    SearchResult& result,
    const std::vector<int64_t>& parent,
    const std::vector<Edge>& parentEdge,
    uint32_t start,
    uint32_t goal
) {
    uint32_t current = goal;

    while (current != start) {

        if (parent[current] == -1) {
            result.found = false;
            result.path.clear();
            result.path_edges.clear();
            return;
        }

        result.path.push_back(current);
        result.path_edges.push_back(parentEdge[current]);

        current = static_cast<uint32_t>(parent[current]);
    }

    result.path.push_back(start);

    std::reverse(result.path.begin(), result.path.end());
    std::reverse(result.path_edges.begin(), result.path_edges.end());
}


// ================= BFS =================

SearchResult BFS(const Graph& graph, uint32_t start, uint32_t goal) {

    SearchResult result;

    uint32_t n = graph.nodeCount();

    if (start >= n || goal >= n)
        return result;

    std::vector<bool> visited(n, false);
    std::vector<int64_t> parent(n, -1);
    std::vector<Edge> parentEdge(n);

    std::queue<uint32_t> q;

    visited[start] = true;
    traceDiscover(start);
    q.push(start);

    while (!q.empty()) {

        uint32_t current = q.front();
        q.pop();

        result.nodes_explored++;
        traceExpand(current);

        if (current == goal) {
            result.found = true;
            break;
        }

        for (const Edge& edge : graph.adj[current]) {

            uint32_t next = edge.to;

            if (!visited[next]) {

                visited[next] = true;
                traceDiscover(next);
                parent[next] = current;
                parentEdge[next] = edge;

                q.push(next);
            }
        }
    }

    if (result.found) {
        reconstructUnweightedRoute(
            result,
            parent,
            parentEdge,
            start,
            goal
        );
    }

    return result;
}


// ================= DFS =================

SearchResult DFS(const Graph& graph, uint32_t start, uint32_t goal) {

    SearchResult result;

    uint32_t n = graph.nodeCount();

    if (start >= n || goal >= n)
        return result;

    std::vector<bool> visited(n, false);
    std::vector<int64_t> parent(n, -1);
    std::vector<Edge> parentEdge(n);

    std::stack<uint32_t> st;

    visited[start] = true;
    traceDiscover(start);
    st.push(start);

    while (!st.empty()) {

        uint32_t current = st.top();
        st.pop();

        result.nodes_explored++;
        traceExpand(current);

        if (current == goal) {
            result.found = true;
            break;
        }

        for (const Edge& edge : graph.adj[current]) {

            uint32_t next = edge.to;

            if (!visited[next]) {

                visited[next] = true;
                traceDiscover(next);
                parent[next] = current;
                parentEdge[next] = edge;

                st.push(next);
            }
        }
    }

    if (result.found) {
        reconstructUnweightedRoute(
            result,
            parent,
            parentEdge,
            start,
            goal
        );
    }

    return result;
}


// ================= DIJKSTRA =================

SearchResult Dijkstra(
    const Graph& graph,
    uint32_t start,
    uint32_t goal,
    CostMode mode
) {

    SearchResult result;

    uint32_t n = graph.nodeCount();

    if (start >= n || goal >= n)
        return result;

    const double INF = std::numeric_limits<double>::infinity();

    std::vector<double> dist(n, INF);
    std::vector<int64_t> parent(n, -1);
    std::vector<Edge> parentEdge(n);
    std::vector<bool> visited(n, false);

    std::priority_queue<
        std::pair<double, uint32_t>,
        std::vector<std::pair<double, uint32_t>>,
        std::greater<>
    > pq;

    dist[start] = 0.0;
    traceDiscover(start);
    pq.push({0.0, start});

    while (!pq.empty()) {

        auto [currentCost, current] = pq.top();
        pq.pop();

        // Ignore outdated queue entries
        if (visited[current])
            continue;

        visited[current] = true;
        result.nodes_explored++;
        traceExpand(current);

        if (current == goal)
            break;

        for (const Edge& edge : graph.adj[current]) {

            uint32_t next = edge.to;

            if (visited[next])
                continue;

            double weight;

            if (mode == CostMode::DISTANCE)
                weight = edge.length_m;
            else
                weight = edge.travel_time_s;

            double newCost = currentCost + weight;

            if (newCost < dist[next]) {

                if (dist[next] == INF) traceDiscover(next);

                dist[next] = newCost;
                parent[next] = current;
                parentEdge[next] = edge;

                pq.push({newCost, next});
            }
        }
    }

    if (!visited[goal])
        return result;

    result.found = true;
    result.total_cost = dist[goal];

    reconstructWeightedRoute(
        result,
        parent,
        parentEdge,
        start,
        goal
    );

    return result;
}


// ================= A* HEURISTIC =================

// Straight-line distance between two nodes using Haversine
static double haversineDistance(
    const Node& a,
    const Node& b
) {

    const double EARTH_RADIUS_M = 6371000.0;

    const double PI = 3.14159265358979323846;

    double lat1 = a.lat * PI / 180.0;
    double lat2 = b.lat * PI / 180.0;

    double dLat = lat2 - lat1;
    double dLon = (b.lon - a.lon) * PI / 180.0;

    double sinLat = std::sin(dLat / 2.0);
    double sinLon = std::sin(dLon / 2.0);

    double h =
        sinLat * sinLat +
        std::cos(lat1) * std::cos(lat2) *
        sinLon * sinLon;

    // Protect against floating-point rounding
    h = std::max(0.0, std::min(1.0, h));

    double centralAngle = 2.0 * std::asin(std::sqrt(h));

    return EARTH_RADIUS_M * centralAngle;
}


// Estimate remaining cost from current node to goal
static double heuristic(
    const Graph& graph,
    uint32_t current,
    uint32_t goal,
    CostMode mode
) {

    double straightDistance = haversineDistance(
        graph.nodes[current],
        graph.nodes[goal]
    );

    if (mode == CostMode::DISTANCE) {
        // Estimated remaining distance in metres
        return straightDistance;
    }

    // Estimated remaining time in seconds
    // Maximum assumed speed: 100 km/h
    const double MAX_SPEED_MPS = 100.0 * 1000.0 / 3600.0;

    return straightDistance / MAX_SPEED_MPS;
}


// ================= A* =================

SearchResult AStar(
    const Graph& graph,
    uint32_t start,
    uint32_t goal,
    CostMode mode
) {

    SearchResult result;

    uint32_t n = graph.nodeCount();

    if (start >= n || goal >= n)
        return result;

    const double INF = std::numeric_limits<double>::infinity();

    // gScore: actual accumulated cost
    std::vector<double> gScore(n, INF);

    // Parent information for route reconstruction
    std::vector<int64_t> parent(n, -1);
    std::vector<Edge> parentEdge(n);

    std::vector<bool> visited(n, false);

    // Priority queue stores (fScore, node)
    std::priority_queue<
        std::pair<double, uint32_t>,
        std::vector<std::pair<double, uint32_t>>,
        std::greater<>
    > pq;

    gScore[start] = 0.0;
    traceDiscover(start);

    double startH = heuristic(graph, start, goal, mode);

    pq.push({startH, start});

    while (!pq.empty()) {

        auto [currentF, current] = pq.top();
        pq.pop();

        // Ignore nodes already settled
        if (visited[current])
            continue;

        visited[current] = true;
        result.nodes_explored++;
        traceExpand(current);

        if (current == goal)
            break;

        for (const Edge& edge : graph.adj[current]) {

            uint32_t next = edge.to;

            if (visited[next])
                continue;

            double weight;

            if (mode == CostMode::DISTANCE)
                weight = edge.length_m;
            else
                weight = edge.travel_time_s;

            double tentativeG = gScore[current] + weight;

            if (tentativeG < gScore[next]) {

                if (gScore[next] == INF) traceDiscover(next);

                gScore[next] = tentativeG;

                parent[next] = current;
                parentEdge[next] = edge;

                double h = heuristic(graph, next, goal, mode);
                double f = tentativeG + h;

                pq.push({f, next});
            }
        }
    }

    if (!visited[goal])
        return result;

    result.found = true;
    result.total_cost = gScore[goal];

    reconstructWeightedRoute(
        result,
        parent,
        parentEdge,
        start,
        goal
    );

    return result;
}
