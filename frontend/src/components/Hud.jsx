import { useEffect, useRef } from "react";
import Icon from "./Icon";

export function CameraDock({ landmarks, onFly, orbit, onOrbit, chase, canChase, onChase, pitch, onPitch, onZoom }) {
  return (
    <div className="dock hud">
      <div className="dock__landmarks">
        {landmarks.map((lm, i) => (
          <button key={lm.id} className="dock__lm" onClick={() => onFly(lm)} title={`${lm.name} (${i + 1})`}>
            <span>{i + 1}</span>
            {lm.short}
          </button>
        ))}
      </div>
      <div className="dock__sep" />
      <div className="dock__tools">
        <button className="icon-btn" onClick={() => onZoom(1)} title="Zoom in (Z)">
          <Icon name="plus" />
        </button>
        <button className="icon-btn" onClick={() => onZoom(-1)} title="Zoom out (X)">
          <Icon name="minus" />
        </button>
        <button className={`icon-btn ${orbit ? "is-on" : ""}`} onClick={onOrbit} title="Cinematic orbit (O)">
          <Icon name="orbit" />
        </button>
        <button className={`icon-btn ${chase ? "is-on" : ""}`} onClick={onChase} disabled={!canChase && !chase} title="Chase camera (C)">
          <Icon name="chase" />
        </button>
        <button className="icon-btn text" onClick={onPitch} title="Toggle 2D / 3D">
          {pitch > 20 ? "2D" : "3D"}
        </button>
      </div>
    </div>
  );
}

export function Readout({ camera, cursor, onNorth }) {
  return (
    <div className="readout hud">
      <button className="compass" onClick={onNorth} title="Reset north">
        <div className="compass__rose" style={{ transform: `rotateX(${Math.min(camera.pitch, 60)}deg) rotate(${-camera.bearing}deg)` }}>
          <span className="compass__n">N</span>
          <span className="compass__needle" />
        </div>
      </button>
      <div className="readout__grid">
        <span>ZOOM</span>
        <b>{camera.zoom.toFixed(1)}</b>
        <span>PITCH</span>
        <b>{Math.round(camera.pitch)}°</b>
        <span>HDG</span>
        <b>{String(Math.round((camera.bearing + 360) % 360)).padStart(3, "0")}°</b>
        <span>CURSOR</span>
        <b className="mono">{cursor ? `${cursor.lat.toFixed(4)}, ${cursor.lng.toFixed(4)}` : "—"}</b>
        <span>ELEV</span>
        <b>{cursor?.elev != null ? `${Math.round(cursor.elev)} m` : "—"}</b>
      </div>
    </div>
  );
}

export function Minimap({ scene, bearing, pitch }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!scene || !ref.current) return;
    return scene.attachMinimap(ref.current);
  }, [scene]);
  return (
    <div className="minimap hud">
      <div ref={ref} className="minimap__map" />
      <div className="minimap__cone" style={{ transform: `translate(-50%, -100%) rotate(${bearing}deg)`, opacity: 0.35 + Math.min(pitch, 60) / 120 }} />
      <div className="minimap__dot" />
      <div className="minimap__label">TACTICAL</div>
    </div>
  );
}

const BOOT_LINES = [
  ["engine", "C++ routing engine"],
  ["map", "3D city tiles & terrain"],
  ["traffic", "Traffic feed"],
];

export function BootScreen({ boot, done, engineInfo }) {
  const settled = Object.values(boot).filter((v) => v !== "pending").length;
  const pct = Math.round((settled / 3) * 100);
  const text = (k, v) => {
    if (v === "pending") return "connecting…";
    if (k === "engine") return v === "ok" ? `${engineInfo?.nodes?.toLocaleString() ?? ""} nodes online` : "offline — start the API";
    if (k === "traffic") return v === "ok" ? "Google live" : v === "warn" ? "simulated (no API key)" : "unavailable";
    return v === "ok" ? "streaming" : "slow network";
  };
  return (
    <div className={`boot ${done ? "is-done" : ""}`}>
      <div className="boot__grid" />
      <div className="boot__card">
        <div className="brand brand--lg">
          <div className="brand__mark">
            <span />
          </div>
          <div>
            <div className="brand__name">ORACLE</div>
            <div className="brand__sub">Islamabad · 3D Operations</div>
          </div>
        </div>
        <div className="boot__bar">
          <span style={{ width: `${Math.max(8, pct)}%` }} />
        </div>
        <ul className="boot__lines">
          {BOOT_LINES.map(([k, label]) => (
            <li key={k} className={`is-${boot[k]}`}>
              <i />
              <span>{label}</span>
              <em>{text(k, boot[k])}</em>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const KEYS = [
  ["W A S D", "Fly / pan"],
  ["Q  E", "Rotate"],
  ["R  F", "Tilt up / down"],
  ["Z  X", "Zoom in / out"],
  ["1 – 8", "Landmark cameras"],
  ["O", "Cinematic orbit"],
  ["C", "Chase cam (vehicle)"],
  ["T", "Day / night"],
  ["H", "Hide HUD"],
  ["Esc", "Clear selection"],
  ["Right-drag", "Orbit with mouse"],
  ["Ctrl + drag", "Rotate & tilt"],
];

export function KeyHelp({ onClose }) {
  return (
    <div className="modal" onClick={onClose}>
      <div className="modal__card hud" onClick={(e) => e.stopPropagation()}>
        <div className="building__head">
          <div className="building__titles">
            <div className="panel__kicker">Controls</div>
            <h3>Flight controls</h3>
          </div>
          <button className="icon-btn sm" onClick={onClose}>
            <Icon name="close" size={14} />
          </button>
        </div>
        <div className="keys">
          {KEYS.map(([k, d]) => (
            <div key={k} className="keys__row">
              <span>
                {k.split(/\s+/).map((p, i) =>
                  p === "–" || p === "+" ? (
                    <em key={i}>{p}</em>
                  ) : (
                    <kbd key={i}>{p}</kbd>
                  )
                )}
              </span>
              <em>{d}</em>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function Toasts({ items }) {
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast toast--${t.kind}`}>
          {t.text}
        </div>
      ))}
    </div>
  );
}
