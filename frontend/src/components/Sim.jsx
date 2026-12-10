import Icon from "./Icon";
import { Panel } from "./ModePanels";
import { Bars, Counter, Segmented, Slider, Switch } from "./ui";
import { fmtDuration } from "../lib/format";
import { VEHICLE_ORDER, VEHICLE_TYPES, vehicleDataURL } from "../lib/vehicles";
import { LEVEL_META } from "../data/places";

const PLAYBACK = [0.25, 0.5, 1, 2, 4, 8];
const FLEET_SIZES = [6, 12, 24];

export function VehicleThumb({ type, size = 28 }) {
  return <img className="veh-thumb" src={vehicleDataURL(type)} alt="" style={{ height: size }} />;
}

export function SimPanel({ sim, controls, newType, setNewType, globalKmh, setGlobalKmh, canUseRoute, spawning, pending, display, setDisplay }) {
  const s = sim?.stats;
  const playing = sim?.playing ?? true;
  return (
    <Panel kicker="Simulation" title="Traffic simulator" accent="#4cc9f0">
      <div className="sim-transport">
        <button className="btn btn--primary" onClick={() => controls.setPlaying(!playing)} disabled={!s?.total}>
          <Icon name={playing ? "pause" : "play"} size={14} /> {playing ? "Pause" : "Play"}
        </button>
        <button className="icon-btn" onClick={controls.restart} disabled={!s?.total} data-tip="Restart all vehicles" aria-label="Restart">
          <Icon name="restart" size={16} />
        </button>
        <button className="icon-btn" onClick={controls.clear} disabled={!s?.total} data-tip="Reset simulation" aria-label="Reset simulation">
          <Icon name="trash" size={16} />
        </button>
        <button className="icon-btn" onClick={controls.resetCamera} data-tip="Reset camera" aria-label="Reset camera">
          <Icon name="locate" size={16} />
        </button>
      </div>

      <div className="progress progress--sim">
        <div className="progress__label">
          <span>Fleet progress</span>
          <b>{Math.round((s?.progress || 0) * 100)}%</b>
        </div>
        <div className="progress__track" style={{ "--c": "#4cc9f0" }}>
          <span style={{ width: `${(s?.progress || 0) * 100}%` }} />
        </div>
      </div>

      <div className="section-label">Playback speed</div>
      <Segmented
        ariaLabel="Playback speed"
        size="sm"
        value={sim?.playback ?? 1}
        onChange={controls.setPlayback}
        options={PLAYBACK.map((x) => ({ value: x, label: `${x}×`, title: `Simulation runs at ${x}× real time` }))}
      />

      <div className="section-label">Vehicle speed</div>
      <Slider
        label="Global speed (all vehicles)"
        value={globalKmh}
        min={10}
        max={120}
        step={5}
        onChange={(v) => {
          setGlobalKmh(v);
          controls.setGlobalSpeed(v);
        }}
        format={(v) => `${v} km/h`}
        marks={["10", "40", "80", "120"]}
      />
      <p className="hint">Playback speed changes how fast time runs; vehicle speed is the real km/h along the road.</p>

      <div className="section-label">Add vehicles</div>
      <div className="type-picker" role="radiogroup" aria-label="Vehicle type">
        {VEHICLE_ORDER.map((t) => (
          <button key={t} role="radio" aria-checked={newType === t} className={`type-opt ${newType === t ? "is-on" : ""}`} onClick={() => setNewType(t)} data-tip={VEHICLE_TYPES[t].label}>
            <VehicleThumb type={t} size={40} />
            <span>{VEHICLE_TYPES[t].label}</span>
          </button>
        ))}
      </div>
      <div className="row">
        <button className="btn" onClick={controls.addOnRoute} disabled={!canUseRoute} data-tip={canUseRoute ? "Use the Route finder's route" : "Plan a route in Route first"}>
          <Icon name="route" size={14} /> On current route
        </button>
      </div>
      <div className="fleet-row">
        {FLEET_SIZES.map((n) => (
          <button key={n} className="btn" onClick={() => controls.spawnFleet(n)} disabled={spawning}>
            <Icon name="shuffle" size={14} /> {spawning ? "…" : `+${n}`}
          </button>
        ))}
      </div>
      <div className="callout" style={{ "--c": "#4cc9f0" }}>
        <Icon name="pin" size={16} />
        {pending ? <span>Now click the <b>destination</b> for the new {VEHICLE_TYPES[newType].label.toLowerCase()}.</span> : <span>Or click the map twice: <b>start</b>, then <b>destination</b>.</span>}
      </div>

      <div className="section-label">Display</div>
      <div className="switches">
        <Switch label="Vehicles" checked={display.vehicles} onChange={(v) => setDisplay("vehicles", v)} icon={<Icon name="car" size={14} />} />
        <Switch label="Vehicle routes" checked={display.routes} onChange={(v) => setDisplay("routes", v)} icon={<Icon name="route" size={14} />} />
        <Switch label="Traffic" checked={display.traffic} onChange={(v) => setDisplay("traffic", v)} icon={<Icon name="traffic" size={14} />} />
        <Switch label="Return trips (loop)" checked={sim?.loop ?? true} onChange={controls.setLoop} icon={<Icon name="repeat" size={14} />} />
      </div>

      {sim?.vehicles?.length > 0 && (
        <>
          <div className="section-label">Fleet · {sim.vehicles.length}</div>
          <div className="veh-list">
            {sim.vehicles.map((v) => (
              <button key={v.id} className={`veh-row ${sim.selectedId === v.id ? "is-on" : ""}`} onClick={() => controls.select(v.id)}>
                <VehicleThumb type={v.type} size={24} />
                <span className="veh-row__name">
                  <b>
                    {v.label} #{v.id}
                  </b>
                  <small>{v.to}</small>
                </span>
                <span className="veh-row__speed">
                  {v.paused ? "paused" : v.done ? "arrived" : `${Math.round(v.kmh)} km/h`}
                  <i style={{ width: `${v.progress * 100}%` }} />
                </span>
              </button>
            ))}
          </div>
        </>
      )}
    </Panel>
  );
}

