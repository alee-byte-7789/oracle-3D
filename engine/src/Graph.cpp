#include "../include/Graph.h"

#include <iostream>
#include <fstream>
#include <cstdint>
#include <vector>
#include <stdexcept>

bool Graph::loadBinary(const std::string& filepath) {

    std::ifstream file(filepath, std::ios::binary);

    if (!file) {
        std::cerr << "Error: Cannot open graph file.\n";
        return false;
    }

    // Read magic identifier
    char magic[8];
    file.read(magic, 8);

    if (!file || std::string(magic, 8) != "ORACLE01") {
        std::cerr << "Error: Invalid graph file format.\n";
        return false;
    }

    // Read header
    uint32_t n, m;

    file.read(reinterpret_cast<char*>(&n), sizeof(n));
    file.read(reinterpret_cast<char*>(&m), sizeof(m));

    if (!file) {
        std::cerr << "Error: Invalid graph header.\n";
        return false;
    }

    nodes.resize(n);
    adj.resize(n);

    // Read nodes
    for (uint32_t i = 0; i < n; i++) {

        Node node;

        file.read(reinterpret_cast<char*>(&node.osm_id), sizeof(int64_t));
        file.read(reinterpret_cast<char*>(&node.lat), sizeof(double));
        file.read(reinterpret_cast<char*>(&node.lon), sizeof(double));

        if (!file) {
            std::cerr << "Error reading node data.\n";
            return false;
        }

        nodes[i] = node;
    }

    // Read edges
    for (uint32_t i = 0; i < m; i++) {

        uint32_t from, to;
        float length, travel_time;
        uint8_t road_class;

        file.read(reinterpret_cast<char*>(&from), sizeof(uint32_t));
        file.read(reinterpret_cast<char*>(&to), sizeof(uint32_t));
        file.read(reinterpret_cast<char*>(&length), sizeof(float));
        file.read(reinterpret_cast<char*>(&travel_time), sizeof(float));
        file.read(reinterpret_cast<char*>(&road_class), sizeof(uint8_t));

        if (!file) {
            std::cerr << "Error reading edge data.\n";
            return false;
        }

        if (from >= n || to >= n) {
            std::cerr << "Error: Invalid edge index.\n";
            return false;
        }

        adj[from].push_back({
            to,
            length,
            travel_time,
            road_class
        });
    }

    std::cout << "Graph loaded successfully!\n";

    return true;
}

uint32_t Graph::nodeCount() const {
    return static_cast<uint32_t>(nodes.size());
}

uint32_t Graph::edgeCount() const {

    uint32_t total = 0;

    for (const auto& list : adj)
        total += static_cast<uint32_t>(list.size());

    return total;
}

void Graph::printStats() const {

    std::cout << "\n========== ORACLE GRAPH ==========\n";

    std::cout << "Nodes: " << nodeCount() << '\n';
    std::cout << "Edges: " << edgeCount() << '\n';

    std::cout << "=================================\n";
}

double Graph::pathLength(const std::vector<uint32_t>& path) const {

    double total = 0.0;

    for (size_t i = 0; i + 1 < path.size(); i++) {

        uint32_t from = path[i];
        uint32_t to = path[i + 1];

        for (const Edge& edge : adj[from]) {

            if (edge.to == to) {
                total += edge.length_m;
                break;
            }
        }
    }

    return total;
}