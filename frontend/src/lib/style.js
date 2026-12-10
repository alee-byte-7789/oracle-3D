import { nameExpr } from "../data/renames";
// Hand-built MapLibre style over OpenFreeMap (OpenMapTiles schema) — tuned for a 3D "game" look.
import { EMPTY } from "./geo";
import { API } from "./api";
import { facadeExpression } from "./facades";

export const THEMES = {
  night: {
    bg: "#0a0b0d",
    residential: "#0e0f12",
    industrial: "#111215",
    park: "#101710",
    wood: "#0e150e",
    grass: "#111811",
    water: "#0b1720",
    waterLine: "#1f3a4a",
    aeroway: "#16171a",
    rail: "#2a2c30",
    roads: {
      service: "#15161a",
      minor: "#1b1d21",
      tertiary: "#23252a",
      secondary: "#2c2f35",
      primary: "#393d45",
      trunk: "#6e6a3a",
      motorway: "#7c7536",
    },
    casing: "#050506",
    glowMajor: "#c8ff2e",
    glowPrimary: "#8a8f99",
    glowOpacity: 0.28,
    buildings: ["#17181b", "#1d1f23", "#24272c", "#2e3238", "#3c4149", "#545a66"],
    roofs: ["#2a2d33", "#30343b", "#383c45", "#434955", "#55607a"],
    buildingOpacity: 0.97,
    buildingHover: "#e2ff8a",
    buildingSelected: "#c8ff2e",
    roadLabel: "#8a877f",
    placeLabel: "#ecebe4",
    poiLabel: "#9a978e",
    halo: "#08090b",
    hillShadow: "#000000",
    hillHighlight: "#3a3d33",
    hillAccent: "#121410",
    light: { anchor: "viewport", color: "#fffbea", intensity: 0.45, position: [1.4, 205, 38] },
    sky: {
      "sky-color": "#060708",
      "horizon-color": "#2a2e22",
      "fog-color": "#0c0d0f",
      "sky-horizon-blend": 0.55,
      "horizon-fog-blend": 0.65,
      "fog-ground-blend": 0.3,
      "atmosphere-blend": 0,
    },
    trafficCasing: "#000000",
  },
  day: {
    bg: "#eceee7",
    residential: "#e6e8e1",
    industrial: "#e4e0dc",
    park: "#cfe6c5",
    wood: "#bcdcb0",
    grass: "#d6ebcb",
    water: "#9ccff0",
    waterLine: "#78b7e0",
    aeroway: "#dfe1e6",
    rail: "#b8bcc6",
    roads: {
      service: "#ffffff",
      minor: "#ffffff",
      tertiary: "#ffffff",
      secondary: "#fff3c4",
      primary: "#ffe08a",
      trunk: "#ffc266",
      motorway: "#ff9e5e",
    },
    casing: "#c9ccd3",
    glowMajor: "#ffb366",
    glowPrimary: "#ffd27a",
    glowOpacity: 0,
    buildings: ["#f3eee6", "#ece5da", "#e2d9cc", "#d3c8b8", "#c3b6a4", "#b4a690"],
    roofs: ["#d9d2c6", "#cfc6b8", "#c4bba9", "#b8c3cf", "#a9b8c8"],
    buildingOpacity: 0.97,
    buildingHover: "#b5d94a",
    buildingSelected: "#7fb800",
    roadLabel: "#5b6474",
    placeLabel: "#1f2937",
    poiLabel: "#6b7280",
    halo: "#ffffff",
    hillShadow: "#5b6b52",
    hillHighlight: "#ffffff",
    hillAccent: "#a7b59a",
    light: { anchor: "viewport", color: "#ffffff", intensity: 0.35, position: [1.2, 210, 30] },
    sky: {
      "sky-color": "#6fb7f2",
      "horizon-color": "#e6f2ff",
      "fog-color": "#f1f4f7",
      "sky-horizon-blend": 0.6,
      "horizon-fog-blend": 0.7,
      "fog-ground-blend": 0.25,
      "atmosphere-blend": 0,
    },
    trafficCasing: "#ffffff",
  },
};

const FONT = ["Noto Sans Regular"];
const FONT_BOLD = ["Noto Sans Bold"];