export function SimDashboard({ sim, traffic, onClose }) {
  const s = sim?.stats || { total: 0, active: 0, avgKmh: 0, routeKm: 0, travelledKm: 0 };
  const vs = sim?.vehicles || [];
  const bins = [
    ["0–20", 0, 20],
    ["20–40", 20, 40],
    ["40–60", 40, 60],
    ["60–80", 60, 80],
    ["80+", 80, 999],
  ].map(([label, a, b]) => ({ label, value: vs.filter((v) => !v.done && !v.paused && v.kmh >= a && v.kmh < b && v.kmh > 0.5).length, color: "#4cc9f0" }));
  const mix = VEHICLE_ORDER.map((t) => ({ label: VEHICLE_TYPES[t].label, value: vs.filter((v) => v.type === t).length, color: VEHICLE_TYPES[t].color })).filter((r) => r.value);
  const segs = {};
  for (const c of traffic?.corridors || []) for (const sg of c.segments || []) segs[sg.level] = (segs[sg.level] || 0) + 1;
  const density = Object.entries(LEVEL_META).map(([k, m]) => ({ label: m.label, value: segs[k] || 0, color: m.color }));
  const longest = [...vs].sort((a, b) => b.routeKm - a.routeKm).slice(0, 5).map((v) => ({ label: `${v.label} #${v.id}`, value: v.routeKm, display: v.routeKm.toFixed(1), color: v.color }));

  return (
    <aside className="dash hud">
      <div className="traffic__head">
        <div>
          <div className="panel__kicker" style={{ color: "#4cc9f0" }}>Simulation dashboard</div>
          <h2 className="panel__title">Live fleet stats</h2>
        </div>
        <button className="icon-btn sm" onClick={onClose} data-tip="Show traffic report" aria-label="Show traffic report">
          <Icon name="traffic" size={14} />
        </button>
      </div>
      <div className="dash__clock">
        <Icon name="timer" size={15} />
        <span>Sim time</span>
        <b>{fmtDuration(sim?.simTime || 0)}</b>
        <em>{sim?.playing ? `${sim.playback}×` : "paused"}</em>
      </div>
      <div className="kpis">
        <div>
          <span>Active</span>
          <b><Counter value={s.active} /></b>
        </div>
        <div>
          <span>Total</span>
          <b><Counter value={s.total} /></b>
        </div>
        <div>
          <span>Avg speed</span>
          <b><Counter value={s.avgKmh} suffix="km/h" /></b>
        </div>
        <div>
          <span>Route km</span>
          <b><Counter value={s.routeKm} decimals={1} /></b>
        </div>
        <div>
          <span>Driven km</span>
          <b><Counter value={s.travelledKm} decimals={1} /></b>
        </div>
        <div>
          <span>Completed</span>
          <b><Counter value={sim?.completed || 0} /></b>
        </div>
      </div>
      {s.total === 0 ? (
        <div className="dash__empty">
          <Icon name="car" size={22} />
          <p>No vehicles yet. Add some from the Simulation panel. Every number here comes from the running simulation.</p>
        </div>
      ) : (
        <>
          <div className="section-label">Speed distribution · moving</div>
          <Bars rows={bins} />
          <div className="section-label">Vehicle mix</div>
          <Bars rows={mix} />
          <div className="section-label">Longest routes</div>
          <Bars rows={longest} unit=" km" />
        </>
      )}
      {traffic?.corridors?.length > 0 && (
        <>
          <div className="section-label">Traffic density · corridor segments</div>
          <Bars rows={density} />
        </>
      )}
    </aside>
  );
}

