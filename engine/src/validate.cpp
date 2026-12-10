#include "../include/Graph.h"
#include "../include/Algorithms.h"

#include <iostream>
#include <iomanip>

int main(int argc, char** argv) {

    if (argc != 4) {
        std::cerr << "Usage: " << argv[0]
                  << " <graph.bin> <src_idx> <dst_idx>\n";
        return 1;
    }

    Graph graph;

    if (!graph.loadBinary(argv[1]))
        return 1;

    uint32_t src = std::stoul(argv[2]);
    uint32_t dst = std::stoul(argv[3]);

    SearchResult distResult = AStar(
        graph, src, dst, CostMode::DISTANCE
    );

    SearchResult timeResult = AStar(
        graph, src, dst, CostMode::TIME
    );

    std::cout << std::fixed << std::setprecision(6);

    if (distResult.found)
        std::cout << "DIST_M=" << distResult.total_cost << "\n";
    else
        std::cout << "DIST_M=INF\n";

    if (timeResult.found)
        std::cout << "TIME_S=" << timeResult.total_cost << "\n";
    else
        std::cout << "TIME_S=INF\n";

    return 0;
}