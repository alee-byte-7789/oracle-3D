#pragma once
#include "Graph.h"

#include <cstdint>
#include <vector>

// Uniform grid over node coordinates: finds the nearest road node to a lat/lon.
class SpatialIndex {
public:
    void build(const Graph& g, double cell_deg = 0.002);   // 0.002 deg ~ 200 m

    // Returns the nearest node index; dist_m (optional) gets the distance in meters.
    uint32_t nearest(double lat, double lon, double* dist_m = nullptr) const;

    // Flat-earth distance in meters (accurate to well under 1% at city scale).
    double distMeters(double lat1, double lon1, double lat2, double lon2) const;

private:
    const Graph* graph = nullptr;
    double min_lat = 0, min_lon = 0, cell_deg = 0.002, cos_lat0 = 1.0;
    int rows = 0, cols = 0;
    std::vector<std::vector<uint32_t>> cells;   // rows * cols buckets of node ids
};