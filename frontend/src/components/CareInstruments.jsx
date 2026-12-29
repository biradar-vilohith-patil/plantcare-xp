import { useEffect, useState } from "react";

/** Counts a number up to its final value once, for the dashboard entrance. */
export function useCountUp(target, { animate = false, delay = 0, duration = 700 } = {}) {
  const [value, setValue] = useState(animate ? 0 : target);

  useEffect(() => {
    if (!animate) {
      setValue(target);
      return undefined;
    }
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      setValue(target);
      return undefined;
    }
    let raf = 0;
    const start = performance.now() + delay;
    const step = (now) => {
      const p = Math.min(1, Math.max(0, (now - start) / duration));
      setValue(target * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, animate, delay, duration]);

  return value;
}

const tickClass = (filled, entering) => {
  if (!filled) return "dh4-tick-off";
  if (!entering) return "dh4-tick-on";
  return "dh4-tick-on dh4-tick-enter";
};
const enterStyle = (filled, entering, index, delayBase) =>
  filled && entering ? { animationDelay: `${delayBase + index * 10}ms` } : undefined;

/**
 * Radial gauge of thin tick marks, built from value / goal: 40 ticks clockwise
 * from 12 o'clock, a marker dot on every 5th tick, the percentage in the centre.
 */
export function RadialGauge({ value, goal, shown, entering, label, ticks = 40, markerEvery = 5 }) {
  const safeGoal = goal > 0 ? goal : 0;
  const pct = safeGoal ? Math.min(1, value / safeGoal) : 0;
  const shownPct = safeGoal ? Math.min(1, (shown ?? value) / safeGoal) : 0;
  const on = Math.round(pct * ticks);

  const marks = [];
  for (let i = 0; i < ticks; i += 1) {
    const a = (i / ticks) * Math.PI * 2;
    const filled = i < on;
    marks.push(
      <line
        key={`t${i}`}
        x1={72 + 36.6 * Math.sin(a)}
        y1={72 - 36.6 * Math.cos(a)}
        x2={72 + 62.7 * Math.sin(a)}
        y2={72 - 62.7 * Math.cos(a)}
        stroke="currentColor"
        strokeWidth="1.5"
        className={tickClass(filled, entering)}
        style={enterStyle(filled, entering, i, 820)}
      />
    );
  }
  for (let i = 0; i < ticks; i += markerEvery) {
    const a = (i / ticks) * Math.PI * 2;
    const filled = i < on;
    marks.push(
      <circle
        key={`d${i}`}
        cx={72 + 71.1 * Math.sin(a)}
        cy={72 - 71.1 * Math.cos(a)}
        r="1.12"
        fill="currentColor"
        className={filled ? (entering ? "dh4-dot-on dh4-tick-enter" : "dh4-dot-on") : "dh4-dot-off"}
        style={enterStyle(filled, entering, i, 820)}
      />
    );
  }

  return (
    <div className="dh4-gauge" data-value={value} data-goal={goal} role="img" aria-label={label}>
      <svg viewBox="0 0 144 144" aria-hidden="true">
        {marks}
      </svg>
      <span className="dh4-gauge-pct" aria-hidden="true">
        {Math.round(shownPct * 100)}%
      </span>
    </div>
  );
}

/** Strip of thin ticks across the full card width, a dot every 12th tick. */
export function TickStrip({ value, goal, entering, label, markerEvery = 12 }) {
  const safeGoal = goal > 0 ? goal : 0;
  const pct = safeGoal ? Math.min(1, value / safeGoal) : 0;
  const ticks = markerEvery * 4 + 1;
  const on = Math.round(pct * ticks);

  const cells = [];
  for (let i = 0; i < ticks; i += 1) {
    const filled = i < on;
    cells.push(
      <span key={i} className="dh4-tcell">
        {i % markerEvery === 0 ? (
          <span
            className={
              filled ? (entering ? "dh4-mark dh4-dot-on dh4-tick-enter" : "dh4-mark dh4-dot-on") : "dh4-mark dh4-dot-off"
            }
            style={enterStyle(filled, entering, i, 820)}
          />
        ) : null}
        <span className={`dh4-t ${tickClass(filled, entering)}`} style={enterStyle(filled, entering, i, 820)} />
      </span>
    );
  }

  return (
    <div className="dh4-strip" data-value={value} data-goal={goal} role="img" aria-label={label}>
      <div className="dh4-ticks">{cells}</div>
    </div>
  );
}

/** Grouped ticks: 12 groups of 5, one tick per unit of the goal, every 15th taller. */
export function GroupedTicks({ value, goal, entering, label, groups = 12, per = 5 }) {
  const total = groups * per;
  const lit = goal > 0 ? Math.min(total, Math.round((value / goal) * total)) : 0;
  const perQuarter = 3 * per;

  const blocks = [];
  let index = 0;
  for (let g = 0; g < groups; g += 1) {
    const ticks = [];
    for (let j = 0; j < per; j += 1) {
      const filled = index < lit;
      ticks.push(
        <span
          key={j}
          className={`dh4-t ${index % perQuarter === 0 ? "is-major " : ""}${tickClass(filled, entering)}`}
          style={enterStyle(filled, entering, index, 820)}
        />
      );
      index += 1;
    }
    blocks.push(
      <span key={g} className="dh4-group">
        {ticks}
      </span>
    );
  }

  return (
    <div className="dh4-groups" data-value={value} data-goal={goal} role="img" aria-label={label}>
      {blocks}
      <span className={`dh4-t ${lit < total ? "dh4-tick-off" : "dh4-tick-on"}`} />
    </div>
  );
}