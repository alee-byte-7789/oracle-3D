
import pandas as pd
import matplotlib.pyplot as plt

from pathlib import Path


# ============================================================
# FILE PATHS
# ============================================================

ROOT = Path(__file__).resolve().parents[1]
TESTS = ROOT / "tests"

CPP_FILE = TESTS / "benchmark_results.csv"
NX_FILE = TESTS / "benchmark_networkx_results.csv"

SUMMARY_FILE = TESTS / "benchmark_summary.csv"
COMBINED_FILE = TESTS / "benchmark_all_results.csv"

RUNTIME_CHART = TESTS / "benchmark_runtime.png"
RUNTIME_LOG_CHART = TESTS / "benchmark_runtime_log.png"
NODES_CHART = TESTS / "benchmark_nodes.png"
DISTANCE_CHART = TESTS / "benchmark_distance.png"

TOLERANCE = 0.01


# ============================================================
# LOAD DATA
# ============================================================

def load_data():

    cpp = pd.read_csv(CPP_FILE)
    nx = pd.read_csv(NX_FILE)

    cpp["source"] = "C++"
    nx["source"] = "NetworkX"

    # Ensure consistent numeric types.
    for df in [cpp, nx]:

        for column in [
            "pair_id", "src", "dst", "run",
            "elapsed_ms", "optimized_cost", "found"
        ]:
            if column in df.columns:
                df[column] = pd.to_numeric(
                    df[column], errors="coerce"
                )

    # NetworkX does not provide these measurements.
    for column in [
        "nodes_explored",
        "path_nodes",
        "path_edges",
        "route_distance_m"
    ]:
        if column not in nx.columns:
            nx[column] = float("nan")

    combined = pd.concat(
        [cpp, nx],
        ignore_index=True,
        sort=False
    )

    combined.to_csv(COMBINED_FILE, index=False)

    print("========== BENCHMARK DATA ==========")
    print(f"C++ records: {len(cpp)}")
    print(f"NetworkX records: {len(nx)}")
    print(f"Combined records: {len(combined)}")

    print(
        f"C++ successful routes: "
        f"{int(cpp['found'].sum())}"
    )

    print(
        f"NetworkX successful routes: "
        f"{int(nx['found'].sum())}"
    )

    return cpp, nx, combined


# ============================================================
# SUMMARY GENERATION
# ============================================================

def generate_summary(combined):

    summary = (
        combined
        .groupby(["algorithm", "mode"], as_index=False)
        .agg(
            avg_runtime_ms=("elapsed_ms", "mean"),
            median_runtime_ms=("elapsed_ms", "median"),
            std_runtime_ms=("elapsed_ms", "std"),
            avg_nodes_explored=("nodes_explored", "mean"),
            avg_path_edges=("path_edges", "mean"),
            avg_route_distance_m=("route_distance_m", "mean"),
            avg_optimized_cost=("optimized_cost", "mean"),
            success_rate=("found", "mean")
        )
    )

    summary["success_rate"] *= 100

    # NetworkX distance-mode optimized cost is physical distance.
    nx_distance_mask = (
        (summary["algorithm"] == "NetworkX")
        & (summary["mode"] == "DISTANCE")
    )

    summary.loc[
        nx_distance_mask,
        "avg_route_distance_m"
    ] = summary.loc[
        nx_distance_mask,
        "avg_optimized_cost"
    ]

    summary.to_csv(SUMMARY_FILE, index=False)

    print("\n========== COMPLETE SUMMARY ==========")
    print(summary.round(3).to_string(index=False))

    return summary


# ============================================================
# COST VALIDATION
# ============================================================

def validate_costs(cpp, nx):

    print("\n========== NETWORKX COST VALIDATION ==========")

    cpp_costs = (
        cpp[
            cpp["algorithm"].isin(["Dijkstra", "AStar"])
            & cpp["mode"].isin(["DISTANCE", "TIME"])
        ]
        .groupby(
            ["algorithm", "mode", "src", "dst"],
            as_index=False
        )["optimized_cost"]
        .mean()
    )

    nx_costs = (
        nx.groupby(
            ["mode", "src", "dst"],
            as_index=False
        )["optimized_cost"]
        .mean()
    )

    all_passed = True

    for algorithm in ["Dijkstra", "AStar"]:

        print(f"\n--- NetworkX vs C++ {algorithm} ---")

        for mode in ["DISTANCE", "TIME"]:

            cpp_mode = cpp_costs[
                (cpp_costs["algorithm"] == algorithm)
                & (cpp_costs["mode"] == mode)
            ]

            nx_mode = nx_costs[
                nx_costs["mode"] == mode
            ]

            comparison = cpp_mode.merge(
                nx_mode,
                on=["mode", "src", "dst"],
                suffixes=("_cpp", "_nx"),
                validate="one_to_one"
            )

            if len(comparison) == 0:
                print(f"{mode}: No matching pairs!")
                all_passed = False
                continue

            comparison["difference"] = (
                comparison["optimized_cost_cpp"]
                - comparison["optimized_cost_nx"]
            ).abs()

            mismatches = (
                comparison["difference"] > TOLERANCE
            ).sum()

            max_difference = comparison["difference"].max()

            print(
                f"{mode}: "
                f"{len(comparison) - mismatches}/"
                f"{len(comparison)} matched"
            )

            print(
                f"Maximum difference: {max_difference:.8f}"
            )

            if mismatches == 0:
                print("SUCCESS: All costs match.")
            else:
                print(f"FAILED: {mismatches} mismatches.")
                all_passed = False

                print(
                    comparison.nlargest(5, "difference")[
                        [
                            "src", "dst",
                            "optimized_cost_cpp",
                            "optimized_cost_nx",
                            "difference"
                        ]
                    ].to_string(index=False)
                )

    return all_passed


