import Icon from "./Icon";

const fmtArea = (a) => (a >= 10000 ? `${(a / 10000).toFixed(2)} ha` : `${Math.round(a).toLocaleString()} m²`);

export default function BuildingCard({ info, onClose, onFocus, onRoute, onDispatch, onSave }) {
  const title = info.poi?.name || (info.height >= 40 ? "High-rise" : info.height >= 15 ? "Mid-rise building" : "Building");
  const kind = info.poi?.kind || "Structure";
  const tier = info.height >= 60 ? "Tower" : info.height >= 25 ? "High" : info.height >= 12 ? "Medium" : "Low";
  const bar = Math.min(100, (info.height / 120) * 100);
  return (
    <section className="building hud">
      <div className="building__head">
        <div className="building__icon">
          <Icon name="building" size={20} />
        </div>
        <div className="building__titles">
          <div className="panel__kicker">{kind}</div>
          <h3>{title}</h3>
        </div>
        <button className="icon-btn sm" onClick={onSave} data-tip="Save this place" aria-label="Save this place">
          <Icon name="bookmarkPlus" size={14} />
        </button>
        <button className="icon-btn sm" onClick={onClose} title="Close (Esc)">
          <Icon name="close" size={14} />
        </button>
      </div>

      <div className="building__body">
        <div className="building__elev">
          <div className="building__elev-track">
            <span style={{ height: `${bar}%` }} />
          </div>
          <div>
            <div className="stat__big">
              {info.height.toFixed(0)}
              <small>m</small>
            </div>
            <div className="stat__sub">
              {tier} · {info.estimated ? "height estimated" : "OSM height"}
            </div>
          </div>
        </div>
        <dl className="kv">
          <div>
            <dt>Floors</dt>
            <dd>~{info.floors}</dd>
          </div>
          <div>
            <dt>Footprint</dt>
            <dd>{fmtArea(info.area)}</dd>
          </div>
          <div>
            <dt>Ground elev.</dt>
            <dd>{info.elev != null ? `${Math.round(info.elev)} m` : "—"}</dd>
          </div>
          <div>
            <dt>Position</dt>
            <dd className="mono">
              {info.center[1].toFixed(4)}, {info.center[0].toFixed(4)}
            </dd>
          </div>
        </dl>
      </div>

      <div className="building__actions">
        <button className="btn btn--primary" onClick={onFocus}>
          <Icon name="orbit" size={14} /> Fly around
        </button>
        <button className="btn" onClick={onRoute}>
          <Icon name="route" size={14} /> Route here
        </button>
        <button className="btn btn--danger" onClick={onDispatch}>
          <Icon name="siren" size={14} /> Dispatch
        </button>
      </div>
    </section>
  );
}
