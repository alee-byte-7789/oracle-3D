// Vehicle catalogue: physical specs used by the simulator + top-down SVG silhouettes.
// Every silhouette is drawn nose-up (north) in a viewBox whose aspect matches the vehicle's
// real length/width, so the same px-per-metre scale sizes them all consistently.

export const VEHICLE_TYPES = {
  sedan: {
    key: "sedan",
    label: "Sedan",
    color: "#f4f3ee",
    length: 4.6,
    width: 1.85,
    accel: 3.0, // m/s²
    decel: 5.0,
    defaultKmh: 60,
  },
  suv: {
    key: "suv",
    label: "SUV",
    color: "#8f9aa6",
    length: 4.9,
    width: 2.0,
    accel: 2.6,
    decel: 4.6,
    defaultKmh: 55,
  },
  taxi: {
    key: "taxi",
    label: "Taxi",
    color: "#ffc21a",
    length: 4.5,
    width: 1.8,
    accel: 3.0,
    decel: 5.0,
    defaultKmh: 50,
  },
  bus: {
    key: "bus",
    label: "Bus",
    color: "#4cc9f0",
    length: 12,
    width: 2.55,
    accel: 1.2,
    decel: 3.0,
    defaultKmh: 40,
  },
  truck: {
    key: "truck",
    label: "Truck",
    color: "#ff8a3d",
    length: 9,
    width: 2.5,
    accel: 1.0,
    decel: 3.0,
    defaultKmh: 40,
  },
  motorcycle: {
    key: "motorcycle",
    label: "Motorcycle",
    color: "#ff3b5c",
    length: 2.2,
    width: 0.85,
    accel: 4.0,
    decel: 6.0,
    defaultKmh: 60,
  },
  police: {
    key: "police",
    label: "Police car",
    color: "#f4f6fb",
    length: 4.8,
    width: 1.88,
    accel: 3.4,
    decel: 5.4,
    defaultKmh: 70,
  },
  ambulance: {
    key: "ambulance",
    label: "Ambulance",
    color: "#f7f8fa",
    length: 5.9,
    width: 2.05,
    accel: 2.6,
    decel: 4.8,
    defaultKmh: 65,
  },
  fire: {
    key: "fire",
    label: "Fire truck",
    color: "#c8161d",
    length: 8.6,
    width: 2.5,
    accel: 1.6,
    decel: 4.0,
    defaultKmh: 55,
  },
};

export const VEHICLE_ORDER = ["sedan", "suv", "taxi", "bus", "truck", "motorcycle", "police", "ambulance", "fire"];

const GLASS = "#11161d";
const LIGHT = "#fff6c9";
const TAIL = "#ff3b5c";

// A shared drop-shadow so every vehicle sits on the road the same way.
const shadowDefs = (id) => `
  <defs>
    <filter id="${id}" x="-40%" y="-20%" width="180%" height="140%">
      <feGaussianBlur in="SourceAlpha" stdDeviation="1.6"/>
      <feOffset dx="1.2" dy="2" result="o"/>
      <feComponentTransfer><feFuncA type="linear" slope="0.55"/></feComponentTransfer>
      <feMerge><feMergeNode/><feMergeNode in="SourceGraphic"/></feMerge>
    </filter>
    <linearGradient id="${id}-g" x1="0" x2="1">
      <stop offset="0" stop-color="#000" stop-opacity=".22"/>
      <stop offset=".45" stop-color="#fff" stop-opacity=".18"/>
      <stop offset="1" stop-color="#000" stop-opacity=".25"/>
    </linearGradient>
  </defs>`;

