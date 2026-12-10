// Same-origin in production builds (backend serves the frontend); local dev talks to uvicorn on :8000.
export const API = import.meta.env.VITE_API_URL || (import.meta.env.PROD ? window.location.origin : "http://127.0.0.1:8000");

async function getJSON(path, opts) {
  const res = await fetch(`${API}${path}`, opts);
  if (!res.ok) {
    let detail = res.statusText;
    try {
      detail = (await res.json()).detail || detail;
    } catch {
      /* not json */
    }
    throw new Error(typeof detail === "string" ? detail : JSON.stringify(detail));
  }
  return res.json();
}

const q = (a, b) => `from_lat=${a[1]}&from_lon=${a[0]}&to_lat=${b[1]}&to_lon=${b[0]}`;

export const api = {
  health: () => getJSON("/health"),
  route: (a, b, algo, mode) => getJSON(`/route?${q(a, b)}&algo=${algo}&mode=${mode}`),
  compare: (a, b, mode, { algos, geometry } = {}) =>
    getJSON(`/compare?${q(a, b)}&mode=${mode}${algos ? `&algos=${algos}` : ""}${geometry ? "&geometry=true" : ""}`),
  explore: (a, b, algo, mode) => getJSON(`/explore?${q(a, b)}&algo=${algo}&mode=${mode}`),
  trafficStatus: () => getJSON("/traffic/status"),
  corridors: (refresh = false) => getJSON(`/traffic/corridors${refresh ? "?refresh=true" : ""}`),
  trafficRoute: (a, b) => getJSON(`/traffic/route?${q(a, b)}`),
  eta: (origins, dest) =>
    getJSON("/traffic/eta", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ origins: origins.map((o) => [o[1], o[0]]), destination: [dest[1], dest[0]] }),
    }),
};
