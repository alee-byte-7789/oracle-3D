import Icon from "./Icon";
import PlaceInputs from "./PlaceInputs";
import { Counter } from "./ui";
import { ALGO_LABEL } from "../data/algos";
import { LANDMARKS, SERVICE_PROFILES, UNITS, LEVEL_META } from "../data/places";
import { haversine } from "../lib/geo";

export function Panel({ title, kicker, accent, children, className = "" }) {
  return (
    <section className={`panel hud ${className}`} style={accent ? { "--accent": accent } : undefined}>
      <div className="panel__head">
        {kicker && <div className="panel__kicker">{kicker}</div>}
        <h2 className="panel__title">{title}</h2>
      </div>
      {children}
    </section>
  );
}

export function LevelBar({ segments }) {
  if (!segments?.length) return null;
  const parts = segments.map((s) => {
    let len = 0;
    for (let i = 1; i < s.coordinates.length; i++) len += haversine(s.coordinates[i - 1], s.coordinates[i]);
    return { level: s.level, len };
  });
  const total = parts.reduce((a, p) => a + p.len, 0) || 1;
  return (
    <div className="levelbar">
      {parts.map((p, i) => (
        <span key={i} style={{ width: `${(p.len / total) * 100}%`, background: LEVEL_META[p.level]?.color }} />
      ))}
    </div>
  );
}

function FleetToggles({ visibleTypes, setVisibleTypes }) {
  return (
    <div className="chips">
      {Object.values(SERVICE_PROFILES).map((p) => (
        <button
          key={p.key}
          className={`chip ${visibleTypes[p.key] ? "is-on" : ""}`}
          style={{ "--c": p.color }}
          onClick={() => setVisibleTypes((v) => ({ ...v, [p.key]: !v[p.key] }))}
        >
          <span className="chip__dot" />
          {p.badge} <small>{UNITS.filter((u) => u.type === p.key).length}</small>
        </button>
      ))}
    </div>
  );
}

