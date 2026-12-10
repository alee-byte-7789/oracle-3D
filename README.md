---
title: ORACLE 3D
emoji: 🚨
colorFrom: green
colorTo: gray
sdk: docker
app_port: 7860
pinned: false
---

# 🚨 ORACLE: Islamabad Emergency Routing Engine

An end-to-end routing engine and emergency dispatch dashboard built on the real Islamabad road network (**65,680 nodes**, **159,543 edges**).

---

## 🏗️ Architecture

* **Data Pipeline:** Python (`OSMnx` + `NetworkX`) — Extracts real OpenStreetMap data for Islamabad, isolates the largest strongly connected component (SCC), exports binary graph structures, and generates ground-truth benchmarks.
* **Core Routing Engine:** `C++17` — Custom adjacency list graph representation implementing **Dijkstra**, **A***, **BFS**, and **DFS**. Validated against `NetworkX` with **100/100** matching shortest-path results across random origin-destination (OD) pairs.
* **Backend API:** Python (`FastAPI` + `ctypes`) — Bridges the compiled high-performance C++ shared library (`oracle_engine.dll`) to a low-latency REST API.
* **3D Frontend:** `React` + `MapLibre GL 6` + `OpenFreeMap` — game-style 3D city (lit extruded buildings, Margalla terrain, day/night, animated traffic, 3D response vehicles, chase/orbit cameras, minimap, building inspector).
* **Live Traffic:** Google Maps Platform (Routes API + Map Tiles API), called from the backend so the key never reaches the browser. Falls back to a clearly-labelled simulated feed when no key is set.

---

## 🚀 How to Run Locally

### 1. Data Preparation (Python)
Create a virtual environment, install dependencies, and generate the binary graph files from OpenStreetMap:

```powershell
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r backend/requirements.txt
python backend/data_processing/download_islamabad.py
python backend/data_processing/export_binary.py
```

### 2. Build the C++ Engine
Compile the C++17 routing engine into a shared library (`oracle_engine.dll`):

```powershell
cd engine
g++ -std=c++17 -O3 -shared -fPIC src/Graph.cpp src/Algorithms.cpp src/SpatialIndex.cpp src/capi.cpp -o oracle_engine.dll
# Linux / macOS: same command with  -o liboracle_engine.so
cd ..
```

### 3. (Optional) Live Google traffic
1. In Google Cloud Console enable **Routes API** (corridor congestion, live ETAs, dispatch re-ranking) and, optionally, **Map Tiles API** (citywide traffic overlay).
2. Create an API key and restrict it to those two APIs.
3. Copy `.env.example` to `.env` in the project root and set `GOOGLE_MAPS_API_KEY`.

Without a key everything still runs; the traffic panel shows **SIMULATED** data (a rush-hour model over the engine's own routes).
Corridors that are monitored live in `backend/api/corridors.json` — edit or add your own.

### 4. Start the Backend API
From the project root directory, launch the FastAPI server:

```powershell
uvicorn backend.api.main:app --reload
```

### 5. Start the 3D Frontend
In a new terminal window, install Node dependencies and start the development server:

```powershell
cd frontend
npm install
npm run dev
```

### What's in the frontend

| Mode | What it does |
| :--- | :--- |
| **Explore** | 3D city, building inspector, landmark cameras |
| **Route** | Search places (built-in + OpenStreetMap), pick on map, swap, real alternative routes (other objective, BFS), turn markers, live ETA, algorithm benchmark |
| **Algorithms** | Replays the C++ engine's *real* exploration order (`/explore`) — frontier, visited, current node, final path — with play/pause, step forward/back, scrubbing and speed |
| **Simulation** | Vehicles (sedan, SUV, taxi, bus, truck, motorcycle) drive engine routes with acceleration, cornering and braking; per-vehicle + global km/h, separate 0.25×–8× playback, pause/restart/reset, follow cam, live dashboard |
| **Dispatch** | Nearest-unit emergency dispatch ranked by live traffic |

> **Rebuild the engine after updating** — the Algorithms tab needs the new `oracle_route_traced` export (step 1 below).
> With an older DLL everything else still works and the tab explains what to do.

### Controls

| Input | Action |
| :--- | :--- |
| Drag / right-drag / scroll | Pan / orbit / zoom |
| `W A S D` · `Q E` · `R F` · `Z X` | Fly · rotate · tilt · zoom |
| `1`–`8` | Landmark cameras (Faisal Mosque, Blue Area, Centaurus, NUST…) |
| `O` / `C` | Cinematic orbit / chase cam on the moving vehicle |
| `Space` | Play / pause (Algorithms and Simulation) |
| `T` / `H` / `?` | Day–night / hide HUD / controls |

### Traffic API endpoints

| Endpoint | Purpose |
| :--- | :--- |
| `GET /explore` | Route + real exploration trace for the visualiser |
| `GET /compare?geometry=true&algos=...` | Benchmarks, optionally with each algorithm's route |
| `GET /traffic/status` | Active provider (`google` or `simulated`) |
| `GET /traffic/corridors` | Congestion report with per-segment levels (cached `TRAFFIC_CACHE_TTL`, default 180 s) |
| `GET /traffic/route` | Live ETA + congestion for any A→B |
| `POST /traffic/eta` | Live ETAs from many units to one incident (dispatch re-ranking) |
| `GET /traffic/tiles/{z}/{x}/{y}.png` | Proxied Google traffic overlay tiles |

---

## 📊 Benchmark Results (A* vs. Dijkstra)


| Algorithm | Nodes Explored | Execution Time | Notes |
| :--- | :--- | :--- | :--- |
| **A*** | **6,179** | **9.9 ms** | Optimal shortest path (~3.4x fewer nodes than Dijkstra) |
| **Dijkstra** | 21,097 | 19.9 ms | Optimal shortest path (uninformed search baseline) |
| **DFS** | 53,410 | 13.4 ms | Non-optimal path (474 km detour across the network) |
