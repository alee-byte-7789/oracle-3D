import Icon from "./Icon";
import PlaceInputs from "./PlaceInputs";
import { Panel } from "./ModePanels";
import { Counter, Segmented, Slider } from "./ui";
import { ALGORITHMS } from "../data/algos";



// events / second, log-spaced
const RATES = [10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 20000];

export default function AlgoPanel({ places, algo, setAlgo, optimize, setOptimize, onRun, loading, result, state, controls }) {
  const ready = places.points[0] && places.points[1];
  const meta = ALGORITHMS.find((a) => a.key === algo);
  const rateIdx = Math.max(0, RATES.findIndex((r) => r >= (state?.rate || 400)));
  const pct = state?.total ? (state.step / state.total) * 100 : 0;

  return (
    <Panel kicker="Algorithm visualizer" title="Watch the search" accent="#9b7bff">
      <PlaceInputs {...places} />

      <div className="algo-grid" role="radiogroup" aria-label="Algorithm">
        {ALGORITHMS.map((a) => (
          <button key={a.key} role="radio" aria-checked={algo === a.key} className={`algo-card ${algo === a.key ? "is-on" : ""}`} onClick={() => setAlgo(a.key)}>
            <b>{a.name}</b>
            <span className="algo-card__tags">
              {a.tags.map((t) => (
                <i key={t}>{t}</i>
              ))}
            </span>
          </button>
        ))}
      </div>
      <p className="muted algo-blurb">{meta.blurb}</p>

      <div className="row">
        <Segmented
          ariaLabel="Cost"
          value={optimize}
          onChange={setOptimize}
          options={[
            { value: "time", label: "Fastest" },
            { value: "distance", label: "Shortest" },
          ]}
        />
        <button className="btn btn--primary" onClick={onRun} disabled={!ready || loading}>
          <Icon name={loading ? "refresh" : "algo"} size={14} className={loading ? "spin-icon" : ""} />
          {loading ? "Tracing…" : "Visualize"}
        </button>
      </div>
      {!ready && <div className="callout" style={{ "--c": "#9b7bff" }}>
        <Icon name="pin" size={16} /> Set a start and destination — search above or click the map twice.
      </div>}

      {result && state?.loaded && (
        <div className="viz">
          <div className="viz__transport">
            <button className="icon-btn" onClick={controls.reset} data-tip="Reset" aria-label="Reset">
              <Icon name="restart" size={16} />
            </button>
            <button className="icon-btn" onClick={controls.prev} data-tip="Previous step" aria-label="Previous step" disabled={state.step === 0}>
              <Icon name="prev" size={16} />
            </button>
            <button className="icon-btn icon-btn--primary" onClick={state.playing ? controls.pause : controls.play} data-tip={state.playing ? "Pause" : "Play"} aria-label={state.playing ? "Pause" : "Play"}>
              <Icon name={state.playing ? "pause" : "play"} size={17} />
            </button>
            <button className="icon-btn" onClick={controls.next} data-tip="Next step" aria-label="Next step" disabled={state.done}>
              <Icon name="next" size={16} />
            </button>
            <button className="icon-btn" onClick={controls.finish} data-tip="Skip to result" aria-label="Skip to result" disabled={state.done}>
              <Icon name="finish" size={16} />
            </button>
          </div>

          <label className="scrub">
            <input
              type="range"
              min={0}
              max={state.total}
              value={state.step}
              onChange={(e) => controls.seek(Number(e.target.value))}
              style={{ "--p": `${pct}%` }}
              aria-label="Search progress"
            />
            <span className="scrub__nums">
              <span>event {state.step.toLocaleString()}</span>
              <span>{state.total.toLocaleString()}</span>
            </span>
          </label>

          <Slider
            label="Animation speed"
            value={rateIdx}
            min={0}
            max={RATES.length - 1}
            onChange={(i) => controls.setRate(RATES[i])}
            format={(i) => `${RATES[i].toLocaleString()} events/s`}
          />

          <div className="viz__stats">
            <div>
              <span>Visited</span>
              <b>
                <Counter value={state.visited} duration={200} />
              </b>
            </div>
            <div>
              <span>Frontier</span>
              <b>
                <Counter value={state.frontier} duration={200} />
              </b>
            </div>
            <div>
              <span>Engine</span>
              <b>
                {result.engine_ms}
                <small>ms</small>
              </b>
            </div>
          </div>

          {state.done && result.found && (
            <div className="viz__result">
              <Icon name="flag" size={16} />
              <span>
                Path found: <b>{result.distance_km.toFixed(2)} km</b> · <b>{result.time_min.toFixed(1)} min</b> after settling <b>{result.explored.toLocaleString()}</b> nodes.
              </span>
            </div>
          )}
          {result.truncated && <div className="tip">Trace capped at {result.events.length.toLocaleString()} of {result.events_total.toLocaleString()} events.</div>}

          <div className="viz__legend">
            <span><i className="lg-dot" style={{ background: "#2bd47d" }} /> Start</span>
            <span><i className="lg-dot" style={{ background: "#ff3b5c" }} /> Goal</span>
            <span><i className="lg-dot" style={{ background: "#ffb020" }} /> Frontier</span>
            <span><i className="lg-ramp" /> Visited (early → late)</span>
            <span><i className="lg-dot lg-dot--ring" /> Current</span>
            <span><i className="lg-line" /> Final path</span>
          </div>
        </div>
      )}
    </Panel>
  );
}