# ============================================================
# PERFORMANCE CALCULATIONS
# ============================================================

def print_speedups(summary):

    print("\n========== C++ VS NETWORKX PERFORMANCE ==========")

    for mode in ["DISTANCE", "TIME"]:

        def get_runtime(algorithm):

            row = summary[
                (summary["algorithm"] == algorithm)
                & (summary["mode"] == mode)
            ]

            return row.iloc[0]["avg_runtime_ms"]

        nx_time = get_runtime("NetworkX")
        astar_time = get_runtime("AStar")
        dijkstra_time = get_runtime("Dijkstra")

        print(f"\n{mode} MODE")

        print(f"NetworkX: {nx_time:.3f} ms")
        print(f"C++ A*: {astar_time:.3f} ms")
        print(f"C++ Dijkstra: {dijkstra_time:.3f} ms")

        print(
            f"A* speedup: "
            f"{nx_time / astar_time:.2f}x"
        )

        print(
            f"Dijkstra speedup: "
            f"{nx_time / dijkstra_time:.2f}x"
        )

        print(
            f"A* vs Dijkstra: "
            f"{dijkstra_time / astar_time:.2f}x"
        )


# ============================================================
# CHART 1: RUNTIME - LINEAR SCALE
# ============================================================

def plot_runtime(summary):

    labels = []
    values = []

    order = [
        ("AStar", "DISTANCE"),
        ("AStar", "TIME"),
        ("BFS", "UNWEIGHTED"),
        ("DFS", "UNWEIGHTED"),
        ("Dijkstra", "DISTANCE"),
        ("Dijkstra", "TIME"),
        ("NetworkX", "DISTANCE"),
        ("NetworkX", "TIME")
    ]

    for algorithm, mode in order:

        row = summary[
            (summary["algorithm"] == algorithm)
            & (summary["mode"] == mode)
        ]

        if row.empty:
            continue

        label = (
            algorithm
            if mode == "UNWEIGHTED"
            else f"{algorithm} ({mode})"
        )

        labels.append(label)
        values.append(row.iloc[0]["avg_runtime_ms"])

    fig, ax = plt.subplots(figsize=(13, 6))

    bars = ax.bar(labels, values)

    ax.set_title(
        "Average Algorithm Runtime Comparison",
        fontsize=15,
        pad=15
    )

    ax.set_xlabel("Algorithm Configuration")
    ax.set_ylabel("Average Runtime (ms)")

    ax.bar_label(
        bars,
        fmt="%.2f",
        padding=3,
        fontsize=9
    )

    ax.grid(axis="y", alpha=0.25)
    ax.set_axisbelow(True)

    plt.xticks(rotation=30, ha="right")
    plt.tight_layout()

    plt.savefig(RUNTIME_CHART, dpi=300)
    plt.close()

    print(f"Saved: {RUNTIME_CHART.name}")


# ============================================================
# CHART 2: RUNTIME - LOGARITHMIC SCALE
# ============================================================

def plot_runtime_log(summary):

    labels = []
    values = []

    order = [
        ("AStar", "DISTANCE"),
        ("AStar", "TIME"),
        ("BFS", "UNWEIGHTED"),
        ("DFS", "UNWEIGHTED"),
        ("Dijkstra", "DISTANCE"),
        ("Dijkstra", "TIME"),
        ("NetworkX", "DISTANCE"),
        ("NetworkX", "TIME")
    ]

    for algorithm, mode in order:

        row = summary[
            (summary["algorithm"] == algorithm)
            & (summary["mode"] == mode)
        ]

        if row.empty:
            continue

        label = (
            algorithm
            if mode == "UNWEIGHTED"
            else f"{algorithm} ({mode})"
        )

        labels.append(label)
        values.append(row.iloc[0]["avg_runtime_ms"])

    fig, ax = plt.subplots(figsize=(13, 6))

    bars = ax.bar(labels, values)

    ax.set_yscale("log")

    ax.set_title(
        "Algorithm Runtime Comparison (Logarithmic Scale)",
        fontsize=15,
        pad=15
    )

    ax.set_xlabel("Algorithm Configuration")
    ax.set_ylabel("Average Runtime (ms, log scale)")

    ax.bar_label(
        bars,
        labels=[f"{v:.2f}" for v in values],
        padding=3,
        fontsize=9
    )

    ax.grid(axis="y", which="both", alpha=0.25)
    ax.set_axisbelow(True)

    plt.xticks(rotation=30, ha="right")
    plt.tight_layout()

    plt.savefig(RUNTIME_LOG_CHART, dpi=300)
    plt.close()

    print(f"Saved: {RUNTIME_LOG_CHART.name}")


