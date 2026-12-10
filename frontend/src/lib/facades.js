// Procedural building facades for fill-extrusion-pattern.
// Generated on a canvas at runtime: no image assets, one set per theme.
// Three families by height — houses, apartments, glass towers — each with two variants
// so neighbouring buildings don't look identical.

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
}

const SPEC = {
  night: {
    res: { wall: "#1b1e24", band: "#23272e", win: "#0d1015", lit: ["#ffcf7a", "#ffb45c", "#ffe3a8"], litP: 0.28, cols: 3, rows: 3 },
    apt: { wall: "#1d2129", band: "#262b34", win: "#0c0f14", lit: ["#ffd98f", "#fff1c9", "#ffbf6b"], litP: 0.34, cols: 4, rows: 4 },
    office: { wall: "#141a23", band: "#2a3342", win: "#1b2738", lit: ["#cfe6ff", "#9cc8ff", "#eaf4ff"], litP: 0.42, cols: 5, rows: 5, glass: true },
  },
  day: {
    res: { wall: "#efe9df", band: "#e2dacd", win: "#7f8fa3", lit: ["#9fb0c4"], litP: 0.25, cols: 3, rows: 3 },
    apt: { wall: "#e8e2d6", band: "#d9d0c1", win: "#71839a", lit: ["#93a7bf"], litP: 0.3, cols: 4, rows: 4 },
    office: { wall: "#dfe6ee", band: "#f4f7fa", win: "#8fb0cf", lit: ["#b7cde3", "#a6c2dd"], litP: 0.5, cols: 5, rows: 5, glass: true },
  },
};

function draw(spec, seed, size = 64) {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const g = c.getContext("2d");
  const r = rng(seed);
  g.fillStyle = spec.wall;
  g.fillRect(0, 0, size, size);
  const cw = size / spec.cols;
  const rh = size / spec.rows;
  for (let y = 0; y < spec.rows; y++) {
    // floor slab line
    g.fillStyle = spec.band;
    g.fillRect(0, y * rh + rh - (spec.glass ? 2 : 3), size, spec.glass ? 2 : 3);
    for (let x = 0; x < spec.cols; x++) {
      const lit = r() < spec.litP;
      g.fillStyle = lit ? spec.lit[Math.floor(r() * spec.lit.length)] : spec.win;
      if (spec.glass) {
        g.fillRect(x * cw + 1, y * rh + 1, cw - 2, rh - 4);
      } else {
        const ww = cw * 0.46;
        const wh = rh * 0.5;
        g.fillRect(x * cw + (cw - ww) / 2, y * rh + rh * 0.18, ww, wh);
      }
    }
  }
  return g.getImageData(0, 0, size, size);
}

export const FACADE_KINDS = ["res", "apt", "office"];
export const facadeId = (theme, kind, v) => `facade-${theme}-${kind}-${v}`;

/** Register all facade patterns for both themes (idempotent). */
export function addFacades(map) {
  let seed = 7;
  for (const theme of Object.keys(SPEC)) {
    for (const kind of FACADE_KINDS) {
      for (const v of [0, 1]) {
        const id = facadeId(theme, kind, v);
        if (!map.hasImage(id)) map.addImage(id, draw(SPEC[theme][kind], seed++ * 7919), { pixelRatio: 2 });
      }
    }
  }
}

/** Style expression choosing a facade by building height and id parity. */
export function facadeExpression(theme) {
  // variant from footprint height parity (feature ids are not reliable in OMT tiles)
  const v = ["%", ["floor", ["coalesce", ["get", "render_height"], 8]], 2];
  const pick = (kind) => ["case", ["==", v, 0], facadeId(theme, kind, 0), facadeId(theme, kind, 1)];
  return ["step", ["coalesce", ["get", "render_height"], 8], pick("res"), 14, pick("apt"), 40, pick("office")];
}
