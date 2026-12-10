#include "../include/Algorithms.h"
#include "../include/Graph.h"
#include <iomanip>
#include <iostream>
#include <numeric>
#include <optional>
#include <string>
#include <string_view>

void displayResult(std::string_view name,
                   const Graph& graph,
                   const SearchResult& result,
                   std::optional<CostMode> mode = std::nullopt) {
    std::cout << "\n========== " << name << " ==========\n";

    if (!result.found) {
        std::cout << "Path found: NO\n"
                  << "====================================\n";
        return;
    }

    double distance_m = result.path_edges.empty()
        ? graph.pathLength(result.path)
        : std::accumulate(result.path_edges.begin(), result.path_edges.end(), 0.0,
                          [](double sum, const Edge& e) { return sum + e.length_m; });

    size_t edge_count = result.path.empty() ? 0 : result.path.size() - 1;

    std::cout << std::fixed << std::setprecision(2)
              << "Path found: YES\n"
              << "Nodes explored: " << result.nodes_explored << '\n'
              << "Path nodes: " << result.path.size() << '\n'
              << "Path edges: " << edge_count << '\n'
              << "Path distance: " << (distance_m / 1000.0) << " km\n";

    if (mode == CostMode::TIME) {
        std::cout << "Estimated travel time: " << (result.total_cost / 60.0) << " minutes\n";
    } else if (mode == CostMode::DISTANCE) {
        std::cout << "Optimized distance: " << (result.total_cost / 1000.0) << " km\n";
    }

    std::cout << "====================================\n";
}

int main() {
    Graph graph;
    const std::string data_path = "../data/processed/graph.bin";

    if (!graph.loadBinary(data_path)) {
        std::cerr << "Error: Failed to load graph from " << data_path << '\n';
        return 1;
    }

    graph.printStats();

    if (graph.nodeCount() == 0) {
        std::cerr << "Error: Graph is empty.\n";
        return 1;
    }

    const uint32_t start = 0;
    const uint32_t goal = graph.nodeCount() - 1;

    std::cout << "\nTest route: Node " << start << " -> Node " << goal << '\n';

    displayResult("BFS", graph, BFS(graph, start, goal));
    displayResult("DFS", graph, DFS(graph, start, goal));
    displayResult("Dijkstra (Distance)", graph, Dijkstra(graph, start, goal, CostMode::DISTANCE), CostMode::DISTANCE);
    displayResult("Dijkstra (Time)", graph, Dijkstra(graph, start, goal, CostMode::TIME), CostMode::TIME);
    displayResult("A* (Distance)", graph, AStar(graph, start, goal, CostMode::DISTANCE), CostMode::DISTANCE);
    displayResult("A* (Time)", graph, AStar(graph, start, goal, CostMode::TIME), CostMode::TIME);

    return 0;
}
