import { useEffect, useRef, useState } from "react";

const REDUCED = typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Animated number that eases towards its target value. */
export function Counter({ value, decimals = 0, suffix = "", duration = 650 }) {
  const [shown, setShown] = useState(value);
  const from = useRef(value);
  const shownRef = useRef(value);
  useEffect(() => {
    if (REDUCED || !Number.isFinite(value)) {
      shownRef.current = value;
      const id = requestAnimationFrame(() => setShown(value));
      return () => cancelAnimationFrame(id);
    }
    from.current = shownRef.current;
    const t0 = performance.now();
    let raf;
    const tick = (now) => {
      const t = Math.min(1, (now - t0) / duration);
      const e = 1 - (1 - t) ** 3;
      const v = from.current + (value - from.current) * e;
      shownRef.current = v;
      setShown(v);
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value, duration]);
  const n = Number.isFinite(shown) ? shown : 0;
  return (
    <span className="counter">
      {n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}
      {suffix && <small>{suffix}</small>}
    </span>
  );
}

/** Segmented button group with a sliding indicator. */
export function Segmented({ options, value, onChange, size = "md", ariaLabel }) {
  const idx = Math.max(0, options.findIndex((o) => o.value === value));
  return (
    <div className={`seg seg--${size}`} role="radiogroup" aria-label={ariaLabel} style={{ "--n": options.length, "--i": idx }}>
      <span className="seg__thumb" aria-hidden="true" />
      {options.map((o) => (
        <button
          key={String(o.value)}
          role="radio"
          aria-checked={o.value === value}
          className={`seg__opt ${o.value === value ? "is-on" : ""}`}
          onClick={() => onChange(o.value)}
          title={o.title}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Range slider with a filled track and a readable value. */
export function Slider({ label, value, min, max, step = 1, onChange, format = (v) => v, marks, disabled }) {
  const pct = ((value - min) / (max - min)) * 100;
  return (
    <label className={`slider ${disabled ? "is-disabled" : ""}`}>
      {label && (
        <span className="slider__head">
          <span>{label}</span>
          <b>{format(value)}</b>
        </span>
      )}
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        style={{ "--p": `${pct}%` }}
      />
      {marks && (
        <span className="slider__marks">
          {marks.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </span>
      )}
    </label>
  );
}

/** Labelled on/off switch. */
export function Switch({ label, checked, onChange, icon }) {
  return (
    <label className="switch-row">
      <span className="switch-row__label">
        {icon}
        {label}
      </span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span className="switch" />
    </label>
  );
}

/** Horizontal bar chart from real values. */
export function Bars({ rows, unit = "", max }) {
  const top = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div key={r.label} className="bars__row">
          <span className="bars__label">{r.label}</span>
          <span className="bars__track">
            <span style={{ width: `${(r.value / top) * 100}%`, background: r.color || "var(--accent)" }} />
          </span>
          <span className="bars__val">
            {r.display ?? r.value}
            {unit}
          </span>
        </div>
      ))}
    </div>
  );
}

