export const ALGO_LABEL = { astar: "A*", dijkstra: "Dijkstra", bfs: "BFS", dfs: "DFS" };

export const ALGORITHMS = [
  {
    key: "astar",
    name: "A* search",
    tags: ["Optimal", "Heuristic"],
    blurb: "Dijkstra plus a straight-line estimate to the goal, so it explores towards the destination first.",
  },
  {
    key: "dijkstra",
    name: "Dijkstra",
    tags: ["Optimal", "Uninformed"],
    blurb: "Settles nodes in order of true cost from the start — a widening ring until it reaches the goal.",
  },
  {
    key: "bfs",
    name: "Breadth-first",
    tags: ["Fewest segments"],
    blurb: "Ignores road length and speed; expands level by level, minimising the number of road segments.",
  },
  {
    key: "dfs",
    name: "Depth-first",
    tags: ["Not optimal"],
    blurb: "Dives down one branch as far as possible before backtracking. Finds a path, rarely a good one.",
  },
];
