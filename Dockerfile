# ORACLE: one container = C++ engine + FastAPI backend + built React frontend.

# ---- frontend build ----
FROM node:22-slim AS web
WORKDIR /web
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

# ---- runtime ----
FROM python:3.12-slim
RUN apt-get update && apt-get install -y --no-install-recommends g++ && rm -rf /var/lib/apt/lists/*
RUN useradd -m -u 1000 user
WORKDIR /app

COPY backend/requirements-api.txt backend/requirements-api.txt
RUN pip install --no-cache-dir -r backend/requirements-api.txt

COPY engine engine
RUN g++ -std=c++17 -O3 -fPIC -shared \
      engine/src/Graph.cpp engine/src/Algorithms.cpp engine/src/SpatialIndex.cpp engine/src/capi.cpp \
      -o engine/liboracle_engine.so

COPY backend backend
COPY data/processed/graph.bin data/processed/graph.meta.json data/processed/edge_geometry.pkl data/processed/
COPY --from=web /web/dist frontend/dist

RUN chown -R user /app
USER user
ENV PORT=7860
EXPOSE 7860
CMD ["sh", "-c", "uvicorn backend.api.main:app --host 0.0.0.0 --port ${PORT}"]
