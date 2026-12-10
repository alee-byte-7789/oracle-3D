
#include "../include/Algorithms.h"
#include "../include/Graph.h"

#include <iostream>
#include <fstream>
#include <iomanip>
#include <vector>
#include <random>
#include <chrono>
#include <string>
#include <functional>
#include <cstdint>

// ================= BENCHMARK CONFIGURATION =================

struct ODPair {
    uint32_t src;
    uint32_t dst;
};


// ================= ROUTE DISTANCE =================

// Calculate physical distance using the exact selected edges
double calculateRouteDistance(const SearchResult& result) {

    double distance = 0.0;

    for (const Edge& edge : result.path_edges) {
        distance += edge.length_m;
    }

    return distance;
}


// ================= CSV OUTPUT =================

void writeCSVHeader(std::ofstream& file) {

    file
        << "pair_id,src,dst,algorithm,mode,run,"
        << "elapsed_ms,nodes_explored,path_nodes,"
        << "path_edges,route_distance_m,optimized_cost,found\n";
}


void writeCSVRow(
    std::ofstream& file,
    uint32_t pairID,
    const ODPair& pair,
    const std::string& algorithm,
    const std::string& mode,
    uint32_t run,
    double elapsedMS,
    const SearchResult& result
) {

    double routeDistance = calculateRouteDistance(result);

    file << pairID << ','
         << pair.src << ','
         << pair.dst << ','
         << algorithm << ','
         << mode << ','
         << run << ','
         << std::fixed << std::setprecision(8)
         << elapsedMS << ','
         << result.nodes_explored << ','
         << result.path.size() << ','
         << result.path_edges.size() << ','
         << routeDistance << ',';

    // BFS and DFS have no optimized weighted cost
    if (algorithm == "BFS" || algorithm == "DFS") {
        file << ',';
    } else {
        file << result.total_cost << ',';
    }

    file << (result.found ? 1 : 0) << '\n';
}


// ================= SINGLE ALGORITHM BENCHMARK =================

template <typename Algorithm>
void benchmarkAlgorithm(
    std::ofstream& output,
    uint32_t pairID,
    const ODPair& pair,
    const std::string& algorithmName,
    const std::string& mode,
    uint32_t repetitions,
    Algorithm algorithm
) {

    // Warm-up run: excluded from measurements
    algorithm();

    for (uint32_t run = 1; run <= repetitions; run++) {

        auto startTime = std::chrono::steady_clock::now();

        SearchResult result = algorithm();

        auto endTime = std::chrono::steady_clock::now();

        double elapsedMS =
            std::chrono::duration<double, std::milli>(
                endTime - startTime
            ).count();

        writeCSVRow(
            output,
            pairID,
            pair,
            algorithmName,
            mode,
            run,
            elapsedMS,
            result
        );
    }
}


// ================= GENERATE TEST PAIRS =================

std::vector<ODPair> generatePairs(
    uint32_t nodeCount,
    uint32_t pairCount
) {

    std::vector<ODPair> pairs;

    // Fixed seed makes the experiment reproducible
    std::mt19937 generator(42);

    std::uniform_int_distribution<uint32_t> distribution(
        0, nodeCount - 1
    );

    for (uint32_t i = 0; i < pairCount; i++) {

        uint32_t src = distribution(generator);
        uint32_t dst = distribution(generator);

        // Avoid testing a node against itself
        while (src == dst) {
            dst = distribution(generator);
        }

        pairs.push_back({src, dst});
    }

    return pairs;
}


// ================= SAVE TEST PAIRS =================

bool savePairs(
    const std::string& filepath,
    const std::vector<ODPair>& pairs
) {

    std::ofstream file(filepath);

    if (!file.is_open()) {
        std::cerr << "Error: Cannot create pairs CSV.\n";
        return false;
    }

    file << "src,dst\n";

    for (const ODPair& pair : pairs) {
        file << pair.src << ',' << pair.dst << '\n';
    }

    return true;
}


// ================= MAIN =================