# ============================================================
# CHART 3: NODES EXPLORED
# ============================================================

def plot_nodes(summary):

    data = summary[
        summary["algorithm"].isin(
            ["AStar", "BFS", "DFS", "Dijkstra"]
        )
    ].copy()

    data = data[
        data["avg_nodes_explored"].notna()
    ]

    data["configuration"] = data.apply(
        lambda row:
        row["algorithm"]
        if row["mode"] == "UNWEIGHTED"
        else f'{row["algorithm"]} ({row["mode"]})',
        axis=1
    )

    order = [
        "AStar (DISTANCE)",
        "AStar (TIME)",
        "BFS",
        "DFS",
        "Dijkstra (DISTANCE)",
        "Dijkstra (TIME)"
    ]

    data["configuration"] = pd.Categorical(
        data["configuration"],
        categories=order,
        ordered=True
    )

    data = data.sort_values("configuration")

    fig, ax = plt.subplots(figsize=(12, 6))

    bars = ax.bar(
        data["configuration"].astype(str),
        data["avg_nodes_explored"]
    )

    ax.set_title(
        "Average Nodes Explored",
        fontsize=15,
        pad=15
    )

    ax.set_xlabel("Algorithm Configuration")
    ax.set_ylabel("Average Nodes Explored")

    ax.bar_label(
        bars,
        fmt="%.0f",
        padding=3,
        fontsize=9
    )

    ax.grid(axis="y", alpha=0.25)
    ax.set_axisbelow(True)

    plt.xticks(rotation=30, ha="right")
    plt.tight_layout()

    plt.savefig(NODES_CHART, dpi=300)
    plt.close()

    print(f"Saved: {NODES_CHART.name}")


# ============================================================
# CHART 4: PHYSICAL ROUTE DISTANCE
# ============================================================

def plot_distance(summary):

    data = summary[
        summary["avg_route_distance_m"].notna()
    ].copy()

    # Include NetworkX distance, but not its time-mode cost.
    valid = (
        (
            data["algorithm"].isin(
                ["AStar", "BFS", "DFS", "Dijkstra"]
            )
        )
        |
        (
            (data["algorithm"] == "NetworkX")
            & (data["mode"] == "DISTANCE")
        )
    )

    data = data[valid].copy()

    data["configuration"] = data.apply(
        lambda row:
        row["algorithm"]
        if row["mode"] == "UNWEIGHTED"
        else row["algorithm"],
        axis=1
    )

    order = [
        "AStar",
        "BFS",
        "DFS",
        "Dijkstra",
        "NetworkX"
    ]

    data["configuration"] = pd.Categorical(
        data["configuration"],
        categories=order,
        ordered=True
    )

    data = data.sort_values("configuration")

    distances_km = (
        data["avg_route_distance_m"] / 1000.0
    )

    fig, ax = plt.subplots(figsize=(11, 6))

    bars = ax.bar(
        data["configuration"].astype(str),
        distances_km
    )

    ax.set_title(
        "Average Physical Route Distance",
        fontsize=15,
        pad=15
    )

    ax.set_xlabel("Algorithm")
    ax.set_ylabel("Route Distance (km)")

    ax.bar_label(
        bars,
        labels=[f"{v:.2f} km" for v in distances_km],
        padding=3,
        fontsize=9
    )

    ax.grid(axis="y", alpha=0.25)
    ax.set_axisbelow(True)

    plt.tight_layout()

    plt.savefig(DISTANCE_CHART, dpi=300)
    plt.close()

    print(f"Saved: {DISTANCE_CHART.name}")


# ============================================================
# MAIN
# ============================================================

def main():

    cpp, nx, combined = load_data()

    summary = generate_summary(combined)

    validation_passed = validate_costs(cpp, nx)

    print_speedups(summary)

    print("\n========== GENERATING CHARTS ==========")

    plot_runtime(summary)
    plot_runtime_log(summary)
    plot_nodes(summary)
    plot_distance(summary)

    print("\n========== ANALYSIS COMPLETE ==========")

    print(f"Summary: {SUMMARY_FILE}")
    print(f"Combined results: {COMBINED_FILE}")

    if validation_passed:
        print("\nSUCCESS: All NetworkX cost validations passed.")
    else:
        print("\nWARNING: Some cost validations failed.")


if __name__ == "__main__":
    main()
