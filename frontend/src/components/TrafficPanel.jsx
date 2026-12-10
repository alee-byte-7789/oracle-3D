import Icon from "./Icon";
import { LevelBar } from "./ModePanels";
import { LEVEL_META } from "../data/places";

function cityStatus(idx) {
  if (idx == null) return { label: "No data", color: "#64748b" };
  if (idx < 1.15) return { label: "Flowing", color: LEVEL_META.NORMAL.color };
  if (idx < 1.4) return { label: "Busy", color: LEVEL_META.SLOW.color };
  return { label: "Congested", color: LEVEL_META.TRAFFIC_JAM.color };
}

function Gauge({ value }) {
  // value 1.0 (free) → 2.0+ (gridlock)
  const k = Math.max(0, Math.min(1, ((value ?? 1) - 1) / 1));
  const angle = -106 + k * 212;
  const st = cityStatus(value);
  return (
    <div className="gauge">
      <svg viewBox="0 0 120 80">
        <defs>
          <linearGradient id="gauge-grad" x1="0" x2="1">
            <stop offset="0" stopColor="#2bd47d" />
            <stop offset="0.5" stopColor="#ffb020" />
            <stop offset="1" stopColor="#ff3b5c" />
          </linearGradient>
        </defs>
        <path d="M14 70 A48 48 0 1 1 106 70" fill="none" stroke="#26282d" strokeWidth="8" strokeLinecap="round" />
        <path
          d="M14 70 A48 48 0 1 1 106 70"
          fill="none"
          stroke="url(#gauge-grad)"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={`${k * 179} 400`}
        />
        <g transform={`rotate(${angle} 60 56)`}>
          <line x1="60" y1="56" x2="60" y2="20" stroke="#f4f3ee" strokeWidth="2.5" strokeLinecap="round" />
        </g>
        <circle cx="60" cy="56" r="4.5" fill="#f4f3ee" />
      </svg>
      <div className="gauge__value" style={{ color: st.color }}>
        {value != null ? `${value.toFixed(2)}×` : "—"}
      </div>
      <div className="gauge__label">{st.label}</div>
    </div>
  );
}

export default function TrafficPanel({ open, setOpen, data, status, loading, error, focus, onFocus, onRefresh, googleTiles, onGoogleTiles, extraAction }) {
  const src = data?.source || status?.provider;
  const s = data?.summary;
  const updated = data?.updated_at ? new Date(data.updated_at).toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" }) : null;

  if (!open) {
    return (
      <button className="traffic-tab hud" onClick={() => setOpen(true)}>
        <Icon name="traffic" size={16} />
        <span>Traffic</span>
        {s && (
          <b style={{ color: cityStatus(s.city_index).color }}>{s.city_index ? `${s.city_index.toFixed(2)}×` : "—"}</b>
        )}
      </button>
    );
  }

  return (
    <aside className="traffic hud">
      <div className="traffic__head">
        <div>
          <div className="panel__kicker">Live congestion report</div>
          <h2 className="panel__title">Islamabad roads</h2>
        </div>
        <div className="traffic__actions">
          {extraAction}
          <button className={`icon-btn sm ${loading ? "spin" : ""}`} onClick={onRefresh} title="Refresh now" disabled={loading}>
            <Icon name="refresh" size={14} />
          </button>
          <button className="icon-btn sm" onClick={() => setOpen(false)} title="Collapse">
            <Icon name="close" size={14} />
          </button>
        </div>
      </div>

      <div className={`source-banner ${src === "google" ? "google" : "sim"}`}>
        <i />
        {src === "google" ? (
          <span>
            <b>Google Maps · live</b> Routes API traffic{updated && ` · ${updated}`}
          </span>
        ) : (
          <span>
            <b>Simulated feed</b> — add <code>GOOGLE_MAPS_API_KEY</code> to the backend for live data
          </span>
        )}
      </div>

      <div className="traffic__summary">
        <Gauge value={s?.city_index} />
        <div className="traffic__counts">
          <div>
            <b style={{ color: LEVEL_META.TRAFFIC_JAM.color }}>{s?.jammed ?? "—"}</b>
            <span>Jammed</span>
          </div>
          <div>
            <b style={{ color: LEVEL_META.SLOW.color }}>{s?.slow ?? "—"}</b>
            <span>Slow</span>
          </div>
          <div>
            <b>{s ? `+${Math.round(s.total_delay_min)}` : "—"}</b>
            <span>Delay min</span>
          </div>
        </div>
      </div>

      {error && <div className="tip tip--error">{error}</div>}
      {loading && !data && <div className="skeleton-list">{Array.from({ length: 5 }, (_, i) => <div key={i} className="skeleton" />)}</div>}

      <div className="corridors">
        {data?.corridors?.map((c) => {
          const meta = LEVEL_META[c.level];
          return (
            <button
              key={c.id}
              className={`corridor ${focus === c.id ? "is-focus" : ""}`}
              onClick={() => onFocus(focus === c.id ? null : c)}
              style={{ "--c": meta.color }}
            >
              <div className="corridor__top">
                <span className="corridor__name">{c.name}</span>
                <span className="pill" style={{ "--c": meta.color }}>
                  {meta.short}
                </span>
              </div>
              <div className="corridor__label">{c.label}</div>
              <LevelBar segments={c.segments} />
              <div className="corridor__stats">
                <span>
                  <b>{c.duration_min.toFixed(0)}</b> min <small>/ {c.static_min.toFixed(0)} typical</small>
                </span>
                <span className={c.delay_min >= 1 ? "delay" : "ok"}>{c.delay_min >= 0.5 ? `+${c.delay_min.toFixed(1)} min` : "on time"}</span>
                <span>
                  {c.avg_kmh ?? "—"} <small>km/h</small>
                </span>
              </div>
            </button>
          );
        })}
        {data?.failed?.length > 0 && (
          <div className="tip">
            {data.failed.length} corridor{data.failed.length > 1 ? "s" : ""} unavailable: {data.failed.map((f) => f.name).join(", ")}
          </div>
        )}
      </div>

      <div className="traffic__foot">
        <div className="legend">
          {Object.entries(LEVEL_META).map(([k, m]) => (
            <span key={k}>
              <i style={{ background: m.color }} /> {m.label}
            </span>
          ))}
        </div>
        <label className={`mini-toggle ${status?.provider !== "google" ? "is-disabled" : ""}`} title="Citywide Google traffic overlay (Map Tiles API)">
          <input type="checkbox" checked={googleTiles} disabled={status?.provider !== "google"} onChange={onGoogleTiles} /> All roads (Google tiles)
        </label>
      </div>
    </aside>
  );
}