int main(int argc, char* argv[]) {

    if (argc < 4 || argc > 6) {

        std::cout
            << "Usage:\n"
            << "benchmark.exe <graph.bin> <pairs.csv> "
            << "<results.csv> [pair_count] [repetitions]\n";

        return 1;
    }

    const std::string graphPath = argv[1];
    const std::string pairsPath = argv[2];
    const std::string resultsPath = argv[3];

    const uint32_t pairCount =
        (argc >= 5) ? std::stoul(argv[4]) : 100;

    const uint32_t repetitions =
        (argc >= 6) ? std::stoul(argv[5]) : 5;

    if (pairCount == 0 || repetitions == 0) {
        std::cerr << "Error: Pair count and repetitions must be positive.\n";
        return 1;
    }

    // Load graph once. Loading time is NOT benchmarked.
    Graph graph;

    std::cout << "Loading ORACLE graph...\n";

    if (!graph.loadBinary(graphPath)) {
        std::cerr << "Error: Failed to load graph.\n";
        return 1;
    }

    graph.printStats();

    if (graph.nodeCount() < 2) {
        std::cerr << "Error: Graph must contain at least two nodes.\n";
        return 1;
    }

    // Generate identical OD pairs for all algorithms
    std::vector<ODPair> pairs = generatePairs(
        graph.nodeCount(),
        pairCount
    );

    if (!savePairs(pairsPath, pairs)) {
        return 1;
    }

    std::cout << "\nGenerated " << pairs.size()
              << " OD pairs.\n";

    std::cout << "Saved pairs to: " << pairsPath << '\n';

    std::ofstream output(resultsPath);

    if (!output.is_open()) {
        std::cerr << "Error: Cannot create results CSV.\n";
        return 1;
    }

    writeCSVHeader(output);

    std::cout << "\nStarting benchmark...\n";
    std::cout << "Repetitions per algorithm: " << repetitions << '\n';

    auto benchmarkStart = std::chrono::steady_clock::now();

    // ================= RUN BENCHMARKS =================

    for (uint32_t i = 0; i < pairs.size(); i++) {

        const ODPair& pair = pairs[i];

        std::cout << "\rProcessing pair "
                  << (i + 1) << " / " << pairs.size()
                  << std::flush;

        // BFS
        benchmarkAlgorithm(
            output, i + 1, pair,
            "BFS", "UNWEIGHTED",
            repetitions,
            [&]() {
                return BFS(graph, pair.src, pair.dst);
            }
        );

        // DFS
        benchmarkAlgorithm(
            output, i + 1, pair,
            "DFS", "UNWEIGHTED",
            repetitions,
            [&]() {
                return DFS(graph, pair.src, pair.dst);
            }
        );

        // Dijkstra - Distance
        benchmarkAlgorithm(
            output, i + 1, pair,
            "Dijkstra", "DISTANCE",
            repetitions,
            [&]() {
                return Dijkstra(
                    graph, pair.src, pair.dst,
                    CostMode::DISTANCE
                );
            }
        );

        // Dijkstra - Time
        benchmarkAlgorithm(
            output, i + 1, pair,
            "Dijkstra", "TIME",
            repetitions,
            [&]() {
                return Dijkstra(
                    graph, pair.src, pair.dst,
                    CostMode::TIME
                );
            }
        );

        // A* - Distance
        benchmarkAlgorithm(
            output, i + 1, pair,
            "AStar", "DISTANCE",
            repetitions,
            [&]() {
                return AStar(
                    graph, pair.src, pair.dst,
                    CostMode::DISTANCE
                );
            }
        );

        // A* - Time
        benchmarkAlgorithm(
            output, i + 1, pair,
            "AStar", "TIME",
            repetitions,
            [&]() {
                return AStar(
                    graph, pair.src, pair.dst,
                    CostMode::TIME
                );
            }
        );
    }

    output.close();

    auto benchmarkEnd = std::chrono::steady_clock::now();

    double totalSeconds =
        std::chrono::duration<double>(
            benchmarkEnd - benchmarkStart
        ).count();

    std::cout << "\n\n========== BENCHMARK COMPLETE ==========\n";

    std::cout << "OD pairs: " << pairCount << '\n';
    std::cout << "Algorithms/configurations: 6\n";
    std::cout << "Repetitions: " << repetitions << '\n';

    std::cout << "Total measured runs: "
              << pairCount * 6 * repetitions << '\n';

    std::cout << std::fixed << std::setprecision(2)
              << "Total execution time: "
              << totalSeconds << " seconds\n";

    std::cout << "\nPairs CSV: " << pairsPath << '\n';
    std::cout << "Results CSV: " << resultsPath << '\n';

    std::cout << "========================================\n";

    return 0;
}
