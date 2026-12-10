#include "../include/Graph.h"
#include "../include/SpatialIndex.h"

#include <chrono>
#include <cmath>
#include <cstdio>
#include <random>

static double usSince(std::chrono::steady_clock::time_point t0) {
    return std::chrono::duration<double, std::micro>(std::chrono::steady_clock::now() - t0).count();
}

int main(int argc, char** argv) {
    std::string path = (argc > 1) ? argv[1] : "../data/processed/graph.bin";

    Graph graph;
    if (!graph.loadBinary(path)) return 1;

    SpatialIndex index;
    index.build(graph);

    // Approximate coordinates, so check the snapped spot on openstreetmap.org
    struct Place { const char* name; double lat, lon; };
    Place places[] = {
        {"Faisal Mosque",      33.7295, 73.0372},
        {"Pakistan Monument",  33.6930, 73.0686},
        {"Centaurus Mall",     33.7078, 73.0551},
    };
    for (const Place& p : places) {
        double d;
        uint32_t id = index.nearest(p.lat, p.lon, &d);
        std::printf("%-18s -> node %u at (%.5f, %.5f), %.0f m away\n",
                    p.name, id, graph.nodes[id].lat, graph.nodes[id].lon, d);
    }

    // Grid result must equal brute force on random points across the whole bounding box
    std::mt19937 rng(7);
    std::uniform_real_distribution<double> rlat(33.55, 33.78), rlon(72.85, 73.20);
    const int Q = 2000;
    int bad = 0;
    double grid_us = 0, brute_us = 0;

    for (int q = 0; q < Q; q++) {
        double lat = rlat(rng), lon = rlon(rng);

        auto t0 = std::chrono::steady_clock::now();
        double dg;
        uint32_t g_id = index.nearest(lat, lon, &dg);
        grid_us += usSince(t0);

        t0 = std::chrono::steady_clock::now();
        double best = 1e18;
        uint32_t b_id = 0;
        for (uint32_t i = 0; i < graph.nodeCount(); i++) {
            double d = index.distMeters(lat, lon, graph.nodes[i].lat, graph.nodes[i].lon);
            if (d < best) { best = d; b_id = i; }
        }
        brute_us += usSince(t0);

        if (g_id != b_id && std::fabs(dg - best) > 1e-6) bad++;
    }

    std::printf("\nRandom points: %d | grid vs brute-force mismatches: %d\n", Q, bad);
    std::printf("Grid:        %.1f us/query\n", grid_us / Q);
    std::printf("Brute force: %.1f us/query\n", brute_us / Q);
    return bad == 0 ? 0 : 1;
}