const zw = (pairs) => ["interpolate", ["exponential", 1.6], ["zoom"], ...pairs.flat()];

const geo = (extra = {}) => ({ type: "geojson", data: EMPTY, ...extra });

const notTunnel = ["!=", ["get", "brunnel"], "tunnel"];

function roadLayers(T) {
  const classes = [
    // [class filter, color, widths, minzoom]
    ["service", ["match", ["get", "class"], ["service", "track"], true, false], T.roads.service, [[14, 0.5], [16, 3], [19, 10]], 14],
    ["minor", ["==", ["get", "class"], "minor"], T.roads.minor, [[12, 0.4], [14, 1.4], [16, 5], [19, 18]], 11],
    ["tertiary", ["==", ["get", "class"], "tertiary"], T.roads.tertiary, [[10, 0.5], [13, 1.6], [16, 7], [19, 24]], 10],
    ["secondary", ["==", ["get", "class"], "secondary"], T.roads.secondary, [[9, 0.6], [12, 1.8], [16, 9], [19, 30]], 8],
    ["primary", ["==", ["get", "class"], "primary"], T.roads.primary, [[8, 0.7], [12, 2.4], [16, 11], [19, 36]], 7],
    ["trunk", ["==", ["get", "class"], "trunk"], T.roads.trunk, [[6, 0.8], [12, 2.8], [16, 13], [19, 40]], 5],
    ["motorway", ["==", ["get", "class"], "motorway"], T.roads.motorway, [[5, 0.8], [12, 3], [16, 14], [19, 44]], 4],
  ];

  const out = [];
  // casings first (all), then fills, so junctions merge cleanly
  for (const [id, filter, , widths, minzoom] of classes) {
    out.push({
      id: `road-${id}-casing`,
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      minzoom: Math.max(minzoom, 12),
      filter: ["all", filter, notTunnel],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: {
        "line-color": T.casing,
        "line-width": zw(widths.map(([z, w]) => [z, w * 1.5 + 1])),
        "line-opacity": ["interpolate", ["linear"], ["zoom"], 12, 0, 13, 1],
      },
    });
  }
  // neon glow under major roads (night only; opacity 0 in day)
  out.push({
    id: "road-glow-major",
    type: "line",
    source: "omt",
    "source-layer": "transportation",
    minzoom: 8,
    filter: ["all", ["match", ["get", "class"], ["motorway", "trunk"], true, false], notTunnel],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": T.glowMajor,
      "line-width": zw([[8, 4], [12, 10], [16, 40], [19, 120]]),
      "line-blur": zw([[8, 4], [12, 8], [16, 30], [19, 90]]),
      "line-opacity": T.glowOpacity * 0.55,
    },
  });
  out.push({
    id: "road-glow-primary",
    type: "line",
    source: "omt",
    "source-layer": "transportation",
    minzoom: 9,
    filter: ["all", ["match", ["get", "class"], ["primary", "secondary"], true, false], notTunnel],
    layout: { "line-cap": "round", "line-join": "round" },
    paint: {
      "line-color": T.glowPrimary,
      "line-width": zw([[9, 3], [12, 7], [16, 28], [19, 90]]),
      "line-blur": zw([[9, 3], [12, 6], [16, 22], [19, 70]]),
      "line-opacity": T.glowOpacity * 0.4,
    },
  });
  for (const [id, filter, color, widths, minzoom] of classes) {
    out.push({
      id: `road-${id}`,
      type: "line",
      source: "omt",
      "source-layer": "transportation",
      minzoom,
      filter: ["all", filter, notTunnel],
      layout: { "line-cap": "round", "line-join": "round" },
      paint: { "line-color": color, "line-width": zw(widths) },
    });
  }
  return out;
}