function car(c, id, { roof = 0.36, rack = false, sign = false } = {}) {
  // viewBox 20 x 50  (≈ 1.8 m x 4.5 m)
  const roofTop = 50 * 0.36;
  const roofH = 50 * roof;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 26 56">${shadowDefs(id)}
  <g filter="url(#${id})">
    <path d="M4 3 Q10 -1 16 3 L18.4 10 Q19.6 25 18.6 43 Q18 48 14 49 L6 49 Q2 48 1.4 43 Q0.4 25 1.6 10 Z" fill="${c}"/>
    <path d="M4 3 Q10 -1 16 3 L18.4 10 Q19.6 25 18.6 43 Q18 48 14 49 L6 49 Q2 48 1.4 43 Q0.4 25 1.6 10 Z" fill="url(#${id}-g)"/>
    <path d="M3.6 13.5 Q10 10.5 16.4 13.5 L15.2 ${roofTop} L4.8 ${roofTop} Z" fill="${GLASS}"/>
    <rect x="4.6" y="${roofTop}" width="10.8" height="${roofH - 4}" rx="1.6" fill="${c}"/>
    <rect x="4.6" y="${roofTop}" width="10.8" height="${roofH - 4}" rx="1.6" fill="#fff" opacity=".1"/>
    <path d="M4.8 ${roofTop + roofH - 4} L15.2 ${roofTop + roofH - 4} L16 43 Q10 45 4 43 Z" fill="${GLASS}"/>
    ${rack ? `<rect x="6" y="${roofTop + 2}" width="8" height="${roofH - 8}" rx="1" fill="none" stroke="#0b0c0f" stroke-opacity=".45" stroke-width="1"/>` : ""}
    ${sign ? `<rect x="7" y="${roofTop + roofH / 2 - 4}" width="6" height="3.4" rx=".8" fill="#0b0c0f"/>` : ""}
    <rect x="0" y="13" width="2" height="3" rx="1" fill="${c}"/>
    <rect x="18" y="13" width="2" height="3" rx="1" fill="${c}"/>
    <rect x="3.6" y="1.4" width="3.4" height="1.8" rx=".9" fill="${LIGHT}"/>
    <rect x="13" y="1.4" width="3.4" height="1.8" rx=".9" fill="${LIGHT}"/>
    <rect x="3" y="47" width="3.6" height="1.6" rx=".8" fill="${TAIL}"/>
    <rect x="13.4" y="47" width="3.6" height="1.6" rx=".8" fill="${TAIL}"/>
  </g></svg>`;
}

function bus(c, id) {
  // viewBox 26 x 120  (2.55 m x 12 m)
  let windows = "";
  for (let y = 20; y < 108; y += 11) {
    windows += `<rect x="1.6" y="${y}" width="2.2" height="8" rx=".6" fill="${GLASS}"/><rect x="22.2" y="${y}" width="2.2" height="8" rx=".6" fill="${GLASS}"/>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 32 126">${shadowDefs(id)}
  <g filter="url(#${id})">
    <rect x="0.5" y="0" width="25" height="119" rx="4" fill="${c}"/>
    <rect x="0.5" y="0" width="25" height="119" rx="4" fill="url(#${id}-g)"/>
    <path d="M2.5 2.5 Q13 -0.5 23.5 2.5 L22.8 12 L3.2 12 Z" fill="${GLASS}"/>
    ${windows}
    <rect x="7" y="34" width="12" height="9" rx="1.5" fill="#0b0c0f" opacity=".35"/>
    <rect x="7" y="72" width="12" height="9" rx="1.5" fill="#0b0c0f" opacity=".35"/>
    <rect x="3" y="0.8" width="4" height="1.6" rx=".8" fill="${LIGHT}"/>
    <rect x="19" y="0.8" width="4" height="1.6" rx=".8" fill="${LIGHT}"/>
    <rect x="3" y="116.6" width="4" height="1.6" rx=".8" fill="${TAIL}"/>
    <rect x="19" y="116.6" width="4" height="1.6" rx=".8" fill="${TAIL}"/>
  </g></svg>`;
}

function truck(c, id) {
  // viewBox 25 x 90  (2.5 m x 9 m)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -3 31 96">${shadowDefs(id)}
  <g filter="url(#${id})">
    <rect x="1.5" y="0" width="22" height="19" rx="3.5" fill="${c}"/>
    <rect x="1.5" y="0" width="22" height="19" rx="3.5" fill="url(#${id}-g)"/>
    <path d="M3.5 2.5 Q12.5 0 21.5 2.5 L20.6 9 L4.4 9 Z" fill="${GLASS}"/>
    <rect x="0" y="6" width="1.8" height="3" rx=".9" fill="${c}"/>
    <rect x="23.2" y="6" width="1.8" height="3" rx=".9" fill="${c}"/>
    <rect x="9.5" y="19" width="6" height="3" fill="#2a2d33"/>
    <rect x="0.5" y="21.5" width="24" height="68" rx="1.8" fill="#e9e7df"/>
    <rect x="0.5" y="21.5" width="24" height="68" rx="1.8" fill="url(#${id}-g)"/>
    <path d="M4 28 H21 M4 40 H21 M4 52 H21 M4 64 H21 M4 76 H21" stroke="#0b0c0f" stroke-opacity=".18" stroke-width="1"/>
    <rect x="0.5" y="21.5" width="24" height="5" rx="1.5" fill="${c}"/>
    <rect x="3.5" y="0.7" width="4" height="1.6" rx=".8" fill="${LIGHT}"/>
    <rect x="17.5" y="0.7" width="4" height="1.6" rx=".8" fill="${LIGHT}"/>
    <rect x="2" y="87.4" width="4" height="1.6" rx=".8" fill="${TAIL}"/>
    <rect x="19" y="87.4" width="4" height="1.6" rx=".8" fill="${TAIL}"/>
  </g></svg>`;
}

