#include "../include/SpatialIndex.h"

#include <algorithm>
#include <cmath>
#include <cstdlib>

namespace {
const double PI = 3.14159265358979323846;
const double M_PER_DEG = 111320.0;
}

double SpatialIndex::distMeters(double lat1, double lon1, double lat2, double lon2) const {
    double dy = (lat2 - lat1) * M_PER_DEG;
    double dx = (lon2 - lon1) * M_PER_DEG * cos_lat0;
    return std::sqrt(dx * dx + dy * dy);
}

void SpatialIndex::build(const Graph& g, double cell) {
    graph = &g;
    cell_deg = cell;

    min_lat = min_lon = 1e9;
    double max_lat = -1e9, max_lon = -1e9;
    for (const Node& nd : g.nodes) {
        min_lat = std::min(min_lat, nd.lat);
        max_lat = std::max(max_lat, nd.lat);
        min_lon = std::min(min_lon, nd.lon);
        max_lon = std::max(max_lon, nd.lon);
    }
    cos_lat0 = std::cos((min_lat + max_lat) / 2.0 * PI / 180.0);

    rows = static_cast<int>((max_lat - min_lat) / cell_deg) + 1;
    cols = static_cast<int>((max_lon - min_lon) / cell_deg) + 1;
    cells.assign(static_cast<size_t>(rows) * cols, std::vector<uint32_t>());

    for (uint32_t i = 0; i < g.nodeCount(); i++) {
        int r = static_cast<int>((g.nodes[i].lat - min_lat) / cell_deg);
        int c = static_cast<int>((g.nodes[i].lon - min_lon) / cell_deg);
        cells[static_cast<size_t>(r) * cols + c].push_back(i);
    }
}

uint32_t SpatialIndex::nearest(double lat, double lon, double* dist_m) const {
    int row = static_cast<int>(std::floor((lat - min_lat) / cell_deg));
    int col = static_cast<int>(std::floor((lon - min_lon) / cell_deg));
    row = std::max(0, std::min(rows - 1, row));   // points outside the data clamp to the border
    col = std::max(0, std::min(cols - 1, col));

    // After finishing ring r, anything unseen is at least r * (smaller cell side) away.
    const double cell_m = cell_deg * M_PER_DEG * std::min(1.0, cos_lat0);

    double best = 1e18;
    uint32_t best_id = 0;

    for (int r = 0; r <= std::max(rows, cols); r++) {
        for (int dr = -r; dr <= r; dr++) {
            int rr = row + dr;
            if (rr < 0 || rr >= rows) continue;
            // top/bottom rows of the ring: every column; other rows: only the two edges
            int step = (std::abs(dr) == r) ? 1 : 2 * r;
            for (int dc = -r; dc <= r; dc += step) {
                int cc = col + dc;
                if (cc < 0 || cc >= cols) continue;
                for (uint32_t id : cells[static_cast<size_t>(rr) * cols + cc]) {
                    double d = distMeters(lat, lon, graph->nodes[id].lat, graph->nodes[id].lon);
                    if (d < best) { best = d; best_id = id; }
                }
            }
        }
        if (best <= r * cell_m) break;
    }

    if (dist_m) *dist_m = best;
    return best_id;
}