// ------------------------------------------------------------------------------------------------
export function ExplorePanel({ camera, onFly, visibleTypes, setVisibleTypes, saved = [], savedActions }) {
  return (
    <Panel kicker="Mode · 01" title="Explore the city" accent="#c8ff2e">
      <p className="muted">
        Click any building to inspect it. <b>Drag</b> to pan, <b>right-drag</b> to orbit, <b>scroll</b> to zoom — or fly with <kbd>W</kbd>
        <kbd>A</kbd>
        <kbd>S</kbd>
        <kbd>D</kbd>.
      </p>
      <div className="section-label">Fly to</div>
      <div className="landmarks">
        {LANDMARKS.map((lm, i) => (
          <button key={lm.id} className="landmark" onClick={() => onFly(lm)}>
            <span className="landmark__key">{i + 1}</span>
            <span className="landmark__name">{lm.name}</span>
          </button>
        ))}
      </div>
      <div className="section-label">My places</div>
      <button className={`btn btn--block saved-add ${savedActions?.picking ? "btn--primary" : ""}`} onClick={savedActions?.pin} style={{ marginTop: 0 }}>
        <Icon name="bookmarkPlus" size={14} /> {savedActions?.picking ? "Click the map to drop a pin…" : "Pin a spot"}
      </button>
      {saved.length === 0 ? (
        <p className="hint">Pin places with names you'll remember (“Home”, “Gate 4”) and find them from any search box. Tip: right-click the map.</p>
      ) : (
        <div className="saved-list">
          {saved.map((p) => (
            <div key={p.id} className="saved-row">
              <button className="saved-row__main" onClick={() => savedActions.fly(p)} data-tip="Fly here">
                <Icon name="bookmark" size={14} />
                <span>
                  <b>{p.name}</b>
                  {p.note && <small>{p.note}</small>}
                </span>
              </button>
              <button className="icon-btn sm" onClick={() => savedActions.route(p)} data-tip="Route here" aria-label={`Route to ${p.name}`}>
                <Icon name="route" size={14} />
              </button>
              <button className="icon-btn sm" onClick={() => savedActions.edit(p)} data-tip="Rename / delete" aria-label={`Edit ${p.name}`}>
                <Icon name="pencil" size={14} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="section-label">Emergency fleet</div>
      <FleetToggles visibleTypes={visibleTypes} setVisibleTypes={setVisibleTypes} />
      {camera.zoom < 13 && <div className="tip">Zoom past level 13 to raise the 3D skyline.</div>}
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------

export function RoutePanel({
  places,
  algo,
  setAlgo,
  optimize,
  setOptimize,
  routes,
  routeIdx,
  setRouteIdx,
  loading,
  turns,
  compare,
  live,
  liveState,
  showLive,
  setShowLive,
  onDrive,
  onSimulate,
  onReset,
  progress,
}) {
  const route = routes[routeIdx];
  const maxMs = Math.max(...compare.map((c) => c.engine_ms || 0), 0.001);
  const maxExp = Math.max(...compare.map((c) => c.explored || 0), 1);
  return (
    <Panel kicker="Route finder" title="Where to?" accent="#c8ff2e">
      <PlaceInputs {...places} />

      <div className="row">
        <label className="field">
          <span>Algorithm</span>
          <select value={algo} onChange={(e) => setAlgo(e.target.value)}>
            <option value="astar">A* (heuristic)</option>
            <option value="dijkstra">Dijkstra</option>
            <option value="bfs">BFS (fewest segments)</option>
            <option value="dfs">DFS (demo only)</option>
          </select>
        </label>
        <label className="field">
          <span>Optimize</span>
          <select value={optimize} onChange={(e) => setOptimize(e.target.value)}>
            <option value="time">Fastest</option>
            <option value="distance">Shortest</option>
          </select>
        </label>
      </div>

      {loading && !route && (
        <div className="scanning" style={{ "--c": "#c8ff2e" }}>
          <span className="scanning__bar" />
          Computing route in the C++ engine…
        </div>
      )}

      {route && (
        <div className="result">
          <div className="result__grid">
            <div>
              <div className="stat__label">Engine ETA</div>
              <div className="stat__big">
                <Counter value={route.time_min} decimals={1} suffix="min" />
              </div>
              <div className="stat__sub">
                {route.distance_km.toFixed(2)} km · {turns} turn{turns === 1 ? "" : "s"}
              </div>
            </div>
            <div className="result__live">
              <div className="stat__label">
                Live ETA <span className={`src ${live?.source === "google" ? "google" : "sim"}`}>{live?.source === "google" ? "GOOGLE" : "SIM"}</span>
              </div>
              {live ? (
                <>
                  <div className="stat__big" style={{ color: LEVEL_META[live.level]?.color }}>
                    <Counter value={live.duration_min} decimals={1} suffix="min" />
                  </div>
                  <div className="stat__sub">{live.delay_min > 0 ? `+${live.delay_min.toFixed(1)} min traffic delay` : "No traffic delay"}</div>
                </>
              ) : (
                <div className="stat__sub">{liveState === "loading" ? "Querying traffic…" : liveState === "idle" ? "—" : "Unavailable"}</div>
              )}
            </div>
          </div>
          {live && <LevelBar segments={live.segments} />}
          <div className="result__meta">
            <span>{route.explored.toLocaleString()} nodes explored</span>
            <span>{route.engine_ms} ms in C++</span>
          </div>
          <div className="row">
            <button className="btn btn--primary" onClick={onDrive}>
              <Icon name={progress > 0 && progress < 1 ? "pause" : "play"} size={14} /> {progress > 0 && progress < 1 ? `Stop · ${Math.round(progress * 100)}%` : "Drive it"}
            </button>
            <button className="btn" onClick={onSimulate} data-tip="Add a vehicle on this route">
              <Icon name="sim" size={14} /> Simulate
            </button>
          </div>
          {live && (
            <label className="mini-toggle">
              <input type="checkbox" checked={showLive} onChange={(e) => setShowLive(e.target.checked)} /> Show traffic-coloured path
            </label>
          )}
        </div>
      )}

      {routes.length > 1 && (
        <div className="alts">
          <div className="section-label">Routes</div>
          {routes.map((r, i) => (
            <button key={r.key} className={`alt ${i === routeIdx ? "is-on" : ""}`} onClick={() => setRouteIdx(i)} style={{ "--c": r.color }}>
              <span className="alt__swatch" />
              <span className="alt__name">
                <b>{r.label}</b>
                <small>{r.note}</small>
              </span>
              <span className="alt__nums">
                <b>{r.time_min.toFixed(1)} min</b>
                <small>{r.distance_km.toFixed(1)} km</small>
              </span>
            </button>
          ))}
        </div>
      )}

      {compare.length > 0 && (
        <div className="bench">
          <div className="section-label">Algorithm benchmark · same trip</div>
          {compare.map((c) => (
            <div key={c.algo} className={`bench__row ${c.algo === algo ? "is-current" : ""}`}>
              <div className="bench__name">{ALGO_LABEL[c.algo] || c.algo}</div>
              <div className="bench__bars">
                <div className="bench__bar">
                  <span style={{ width: `${(c.explored / maxExp) * 100}%` }} />
                </div>
                <div className="bench__bar bench__bar--ms">
                  <span style={{ width: `${(c.engine_ms / maxMs) * 100}%` }} />
                </div>
              </div>
              <div className="bench__nums">
                <b>{c.time_min}m</b>
                <small>
                  {(c.explored / 1000).toFixed(1)}k · {c.engine_ms}ms
                </small>
              </div>
            </div>
          ))}
          <div className="legend-inline">
            <span className="lg lg--exp" /> nodes explored <span className="lg lg--ms" /> engine time
          </div>
        </div>
      )}

      {(places.points[0] || places.points[1] || route) && (
        <button className="btn btn--ghost btn--block" onClick={onReset}>
          <Icon name="trash" size={14} /> Clear route
        </button>
      )}
    </Panel>
  );
}

// ------------------------------------------------------------------------------------------------
export function DispatchPanel({ category, setCategory, dispatch, progress, onReset, onChase, visibleTypes, setVisibleTypes }) {
  const profile = SERVICE_PROFILES[category];
  const winner = dispatch?.winner;
  const pct = Math.round(progress * 100);
  return (
    <Panel kicker="Mode · 03" title="Emergency dispatch" accent={profile.color}>
      <div className="division-grid">
        {Object.values(SERVICE_PROFILES).map((p) => (
          <button
            key={p.key}
            className={`division ${category === p.key ? "is-active" : ""}`}
            style={{ "--c": p.color }}
            onClick={() => setCategory(p.key)}
          >
            <span className="division__icon"><Icon name={p.icon} size={18} /></span>
            <span className="division__badge">{p.badge}</span>
            <span className="division__title">{p.unitLabel}</span>
          </button>
        ))}
      </div>
      {!dispatch && (
        <div className="callout" style={{ "--c": profile.color }}>
          <Icon name="pin" size={16} /> Click anywhere on the map to raise a <b>{profile.title}</b> incident.
        </div>
      )}

      {dispatch?.loading && (
        <div className="scanning" style={{ "--c": profile.color }}>
          <span className="scanning__bar" />
          Scanning {UNITS.filter((u) => u.type === category).length} stations · A* + live traffic…
        </div>
      )}

      {winner && (
        <>
          <div className="winner" style={{ "--c": profile.color }}>
            <div className="winner__kicker">
              {dispatch.arrived ? "ON SCENE" : "DISPATCHED"} · {winner.code}
            </div>
            <div className="winner__name">{winner.name}</div>
            <div className="result__grid">
              <div>
                <div className="stat__label">
                  ETA <span className={`src ${winner.live ? (dispatch.liveSource === "google" ? "google" : "sim") : "eng"}`}>
                    {winner.live ? (dispatch.liveSource === "google" ? "GOOGLE" : "SIM") : "ENGINE"}
                  </span>
                </div>
                <div className="stat__big">
                  {winner.eta_min.toFixed(1)}
                  <small>min</small>
                </div>
              </div>
              <div>
                <div className="stat__label">Distance</div>
                <div className="stat__big">
                  {winner.distance_km.toFixed(1)}
                  <small>km</small>
                </div>
              </div>
            </div>
            {winner.live?.delay_min > 0 && <div className="stat__sub">Includes +{winner.live.delay_min.toFixed(1)} min of current traffic</div>}
            <div className="progress">
              <div className="progress__label">
                <span>{dispatch.arrived ? "Unit on scene" : "En route"}</span>
                <b>{pct}%</b>
              </div>
              <div className="progress__track">
                <span style={{ width: `${pct}%` }} />
              </div>
            </div>
            {!dispatch.arrived && (
              <button className="btn btn--primary btn--block" onClick={onChase}>
                <Icon name="chase" size={14} /> Chase cam <kbd>C</kbd>
              </button>
            )}
          </div>

          <div className="queue">
            <div className="section-label">Fleet ranking · live traffic aware</div>
            {dispatch.candidates.map((c, i) => (
              <div key={c.id} className={`queue__row ${i === 0 ? "is-first" : ""}`}>
                <span className="queue__rank">{i + 1}</span>
                <span className="queue__name">
                  <b>{c.code}</b> {c.name}
                </span>
                <span className="queue__eta">
                  {c.eta_min.toFixed(1)}m
                  {c.live && c.engine_min != null && <small>eng {c.engine_min.toFixed(1)}</small>}
                </span>
              </div>
            ))}
            {dispatch.liveError && <div className="tip">Live ETAs unavailable ({dispatch.liveError}); ranked by engine time.</div>}
          </div>
          <button className="btn btn--ghost btn--block" onClick={onReset}>
            Stand down
          </button>
        </>
      )}

      <div className="section-label">Visible fleets</div>
      <FleetToggles visibleTypes={visibleTypes} setVisibleTypes={setVisibleTypes} />
    </Panel>
  );
}
