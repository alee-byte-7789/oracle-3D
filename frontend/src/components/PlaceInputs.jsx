import { useEffect, useMemo, useRef, useState } from "react";
import Icon from "./Icon";
import { searchLocal, searchOnline, loadRecent, pushRecent, CATALOG } from "../lib/geocode";
import { allAreas } from "../lib/areas";
import { useSavedPlaces } from "../lib/useSaved";

const ICON_FOR = { recent: "history", search: "search", station: "siren", saved: "bookmark", area: "area" };

export function PlaceInput({ which, value, onPick, onClear, onPickOnMap, picking, autoFocus, placeholder }) {
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const [online, setOnline] = useState({ q: "", items: [], state: "idle" });
  const [active, setActive] = useState(0);
  const inputRef = useRef(null);
  const listId = `place-list-${which}`;

  // debounced online search (Photon / OpenStreetMap)
  useEffect(() => {
    const term = q.trim();
    if (term.length < 3) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      setOnline({ q: term, items: [], state: "loading" });
      searchOnline(term, ctl.signal)
        .then((items) => setOnline({ q: term, items, state: "ok" }))
        .catch((e) => e.name !== "AbortError" && setOnline({ q: term, items: [], state: "error" }));
    }, 260);
    return () => {
      clearTimeout(t);
      ctl.abort();
    };
  }, [q]);

  const term = q.trim();
  const savedRaw = useSavedPlaces();
  const groups = useMemo(() => {
    const saved = savedRaw.map((p) => ({ id: p.id, name: p.name, sub: p.note || "Saved place", coords: p.coords, kind: "saved" }));
    if (!term) {
      const recent = loadRecent();
      return [
        ...(saved.length ? [{ title: "Saved", icon: "bookmark", items: saved.slice(0, 6) }] : []),
        ...(recent.length ? [{ title: "Recent", icon: "history", items: recent }] : []),
        { title: "Suggestions", icon: "pin", items: CATALOG.filter((p) => p.kind === "landmark").slice(0, 5) },
      ];
    }
    const local = searchLocal(term, { saved, areas: allAreas() });
    const shown = new Set([...local.saved, ...local.areas, ...local.places].map((p) => p.name.toLowerCase()));
    const remote = online.q === term ? online.items.filter((r) => !shown.has(r.name.toLowerCase())) : [];
    return [
      ...(local.saved.length ? [{ title: "Saved", icon: "bookmark", items: local.saved }] : []),
      ...(local.areas.length ? [{ title: "Areas & sectors", icon: "area", items: local.areas }] : []),
      ...(local.places.length ? [{ title: "Places & stations", icon: "pin", items: local.places }] : []),
      ...(remote.length ? [{ title: "OpenStreetMap", icon: "search", items: remote }] : []),
    ];
  }, [term, online, savedRaw]);
  const flat = groups.flatMap((g) => g.items);
  const searching = term.length >= 3 && (online.q !== term || online.state === "loading");

  const choose = (p) => {
    if (p.kind !== "saved") pushRecent(p);
    onPick({ coords: p.coords, label: p.name });
    setQ("");
    setFocused(false);
    inputRef.current?.blur();
  };

  const onKey = (e) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setActive((a) => Math.min(flat.length - 1, a + 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === "Enter" && flat[active]) {
      e.preventDefault();
      choose(flat[active]);
    } else if (e.key === "Escape") {
      setFocused(false);
      inputRef.current?.blur();
    }
  };

  const open = focused && (flat.length > 0 || searching || (term.length >= 3 && online.state === "ok"));

  return (
    <div className={`place ${focused ? "is-focused" : ""} ${picking ? "is-picking" : ""}`}>
      <span className={`place__dot place__dot--${which}`}>{which === "search" ? <Icon name="search" size={15} /> : which === "start" ? "A" : "B"}</span>
      <input
        ref={inputRef}
        className="place__input"
        value={focused ? q : value || ""}
        placeholder={picking ? "Click the map…" : placeholder || (which === "start" ? "Choose starting point" : "Choose destination")}
        onFocus={() => {
          setFocused(true);
          setActive(0);
        }}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onChange={(e) => {
          setQ(e.target.value);
          setActive(0);
        }}
        onKeyDown={onKey}
        autoFocus={autoFocus}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={which === "search" ? "Search places" : which === "start" ? "Starting point" : "Destination"}
      />
      {value && !focused && (
        <button className="place__btn" onClick={onClear} data-tip="Clear" aria-label="Clear">
          <Icon name="close" size={14} />
        </button>
      )}
      {onPickOnMap && (
        <button className={`place__btn ${picking ? "is-on" : ""}`} onClick={onPickOnMap} data-tip="Pick on map" aria-label="Pick on map">
          <Icon name="crosshair" size={15} />
        </button>
      )}

      {open && (
        <div className="place__menu" id={listId} role="listbox">
          {groups.map((g) => (
            <div key={g.title} className="place__group">
              <div className="place__group-title">
                <Icon name={g.icon} size={12} /> {g.title}
              </div>
              {g.items.map((p) => {
                const i = flat.indexOf(p);
                return (
                  <button
                    key={p.id}
                    role="option"
                    aria-selected={i === active}
                    className={`place__item ${i === active ? "is-active" : ""}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onMouseEnter={() => setActive(i)}
                    onClick={() => choose(p)}
                  >
                    <Icon name={ICON_FOR[p.kind] || "pin"} size={14} />
                    <span>
                      <b>{p.name}</b>
                      <small>{p.sub}</small>
                    </span>
                  </button>
                );
              })}
            </div>
          ))}
          {searching && <div className="place__status">Searching OpenStreetMap…</div>}
          {!searching && term.length >= 3 && online.state === "error" && <div className="place__status">Online search unavailable — built-in places only.</div>}
          {!searching && term.length >= 3 && !flat.length && online.state !== "error" && <div className="place__status">No matches. Try a sector like “F-7” or one of your saved names.</div>}
        </div>
      )}
    </div>
  );
}

/** Start / destination inputs with swap. points: [coords|null, coords|null], labels: [string, string] */
export default function PlaceInputs({ points, labels, onSet, onClear, onSwap, onPickOnMap, picking }) {
  return (
    <div className="places">
      <PlaceInput
        which="start"
        value={labels[0]}
        onPick={(p) => onSet(0, p)}
        onClear={() => onClear(0)}
        onPickOnMap={() => onPickOnMap(0)}
        picking={picking === 0}
      />
      <PlaceInput
        which="end"
        value={labels[1]}
        onPick={(p) => onSet(1, p)}
        onClear={() => onClear(1)}
        onPickOnMap={() => onPickOnMap(1)}
        picking={picking === 1}
      />
      <span className="places__line" aria-hidden="true" />
      <button className="places__swap" onClick={onSwap} disabled={!points[0] && !points[1]} data-tip="Swap" aria-label="Swap start and destination">
        <Icon name="swap" size={15} />
      </button>
    </div>
  );
}
