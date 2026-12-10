import { useEffect, useRef, useState } from "react";
import Icon from "./Icon";

const MODES = [
  { id: "explore", label: "Explore", icon: "cube" },
  { id: "route", label: "Route", icon: "route" },
  { id: "algo", label: "Algorithms", icon: "algo" },
  { id: "sim", label: "Simulation", icon: "sim" },
  { id: "dispatch", label: "Dispatch", icon: "siren" },
];

const LAYER_TOGGLES = [
  ["buildings", "3D buildings"],
  ["terrain", "Terrain & hills"],
  ["labels", "Labels"],
  ["traffic", "Traffic corridors"],
  ["cars", "Animated traffic"],
  ["googleTiles", "Google traffic tiles"],
];

function Clock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, []);
  const t = now.toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour12: false });
  const d = now.toLocaleDateString("en-GB", { timeZone: "Asia/Karachi", weekday: "short", day: "2-digit", month: "short" });
  return (
    <div className="clock">
      <span className="clock__time">{t}</span>
      <span className="clock__date">{d} · PKT</span>
    </div>
  );
}

export default function TopBar({ mode, onMode, theme, onTheme, opts, onToggle, engineInfo, trafficStatus, onHelp, trafficShown, onTrafficPanel }) {
  const [menu, setMenu] = useState(false);
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return;
    const close = (e) => !ref.current?.contains(e.target) && setMenu(false);
    window.addEventListener("pointerdown", close);
    return () => window.removeEventListener("pointerdown", close);
  }, [menu]);

  const provider = trafficStatus?.provider;

  return (
    <header className="topbar hud">
      <div className="brand">
        <div className="brand__mark">
          <span />
        </div>
        <div>
          <div className="brand__name">ORACLE</div>
          <div className="brand__sub">Islamabad · 3D Operations · v3.3</div>
        </div>
      </div>

      <nav className="modes" role="tablist">
        {MODES.map((m) => (
          <button
            key={m.id}
            role="tab"
            aria-selected={mode === m.id}
            className={`modes__btn ${mode === m.id ? "is-active" : ""} mode-${m.id}`}
            onClick={() => onMode(m.id)}
          >
            <Icon name={m.icon} size={15} />
            {m.label}
          </button>
        ))}
      </nav>

      <div className="topbar__right">
        <div className={`status-chip ${engineInfo ? "ok" : "bad"}`} title="C++ routing engine">
          <i />
          {engineInfo ? `ENGINE · ${(engineInfo.nodes / 1000).toFixed(1)}K NODES` : "ENGINE OFFLINE"}
        </div>
        <div
          className={`status-chip ${provider === "google" ? "ok" : provider ? "warn" : "bad"}`}
          title={provider === "google" ? "Live traffic from Google Maps Platform" : "Set GOOGLE_MAPS_API_KEY on the backend for live data"}
        >
          <i />
          {provider === "google" ? "GOOGLE LIVE" : provider ? "TRAFFIC SIM" : "TRAFFIC OFF"}
        </div>
        <Clock />
        <button className={`icon-btn ${trafficShown ? "is-on" : ""}`} onClick={onTrafficPanel} data-tip={mode === "sim" ? "Stats / traffic panel" : "Traffic panel"} aria-label="Toggle right panel">
          <Icon name={mode === "sim" ? "activity" : "traffic"} />
        </button>
        <button className="icon-btn" onClick={onTheme} title="Day / night (T)">
          <Icon name={theme === "night" ? "sun" : "moon"} />
        </button>
        <div className="menu-wrap" ref={ref}>
          <button className={`icon-btn ${menu ? "is-on" : ""}`} onClick={() => setMenu((v) => !v)} title="Layers">
            <Icon name="layers" />
          </button>
          {menu && (
            <div className="menu hud">
              <div className="menu__title">Layers</div>
              {LAYER_TOGGLES.map(([k, label]) => {
                const disabled = k === "googleTiles" && provider !== "google";
                return (
                  <label key={k} className={`switch-row ${disabled ? "is-disabled" : ""}`} title={disabled ? "Needs GOOGLE_MAPS_API_KEY + Map Tiles API" : ""}>
                    <span>{label}</span>
                    <input type="checkbox" checked={!!opts[k]} disabled={disabled} onChange={() => onToggle(k)} />
                    <span className="switch" />
                  </label>
                );
              })}
            </div>
          )}
        </div>
        <button className="icon-btn" onClick={onHelp} title="Controls (?)">
          <Icon name="keyboard" />
        </button>
      </div>
    </header>
  );
}