export function buildStyle(themeName = "night", opts = {}) {
  const T = THEMES[themeName];
  const { terrain = true, labels = true, googleTiles = false } = opts;
  const vis = (on) => (on ? "visible" : "none");
  const B = T.buildings;

  return {
    version: 8,
    name: `oracle-${themeName}`,
    glyphs: "https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf",
    sources: {
      omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" },
      "terrain-dem": {
        type: "raster-dem",
        tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: 14,
        attribution: "Terrain: Mapzen / AWS Open Data",
      },
      "hillshade-dem": {
        type: "raster-dem",
        tiles: ["https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png"],
        encoding: "terrarium",
        tileSize: 256,
        maxzoom: 14,
      },
      "google-traffic": {
        type: "raster",
        tiles: [`${API}/traffic/tiles/{z}/{x}/{y}.png`],
        tileSize: 256,
        minzoom: 8,
        maxzoom: 20,
        attribution: "Traffic © Google",
      },
      traffic: geo({ attribution: "" }),
      "traffic-cars": geo(),
      route: geo({ lineMetrics: true }),
      "route-live": geo(),
      "route-wall": geo(),
      points: geo(),
      stations: geo(),
      incident: geo(),
      "incident-rings": geo(),
      vehicle: geo(),
      "vehicle-beam": geo(),
      "vehicle-trail": geo({ lineMetrics: true }),
      "building-selected": geo(),
      "building-hover": geo(),
      "route-alts": geo(),
      "route-turns": geo(),
      "sim-routes": geo(),
      "sim-progress": geo(),
      "algo-visited": geo(),
      "algo-frontier": geo(),
      "algo-current": geo(),
      "algo-path": geo({ lineMetrics: true }),
      "algo-endpoints": geo(),
    },
    ...(terrain ? { terrain: { source: "terrain-dem", exaggeration: 1.15 } } : {}),
    sky: T.sky,
    light: T.light,
    layers: [
      { id: "background", type: "background", paint: { "background-color": T.bg } },
      {
        id: "landuse-residential",
        type: "fill",
        source: "omt",
        "source-layer": "landuse",
        filter: ["match", ["get", "class"], ["residential", "suburb", "neighbourhood"], true, false],
        paint: { "fill-color": T.residential },
      },
      {
        id: "landuse-industrial",
        type: "fill",
        source: "omt",
        "source-layer": "landuse",
        filter: ["match", ["get", "class"], ["industrial", "commercial", "retail", "railway"], true, false],
        paint: { "fill-color": T.industrial },
      },
      {
        id: "landcover-wood",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: ["==", ["get", "class"], "wood"],
        paint: { "fill-color": T.wood, "fill-antialias": false },
      },
      {
        id: "landcover-grass",
        type: "fill",
        source: "omt",
        "source-layer": "landcover",
        filter: ["match", ["get", "class"], ["grass", "farmland", "wetland"], true, false],
        paint: { "fill-color": T.grass, "fill-opacity": 0.8 },
      },
      {
        id: "park",
        type: "fill",
        source: "omt",
        "source-layer": "park",
        paint: { "fill-color": T.park, "fill-opacity": 0.9 },
      },
      {
        id: "hillshade",
        type: "hillshade",
        source: "hillshade-dem",
        layout: { visibility: vis(terrain) },
        paint: {
          "hillshade-shadow-color": T.hillShadow,
          "hillshade-highlight-color": T.hillHighlight,
          "hillshade-accent-color": T.hillAccent,
          "hillshade-exaggeration": 0.55,
        },
      },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": T.water } },
      {
        id: "water-edge",
        type: "line",
        source: "omt",
        "source-layer": "water",
        minzoom: 11,
        paint: { "line-color": T.waterLine, "line-width": 1, "line-opacity": 0.7, "line-blur": 1 },
      },
      {
        id: "waterway",
        type: "line",
        source: "omt",
        "source-layer": "waterway",
        paint: { "line-color": T.water, "line-width": zw([[10, 0.5], [16, 4]]) },
      },
      {
        id: "aeroway",
        type: "fill",
        source: "omt",
        "source-layer": "aeroway",
        filter: ["==", ["geometry-type"], "Polygon"],
        paint: { "fill-color": T.aeroway },
      },
      ...roadLayers(T),
      {
        id: "rail",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["==", ["get", "class"], "rail"],
        minzoom: 11,
        paint: { "line-color": T.rail, "line-width": zw([[11, 0.6], [16, 2.5]]), "line-dasharray": [3, 2] },
      },

      // ---- Google live traffic raster (proxied) -------------------------------------------------
      {
        id: "google-traffic",
        type: "raster",
        source: "google-traffic",
        layout: { visibility: vis(googleTiles) },
        paint: { "raster-opacity": 0.95, "raster-fade-duration": 200 },
      },

      // ---- Corridor congestion ------------------------------------------------------------------
      {
        id: "traffic-casing",
        type: "line",
        source: "traffic",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": T.trafficCasing,
          "line-width": zw([[10, 3], [13, 6], [16, 16], [19, 40]]),
          "line-opacity": 0.6,
        },
      },
      {
        id: "traffic-glow",
        type: "line",
        source: "traffic",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": zw([[10, 8], [13, 16], [16, 44], [19, 110]]),
          "line-blur": zw([[10, 6], [13, 12], [16, 30], [19, 80]]),
          "line-opacity": ["case", ["boolean", ["get", "focus"], false], 0.75, 0.38],
        },
      },
      {
        id: "traffic-line",
        type: "line",
        source: "traffic",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": zw([[10, 1.8], [13, 3.5], [16, 9], [19, 24]]),
        },
      },

      // ---- Route ------------------------------------------------------------------------------
      {
        id: "route-alts-casing",
        type: "line",
        source: "route-alts",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": T.casing, "line-width": zw([[10, 5], [14, 9], [17, 20]]), "line-opacity": 0.8 },
      },
      {
        id: "route-alts",
        type: "line",
        source: "route-alts",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": zw([[10, 2.5], [14, 5], [17, 13]]),
          "line-opacity": 0.75,
        },
      },
      {
        id: "sim-routes",
        type: "line",
        source: "sim-routes",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": ["case", ["boolean", ["get", "sel"], false], 6, 2.2],
          "line-opacity": ["case", ["boolean", ["get", "sel"], false], 0.95, 0.35],
        },
      },
      {
        id: "sim-progress",
        type: "line",
        source: "sim-progress",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#ffffff", "line-width": 3, "line-opacity": 0.85, "line-dasharray": [0.6, 1.4] },
      },
      {
        id: "route-live",
        type: "line",
        source: "route-live",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": zw([[10, 2], [14, 4], [17, 10]]),
          "line-dasharray": [1, 1.6],
          "line-opacity": 0.95,
        },
      },
      {
        id: "route-glow",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "rgba(0,0,0,0)", 1, "rgba(0,0,0,0)"],
          "line-width": zw([[10, 14], [14, 30], [17, 70], [19, 130]]),
          "line-blur": zw([[10, 8], [14, 18], [17, 44], [19, 84]]),
          "line-opacity": 0.7,
        },
      },
      {
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": ["get", "color"],
          "line-width": zw([[10, 4], [14, 8], [17, 18], [19, 36]]),
          "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "#ffffff", 1, "#ffffff"],
        },
      },
      {
        id: "route-core",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": zw([[10, 0.8], [14, 1.6], [17, 4], [19, 8]]),
          "line-opacity": 0.85,
        },
      },
      {
        id: "vehicle-trail",
        type: "line",
        source: "vehicle-trail",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": "#ffffff",
          "line-width": zw([[10, 3], [14, 6], [17, 14]]),
          "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "rgba(255,255,255,0)", 1, "rgba(255,255,255,0.9)"],
        },
      },
      {
        id: "route-turns",
        type: "circle",
        source: "route-turns",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2.5, 16, 6],
          "circle-color": "#0b0c0f",
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 11, 1.2, 16, 2.2],
          "circle-pitch-alignment": "map",
        },
      },
      {
        id: "incident-rings",
        type: "fill",
        source: "incident-rings",
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"] },
      },
      {
        id: "vehicle-beam",
        type: "fill",
        source: "vehicle-beam",
        paint: { "fill-color": ["get", "color"], "fill-opacity": ["get", "opacity"], "fill-antialias": false },
      },

      // ---- 3D -------------------------------------------------------------------------------
      {
        id: "buildings-3d",
        type: "fill-extrusion",
        source: "omt",
        "source-layer": "building",
        minzoom: 12.5,
        filter: ["!=", ["get", "hide_3d"], true],
        layout: { visibility: "visible" },
        paint: {
          "fill-extrusion-color": [
            "interpolate",
            ["linear"],
            ["coalesce", ["get", "render_height"], 8],
            0, B[0], 8, B[1], 18, B[2], 40, B[3], 80, B[4], 150, B[5],
          ],
          "fill-extrusion-height": [
            "interpolate", ["linear"], ["zoom"],
            12.5, 0,
            13.5, ["max", ["coalesce", ["get", "render_height"], 8], 4],
          ],
          "fill-extrusion-base": ["coalesce", ["get", "render_min_height"], 0],
          "fill-extrusion-opacity": T.buildingOpacity,
          "fill-extrusion-vertical-gradient": true,
          "fill-extrusion-pattern": facadeExpression(themeName),
        },
      },
      {
        // solid roof slab + parapet: hides the facade pattern on the roof face
        id: "buildings-roof",
        type: "fill-extrusion",
        source: "omt",
        "source-layer": "building",
        minzoom: 13.5,
        filter: ["!=", ["get", "hide_3d"], true],
        paint: {
          "fill-extrusion-color": [
            "interpolate", ["linear"], ["coalesce", ["get", "render_height"], 8],
            0, T.roofs[0], 12, T.roofs[1], 30, T.roofs[2], 60, T.roofs[3], 120, T.roofs[4],
          ],
          "fill-extrusion-base": ["max", 0, ["-", ["max", ["coalesce", ["get", "render_height"], 8], 4], 0.7]],
          "fill-extrusion-height": ["+", ["max", ["coalesce", ["get", "render_height"], 8], 4], 0.25],
          "fill-extrusion-opacity": 1,
          "fill-extrusion-vertical-gradient": false,
        },
      },
      {
        id: "building-hover",
        type: "fill-extrusion",
        source: "building-hover",
        paint: {
          "fill-extrusion-color": T.buildingHover,
          "fill-extrusion-height": ["+", ["get", "height"], 0.6],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 0.55,
        },
      },
      {
        id: "building-selected",
        type: "fill-extrusion",
        source: "building-selected",
        paint: {
          "fill-extrusion-color": T.buildingSelected,
          "fill-extrusion-height": ["+", ["get", "height"], 1],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 0.85,
        },
      },
      {
        id: "route-wall",
        type: "fill-extrusion",
        source: "route-wall",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": 0,
          "fill-extrusion-opacity": 0.32,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "stations-3d",
        type: "fill-extrusion",
        source: "stations",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 0.92,
        },
      },
      {
        id: "incident-3d",
        type: "fill-extrusion",
        source: "incident",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 0.5,
          "fill-extrusion-vertical-gradient": true,
        },
      },
      {
        id: "traffic-cars",
        type: "fill-extrusion",
        source: "traffic-cars",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "vehicle-3d",
        type: "fill-extrusion",
        source: "vehicle",
        paint: {
          "fill-extrusion-color": ["get", "color"],
          "fill-extrusion-height": ["get", "height"],
          "fill-extrusion-base": ["get", "base"],
          "fill-extrusion-opacity": 1,
        },
      },
      {
        id: "points",
        type: "circle",
        source: "points",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 6, 16, 11],
          "circle-color": ["get", "color"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 3,
          "circle-pitch-alignment": "map",
        },
      },

      // ---- Algorithm visualiser ---------------------------------------------------------------
      {
        id: "algo-visited",
        type: "circle",
        source: "algo-visited",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 1.6, 14, 3, 17, 6],
          "circle-color": ["interpolate", ["linear"], ["get", "k"], 0, "#7c5cff", 0.5, "#4f8dff", 1, "#4cc9f0"],
          "circle-opacity": 0.85,
          "circle-pitch-alignment": "map",
        },
      },
      {
        id: "algo-frontier",
        type: "circle",
        source: "algo-frontier",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 2, 14, 3.6, 17, 7],
          "circle-color": "#ffb020",
          "circle-stroke-color": "#0b0c0f",
          "circle-stroke-width": 0.6,
          "circle-pitch-alignment": "map",
        },
      },
      {
        id: "algo-path-casing",
        type: "line",
        source: "algo-path",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#0b0c0f", "line-width": zw([[10, 6], [14, 11], [17, 22]]), "line-opacity": 0.9 },
      },
      {
        id: "algo-path",
        type: "line",
        source: "algo-path",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-width": zw([[10, 3.5], [14, 7], [17, 15]]),
          "line-gradient": ["interpolate", ["linear"], ["line-progress"], 0, "#c8ff2e", 1, "#c8ff2e"],
        },
      },
      {
        id: "algo-current",
        type: "circle",
        source: "algo-current",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 11, 5, 16, 11],
          "circle-color": "#ffffff",
          "circle-stroke-color": "#c8ff2e",
          "circle-stroke-width": 3,
          "circle-pitch-alignment": "map",
        },
      },
      {
        id: "algo-endpoints",
        type: "circle",
        source: "algo-endpoints",
        paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 10, 6, 16, 11],
          "circle-color": ["match", ["get", "kind"], "start", "#2bd47d", "#ff3b5c"],
          "circle-stroke-color": "#ffffff",
          "circle-stroke-width": 3,
          "circle-pitch-alignment": "map",
        },
      },

      // ---- Labels -----------------------------------------------------------------------------
      {
        id: "road-label",
        type: "symbol",
        source: "omt",
        "source-layer": "transportation_name",
        minzoom: 13,
        filter: ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary", "tertiary"], true, false],
        layout: {
          visibility: vis(labels),
          "symbol-placement": "line",
          "text-field": nameExpr(),
          "text-font": FONT,
          "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 17, 13],
          "text-letter-spacing": 0.06,
          "text-max-angle": 30,
        },
        paint: { "text-color": T.roadLabel, "text-halo-color": T.halo, "text-halo-width": 1.4 },
      },
      {
        id: "poi-label",
        type: "symbol",
        source: "omt",
        "source-layer": "poi",
        minzoom: 15.5,
        filter: ["<=", ["coalesce", ["get", "rank"], 99], 30],
        layout: {
          visibility: vis(labels),
          "text-field": nameExpr(),
          "text-font": FONT,
          "text-size": 11,
          "text-max-width": 8,
          "text-anchor": "top",
          "text-optional": true,
        },
        paint: { "text-color": T.poiLabel, "text-halo-color": T.halo, "text-halo-width": 1.2 },
      },
      {
        id: "place-label",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        filter: ["match", ["get", "class"], ["suburb", "neighbourhood", "quarter", "village", "town", "hamlet"], true, false],
        minzoom: 11,
        layout: {
          visibility: vis(labels),
          "text-field": nameExpr(),
          "text-font": FONT_BOLD,
          "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10, 15, 14],
          "text-transform": "uppercase",
          "text-letter-spacing": 0.18,
          "text-max-width": 8,
        },
        paint: { "text-color": T.placeLabel, "text-halo-color": T.halo, "text-halo-width": 1.6, "text-opacity": 0.85 },
      },
      {
        id: "city-label",
        type: "symbol",
        source: "omt",
        "source-layer": "place",
        filter: ["==", ["get", "class"], "city"],
        maxzoom: 12,
        layout: {
          visibility: vis(labels),
          "text-field": nameExpr(),
          "text-font": FONT_BOLD,
          "text-size": 18,
          "text-transform": "uppercase",
          "text-letter-spacing": 0.3,
        },
        paint: { "text-color": T.placeLabel, "text-halo-color": T.halo, "text-halo-width": 2 },
      },
    ],
  };
}

/** Minimal flat style for the minimap. */
export function buildMinimapStyle(themeName = "night") {
  const T = THEMES[themeName];
  return {
    version: 8,
    sources: { omt: { type: "vector", url: "https://tiles.openfreemap.org/planet" }, traffic: geo() },
    layers: [
      { id: "bg", type: "background", paint: { "background-color": T.bg } },
      { id: "park", type: "fill", source: "omt", "source-layer": "park", paint: { "fill-color": T.park } },
      { id: "water", type: "fill", source: "omt", "source-layer": "water", paint: { "fill-color": T.water } },
      {
        id: "roads",
        type: "line",
        source: "omt",
        "source-layer": "transportation",
        filter: ["match", ["get", "class"], ["motorway", "trunk", "primary", "secondary"], true, false],
        paint: {
          "line-color": ["match", ["get", "class"], ["motorway", "trunk"], T.roads.trunk, T.roads.primary],
          "line-width": 1,
        },
      },
      {
        id: "traffic",
        type: "line",
        source: "traffic",
        paint: { "line-color": ["get", "color"], "line-width": 2 },
      },
    ],
  };
}