export function VehicleCard({ v, follow, controls, onClose }) {
  if (!v) return null;
  const status = v.paused ? "Paused" : v.done ? "Arrived" : v.kmh < 0.5 ? "Stopped" : "Moving";
  return (
    <section className="vcard hud">
      <div className="vcard__head">
        <div className="vcard__icon">
          <VehicleThumb type={v.type} size={40} />
        </div>
        <div className="building__titles">
          <div className="panel__kicker">
            {v.label} #{v.id} · <span className={`vstatus vstatus--${status.toLowerCase()}`}>{status}</span>
          </div>
          <h3>
            {v.from} <span className="arrow">→</span> {v.to}
          </h3>
        </div>
        <button className="icon-btn sm" onClick={onClose} data-tip="Close" aria-label="Close">
          <Icon name="close" size={14} />
        </button>
      </div>
      <div className="vcard__speed">
        <div className="speedo">
          <b>{Math.round(v.kmh)}</b>
          <span>km/h</span>
        </div>
        <Slider label="Vehicle speed" value={v.targetKmh} min={10} max={120} step={5} onChange={(k) => controls.setVehicleSpeed(v.id, k)} format={(k) => `${k} km/h`} />
      </div>
      <div className="progress__track vcard__bar" style={{ "--c": v.color }}>
        <span style={{ width: `${v.progress * 100}%` }} />
      </div>
      <dl className="kv kv--3">
        <div>
          <dt>Travelled</dt>
          <dd>{v.travelledKm.toFixed(2)} km</dd>
        </div>
        <div>
          <dt>Remaining</dt>
          <dd>{v.remainingKm.toFixed(2)} km</dd>
        </div>
        <div>
          <dt>ETA (sim)</dt>
          <dd>{v.done ? "—" : fmtDuration(v.etaS)}</dd>
        </div>
        <div>
          <dt>Route</dt>
          <dd>{v.routeKm.toFixed(2)} km</dd>
        </div>
        <div>
          <dt>Trips</dt>
          <dd>{v.trips}</dd>
        </div>
        <div>
          <dt>Progress</dt>
          <dd>{Math.round(v.progress * 100)}%</dd>
        </div>
      </dl>
      <div className="building__actions">
        <button className="btn" onClick={() => controls.toggleVehiclePause(v.id)}>
          <Icon name={v.paused ? "play" : "pause"} size={14} /> {v.paused ? "Resume" : "Pause"}
        </button>
        <button className={`btn ${follow ? "btn--primary" : ""}`} onClick={() => controls.setFollow(!follow)}>
          <Icon name="locate" size={14} /> {follow ? "Following" : "Follow"}
        </button>
        <button className="btn btn--danger" onClick={() => controls.remove(v.id)}>
          <Icon name="trash" size={14} /> Remove
        </button>
      </div>
    </section>
  );
}
