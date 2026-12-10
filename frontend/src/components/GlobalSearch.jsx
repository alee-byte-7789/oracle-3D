import Icon from "./Icon";
import { PlaceInput } from "./PlaceInputs";

/** Floating search bar over the map (areas, sectors, landmarks, stations, saved pins, OSM). */
export default function GlobalSearch({ search }) {
  const r = search.result;
  return (
    <div className="global-search">
      <div className="global-search__bar hud">
        <PlaceInput which="search" value={r?.label || ""} placeholder="Search areas, sectors, places, saved pins…" onPick={search.pick} onClear={search.clear} />
      </div>
      {r && (
        <div className="search-result hud">
          <div className="search-result__head">
            <Icon name="pin" size={16} />
            <span>
              <b>{r.label}</b>
              <small className="mono">
                {r.coords[1].toFixed(5)}, {r.coords[0].toFixed(5)}
              </small>
            </span>
          </div>
          <div className="search-result__actions">
            <button className="btn btn--primary" onClick={search.directions}>
              <Icon name="route" size={14} /> Directions
            </button>
            <button className="btn" onClick={search.save}>
              <Icon name="bookmarkPlus" size={14} /> Save
            </button>
            <button className="icon-btn" onClick={search.clear} data-tip="Clear" aria-label="Clear search">
              <Icon name="close" size={15} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
