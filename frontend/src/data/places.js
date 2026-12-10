// Emergency fleet [lon, lat] — 6 units per division
export const UNITS = [
  { id: "h-shifa", type: "hospital", code: "AMB-01", name: "Shifa International Hospital", coords: [73.0672, 33.6748] },
  { id: "h-pims", type: "hospital", code: "AMB-02", name: "PIMS Medical Complex (G-8/3)", coords: [73.0525, 33.7026] },
  { id: "h-poly", type: "hospital", code: "AMB-03", name: "FG Polyclinic Hospital (G-6/2)", coords: [73.0748, 33.7138] },
  { id: "h-krl", type: "hospital", code: "AMB-04", name: "KRL Hospital (G-9/1)", coords: [73.0352, 33.6884] },
  { id: "h-cda", type: "hospital", code: "AMB-05", name: "CDA Capital Hospital (G-6/2)", coords: [73.0772, 33.7165] },
  { id: "h-quaid", type: "hospital", code: "AMB-06", name: "Quaid-i-Azam Int. Hospital (Golra)", coords: [72.9896, 33.6664] },

  { id: "f-g7", type: "fire", code: "FIRE-01", name: "CDA Central Fire HQ (G-7/1)", coords: [73.0705, 33.7065] },
  { id: "f-f10", type: "fire", code: "FIRE-02", name: "Fire & Rescue Station (F-10)", coords: [73.0145, 33.6945] },
  { id: "f-i9", type: "fire", code: "FIRE-03", name: "Industrial Fire Station (I-9)", coords: [73.0565, 33.6635] },
  { id: "f-f8", type: "fire", code: "FIRE-04", name: "Sector Fire Post (F-8)", coords: [73.0418, 33.7102] },
  { id: "f-g11", type: "fire", code: "FIRE-05", name: "Western Fire Station (G-11)", coords: [73.0052, 33.6788] },
  { id: "f-blue", type: "fire", code: "FIRE-06", name: "Jinnah Ave / Blue Area Post", coords: [73.0638, 33.7126] },

  { id: "p-r15", type: "police", code: "POL-01", name: "Rescue 15 / Police HQ (G-8/4)", coords: [73.0586, 33.6997] },
  { id: "p-f6", type: "police", code: "POL-02", name: "Margalla / F-6 Police Station", coords: [73.0776, 33.7291] },
  { id: "p-g11", type: "police", code: "POL-03", name: "Ramna / G-11 Police Station", coords: [73.0055, 33.6785] },
  { id: "p-f10", type: "police", code: "POL-04", name: "Shalimar / F-10 Police Station", coords: [73.0168, 33.6968] },
  { id: "p-sabzi", type: "police", code: "POL-05", name: "Sabzi Mandi / I-10 Sector Unit", coords: [73.0341, 33.6681] },
  { id: "p-aap", type: "police", code: "POL-06", name: "Secretariat / Constitution Ave Unit", coords: [73.0912, 33.7265] },
];

export const SERVICE_PROFILES = {
  hospital: {
    key: "hospital",
    title: "Medical / Ambulance",
    badge: "EMS",
    icon: "medical",
    glyph: '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M9 3h6v6h6v6h-6v6H9v-6H3V9h6z"/></svg>',
    color: "#4cc9f0",
    glow: "#8be0f7",
    unitLabel: "Ambulance",
    speedFactor: 1.0,
    vehicle: { length: 6.2, width: 2.3, body: "#f8fafc", cabin: "#4cc9f0", lights: ["#ef4444", "#f8fafc"] },
  },
  fire: {
    key: "fire",
    title: "Fire & Rescue",
    badge: "FIRE",
    icon: "flame",
    glyph: '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M12 2s7 5.5 7 12a7 7 0 0 1-14 0c0-2.9 1.4-5.3 3-6.8.2 2 1.2 3.6 2.8 4.3C10.4 7.6 12 2 12 2z"/></svg>',
    color: "#ff5d3a",
    glow: "#ff9a80",
    unitLabel: "Fire Truck",
    speedFactor: 0.92,
    vehicle: { length: 9, width: 2.6, body: "#dc2626", cabin: "#fca5a5", lights: ["#f97316", "#fde047"] },
  },
  police: {
    key: "police",
    title: "Police / Rescue 15",
    badge: "LAW",
    icon: "shield",
    glyph: '<svg viewBox="0 0 24 24" width="11" height="11" fill="currentColor"><path d="M12 2 4 5v6c0 5 3.4 9.5 8 11 4.6-1.5 8-6 8-11V5l-8-3z"/></svg>',
    color: "#9b7bff",
    glow: "#c2b2ff",
    unitLabel: "Patrol Unit",
    speedFactor: 1.05,
    vehicle: { length: 5, width: 2.0, body: "#1e293b", cabin: "#e2e8f0", lights: ["#ef4444", "#3b82f6"] },
  },
};

// Camera presets [lon, lat]
export const LANDMARKS = [
  { id: "overview", name: "City Overview", short: "City", center: [73.055, 33.693], zoom: 12.4, pitch: 58, bearing: -20 },
  { id: "faisal", name: "Faisal Mosque", short: "Faisal", center: [73.0372, 33.7295], zoom: 16.6, pitch: 68, bearing: 35 },
  { id: "blue", name: "Blue Area", short: "Blue Area", center: [73.0655, 33.7155], zoom: 16.2, pitch: 70, bearing: -60 },
  { id: "centaurus", name: "Centaurus", short: "Centaurus", center: [73.0498, 33.7077], zoom: 17, pitch: 72, bearing: 20 },
  { id: "monument", name: "Pakistan Monument", short: "Monument", center: [73.0689, 33.6931], zoom: 16.6, pitch: 65, bearing: -30 },
  { id: "parliament", name: "Constitution Avenue", short: "Parliament", center: [73.0965, 33.7290], zoom: 16, pitch: 66, bearing: 60 },
  { id: "damanekoh", name: "Daman-e-Koh", short: "Margalla", center: [73.0560, 33.7393], zoom: 14.6, pitch: 76, bearing: 170 },
  { id: "nust", name: "NUST H-12", short: "NUST", center: [72.9904, 33.6425], zoom: 16, pitch: 64, bearing: 10 },
];

export const LEVEL_META = {
  NORMAL: { label: "Free flow", short: "FLOW", color: "#2bd47d" },
  SLOW: { label: "Slow", short: "SLOW", color: "#ffb020" },
  TRAFFIC_JAM: { label: "Jammed", short: "JAM", color: "#ff3b5c" },
};
