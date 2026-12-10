#pragma once

#include <cstdint>
#include <vector>
#include <string>

struct Node {
    int64_t osm_id;
    double lat;
    double lon;
};

struct Edge {
    uint32_t to;
    float length_m;
    float travel_time_s;
    uint8_t road_class;
};

class Graph {
public:
    std::vector<Node> nodes;
    std::vector<std::vector<Edge>> adj;

    bool loadBinary(const std::string& filepath);

    uint32_t nodeCount() const;
    uint32_t edgeCount() const;
    double pathLength(const std::vector<uint32_t>& path) const;

    void printStats() const;
};