function motorcycle(c, id) {
  // viewBox 9 x 22  (0.85 m x 2.2 m)
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-3 -2 15 26">${shadowDefs(id)}
  <g filter="url(#${id})">
    <rect x="3.4" y="0" width="2.2" height="5" rx="1.1" fill="#1d1f23"/>
    <rect x="3.4" y="17" width="2.2" height="5" rx="1.1" fill="#1d1f23"/>
    <rect x="0" y="5" width="9" height="1.4" rx=".7" fill="#2a2d33"/>
    <path d="M3 4.5 Q4.5 3.5 6 4.5 L6.6 16 Q4.5 18 2.4 16 Z" fill="${c}"/>
    <path d="M3 4.5 Q4.5 3.5 6 4.5 L6.6 16 Q4.5 18 2.4 16 Z" fill="url(#${id}-g)"/>
    <circle cx="4.5" cy="10.5" r="2.6" fill="#0b0c0f"/>
    <circle cx="4.5" cy="10.2" r="1.7" fill="${c}" opacity=".9"/>
    <rect x="3.6" y=".2" width="1.8" height="1.2" rx=".6" fill="${LIGHT}"/>
  </g></svg>`;
}

let uid = 0;
/** Inline SVG markup for a vehicle type, optionally in a custom colour. */
export function vehicleSVG(type, color) {
  const t = VEHICLE_TYPES[type] || VEHICLE_TYPES.sedan;
  const c = color || t.color;
  const id = `vs${++uid}`;
  switch (t.key) {
    case "bus":
      return bus(c, id);
    case "truck":
    case "fire":
      return truck(c, id);
    case "ambulance":
      return car(c, id, { roof: 0.5, rack: true });
    case "police":
      return car(c, id, { sign: true });
    case "motorcycle":
      return motorcycle(c, id);
    case "suv":
      return car(c, id, { roof: 0.42, rack: true });
    case "taxi":
      return car(c, id, { sign: true });
    default:
      return car(c, id);
  }
}

/** Data-URL version for <img> use in panels. */
export function vehicleDataURL(type, color) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(vehicleSVG(type, color))}`;
}
