import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Droplets, Eye, Leaf, Scissors, ShieldCheck, Sprout } from "lucide-react";
import CareDialog from "./CareDialog";
import { GroupedTicks, RadialGauge, TickStrip, useCountUp } from "./CareInstruments";
import { ACTIVITY_LABELS } from "../lib/labels";
import { localDayKey } from "../lib/gamification";
import { timeAgo } from "../lib/format";
import "./dailyRitual.css";

const DAY_SHORT = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const DAY_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const ACTIVITY_ICONS = {
  watering: Droplets,
  inspection: Eye,
  alert_review: ShieldCheck,
  fertilizing: Sprout,
  pruning: Scissors,
  repotting: Sprout,
  task: Sprout,
};

const fmt = (n) => Math.round(Number(n) || 0).toLocaleString("en-US");
const cx = (...parts) => parts.filter(Boolean).join(" ");

/**
 * "Today at the garden": the daily care loop.
 * Real data only: today's care per plant, XP this week against the weekly goal,
 * care days over 60 days, a fixed Mon–Sun chart of XP earned, and today's
 * plants with a one-tap care log. XP is awarded on the server.
 */
export default function DailyRitual({ plants = [], activities = [], progress = null, alerts = [], onCareLogged }) {
  const [entering, setEntering] = useState(false);
  const [activeDate, setActiveDate] = useState(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [careOpen, setCareOpen] = useState(false);
  const [carePlantId, setCarePlantId] = useState(null);
  const plotRef = useRef(null);
  const stickyRef = useRef(null);
  const bellWrapRef = useRef(null);

  // Entrance runs once per page load, never on later visits.
  useLayoutEffect(() => {
    if (window.__pcxpRitualEntered || document.visibilityState === "hidden") return undefined;
    window.__pcxpRitualEntered = true;
    setEntering(true);
    const timer = setTimeout(() => setEntering(false), 1600);
    return () => clearTimeout(timer);
  }, []);

  // Bell panel closes on outside press or Escape.
  useEffect(() => {
    if (!notifOpen) return undefined;
    const onDown = (event) => {
      if (!bellWrapRef.current?.contains(event.target)) setNotifOpen(false);
    };
    const onKey = (event) => {
      if (event.key === "Escape") setNotifOpen(false);
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [notifOpen]);

  // A tap on the chart holds the active bar until the next tap elsewhere.
  useEffect(() => {
    const onDown = (event) => {
      if (stickyRef.current && !plotRef.current?.contains(event.target)) {
        stickyRef.current = null;
        setActiveDate(null);
      }
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, []);

  const now = new Date();
  const todayKey = localDayKey(now);

  const weekDays = useMemo(() => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - ((now.getDay() + 6) % 7));
    return Array.from({ length: 7 }, (_, i) => {
      const day = new Date(d.getFullYear(), d.getMonth(), d.getDate() + i);
      return { key: localDayKey(day), label: DAY_SHORT[i], long: DAY_LONG[i], isToday: localDayKey(day) === todayKey };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [todayKey]);

  const xpByDay = new Map();
  const doneToday = new Map();
  const careDays = new Set();
  const cutoff = now.getTime() - 60 * 86400000;
  for (const activity of activities) {
    const when = new Date(activity.completed_at);
    const key = localDayKey(when);
    const xp = Number(activity.xp_awarded) || 0;
    xpByDay.set(key, (xpByDay.get(key) || 0) + xp);
    if (key === todayKey && activity.plant_id && !doneToday.has(activity.plant_id)) {
      doneToday.set(activity.plant_id, activity);
    }
    if (when.getTime() >= cutoff) careDays.add(key);
  }

  const totalPlants = plants.length;
  const doneCount = plants.filter((p) => doneToday.has(p.id)).length;
  const weekValues = weekDays.map((d) => xpByDay.get(d.key) || 0);
  const weekXp = weekValues.reduce((sum, v) => sum + v, 0);
  const dailyGoal = totalPlants * 10; // one watering per plant a day
  const weeklyGoal = dailyGoal * 7;
  const elapsedDays = Math.max(1, weekDays.findIndex((d) => d.isToday) + 1);
  const weekAvg = Math.round(weekXp / elapsedDays);
  const careDayCount = careDays.size;
  const maxDay = Math.max(...weekValues, 0);
  const top = dailyGoal > 0 ? Math.max(dailyGoal, maxDay) + dailyGoal * 0.08 : Math.max(maxDay, 1);
  const goalPct = dailyGoal > 0 ? (dailyGoal / top) * 100 : null;

  const level = progress?.level ?? 1;
  const totalXp = progress?.totalXp ?? 0;
  const toNext = progress?.toNext ?? 0;
  const levelPct = progress?.progress ?? 0;
  const streak = progress?.streak ?? 0;

  const countedXp = useCountUp(totalXp, { animate: entering, delay: 500, duration: 800 });
  const countedDone = useCountUp(doneCount, { animate: entering, delay: 800, duration: 700 });
  const countedWeekXp = useCountUp(weekXp, { animate: entering, delay: 800, duration: 700 });
  const countedCareDays = useCountUp(careDayCount, { animate: entering, delay: 800, duration: 700 });

  const dateLine = now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });
  let headline;
  if (!totalPlants) headline = "Start your garden today";
  else if (doneCount === totalPlants) headline = "Every plant is cared for today";
  else if (doneCount > 0) headline = `${doneCount} of ${totalPlants} plants cared for today`;
  else headline = "Your plants are waiting for care";

  const careNote = !totalPlants
    ? "Add a plant to start a routine"
    : doneCount === totalPlants
      ? "All done for today"
      : `${totalPlants - doneCount} plant${totalPlants - doneCount === 1 ? "" : "s"} left today`;
  const xpNote = !weeklyGoal
    ? "Add a plant to set a weekly goal"
    : weekXp >= weeklyGoal
      ? "Weekly goal reached"
      : `${weeklyGoal - weekXp} XP to the weekly goal`;
  const streakNote = streak ? `${streak}-day care streak` : "No care streak yet";

  const activeDay = activeDate && activeDate !== todayKey ? weekDays.find((d) => d.key === activeDate) : null;
  const metric = activeDay
    ? { pre: activeDay.label, value: fmt(xpByDay.get(activeDay.key) || 0), unit: "XP" }
    : { pre: "Avg", value: fmt(weekAvg), unit: "/ day" };

  /* chart interaction: hover, keyboard focus and touch tap all set the active bar */
  const colAt = (clientX) => {
    const plot = plotRef.current;
    if (!plot) return null;
    let best = null;
    let dist = Infinity;
    plot.querySelectorAll(".dh4-col").forEach((col) => {
      const r = col.getBoundingClientRect();
      const dx = clientX < r.left ? r.left - clientX : clientX > r.right ? clientX - r.right : 0;
      if (dx < dist) {
        dist = dx;
        best = col;
      }
    });
    return best;
  };
  const onPlotMove = (event) => {
    if (event.pointerType !== "mouse") return;
    const date = colAt(event.clientX)?.getAttribute("data-date");
    setActiveDate(date && date <= todayKey ? date : null);
  };
  const onPlotLeave = (event) => {
    if (event.pointerType !== "mouse" || stickyRef.current) return;
    setActiveDate(null);
  };
  const onPlotUp = (event) => {
    if (event.pointerType === "mouse") return;
    const date = colAt(event.clientX)?.getAttribute("data-date");
    if (!date || date > todayKey) return;
    if (stickyRef.current === date) {
      stickyRef.current = null;
      setActiveDate(null);
    } else {
      stickyRef.current = date;
      setActiveDate(date);
    }
  };
  const onColKey = (event, index) => {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    const next = weekDays[index + step];
    if (!next || next.key > todayKey) return;
    event.preventDefault();
    plotRef.current?.querySelector(`[data-date="${next.key}"]`)?.focus();
  };

  const openCare = (plantId) => {
    setCarePlantId(plantId);
    setCareOpen(true);
  };

  return (
    <section className={cx("dh4-section", entering && "dh4-enter")} data-dh4>
      <div className="dh4-bg" aria-hidden="true">
        <div className="dh4-bg-photo" />
        <div className="dh4-bg-tint" />
      </div>

      <div className="dh4-stage">
        <header className="dh4-head">
          <div>
            <p className="dh4-date">{dateLine}</p>
            <h2 className="dh4-title">{headline}</h2>
          </div>
          <div className="dh4-bellwrap" ref={bellWrapRef}>
            <button
              className="dh4-bell"
              type="button"
              aria-label="Notifications"
              aria-haspopup="dialog"
              aria-expanded={notifOpen}
              onClick={() => setNotifOpen((open) => !open)}
            >
              <Bell className="dh4-bell-icon" strokeWidth={1.8} aria-hidden="true" />
            </button>
            {notifOpen ? (
              <div className="dh4-notif" role="dialog" aria-label="Notifications">
                <p className="dh4-notif-head">Open alerts</p>
                {alerts.length ? (
                  <ul className="dh4-notif-list">
                    {alerts.slice(0, 4).map((alert) => (
                      <li key={alert.id} className="dh4-notif-item">
                        <span className="dh4-notif-dot" aria-hidden="true" />
                        <span className="dh4-notif-body">
                          <span className="dh4-notif-text">{alert.message}</span>
                          <span className="dh4-notif-time">
                            {alert.plant_name ? `${alert.plant_name} · ` : ""}
                            {timeAgo(alert.created_at)}
                          </span>
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="dh4-notif-empty">No open alerts. Every plant is inside its configured ranges.</p>
                )}
                <Link to="/alerts" className="dh4-notif-foot" onClick={() => setNotifOpen(false)}>
                  View alerts
                </Link>
              </div>
            ) : null}
          </div>
        </header>

        <div className="dh4-level" data-dh4-level>
          <div className="dh4-level-copy">
            <p className="dh4-label">Level {level}</p>
            <p className="dh4-level-xp">
              <span className="dh4-count">{fmt(countedXp)}</span>
              <small>XP</small>
            </p>
          </div>
          <div className="dh4-level-track">
            <div
              className="dh4-level-bar"
              role="progressbar"
              aria-label="Level progress"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={levelPct}
            >
              <span className="dh4-level-fill" style={{ width: `${levelPct}%` }} />
            </div>
            <div className="dh4-level-meta">
              <span>{toNext ? `${toNext} XP to level ${level + 1}` : "Top level reached"}</span>
              <span>{streakNote}</span>
            </div>
          </div>
        </div>

        <div className="dh4-cards">
          <div className="dh4-kpis">
            <article className="dh4-kpi dh4-kpi--care dh4-surf" style={{ "--dh4-j": 0 }}>
              <div className="dh4-surf-body">
                <div className="dh4-copy">
                  <p className="dh4-label">Care today</p>
                  <p className="dh4-num">
                    <span className="dh4-count">{Math.round(countedDone)}</span>
                    <small>
                      / {totalPlants} plant{totalPlants === 1 ? "" : "s"}
                    </small>
                  </p>
                  <p className="dh4-note">{careNote}</p>
                </div>
                <RadialGauge
                  value={doneCount}
                  goal={totalPlants}
                  shown={countedDone}
                  entering={entering}
                  label={
                    totalPlants
                      ? `${Math.round((doneCount / totalPlants) * 100)}% of today's care complete`
                      : "No plants yet"
                  }
                />
              </div>
            </article>

            <article className="dh4-kpi dh4-kpi--xp dh4-surf" style={{ "--dh4-j": 1 }}>
              <div className="dh4-surf-body dh4-copy">
                <p className="dh4-label">XP this week</p>
                <p className="dh4-num">
                  <span className="dh4-count">{fmt(countedWeekXp)}</span>
                  {weeklyGoal ? <small>/ {weeklyGoal} XP goal</small> : null}
                </p>
                <TickStrip
                  value={weekXp}
                  goal={weeklyGoal}
                  entering={entering}
                  label={weeklyGoal ? `${weekXp} of ${weeklyGoal} XP this week` : "No weekly goal yet"}
                />
                <p className="dh4-note">{xpNote}</p>
              </div>
            </article>

            <article className="dh4-kpi dh4-kpi--days dh4-surf" style={{ "--dh4-j": 2 }}>
              <div className="dh4-surf-body dh4-copy">
                <p className="dh4-label">Care days</p>
                <p className="dh4-num">
                  <span className="dh4-count">{Math.round(countedCareDays)}</span>
                  <small>of 60 days</small>
                </p>
                <GroupedTicks
                  value={careDayCount}
                  goal={60}
                  entering={entering}
                  label={`${careDayCount} of the last 60 days had care logged`}
                />
                <p className="dh4-note">{streakNote}</p>
              </div>
            </article>
          </div>

          <div className="dh4-main">
            <article className="dh4-card dh4-chart">
              <div className="dh4-cardhead">
                <h3 className="dh4-h3">Care XP (7d)</h3>
                <span className="dh4-avg">
                  <span className="dh4-avg-pre">{metric.pre}</span> <b>{metric.value}</b>{" "}
                  <span className="dh4-avg-unit">{metric.unit}</span>
                </span>
              </div>
              <div className="dh4-plotwrap" onPointerMove={onPlotMove} onPointerLeave={onPlotLeave} onPointerUp={onPlotUp}>
                <div
                  className="dh4-plot"
                  ref={plotRef}
                  data-goal={dailyGoal}
                  data-today={todayKey}
                  role="group"
                  aria-label="Care XP over this week, Monday to Sunday"
                >
                  {goalPct !== null ? (
                    <div className="dh4-goal" aria-hidden="true" style={{ bottom: `${goalPct}%` }}>
                      <span>Goal {dailyGoal} XP</span>
                    </div>
                  ) : null}
                  {weekDays.map((day, i) => {
                    const value = weekValues[i];
                    const future = day.key > todayKey;
                    const active = !future && (activeDate ?? todayKey) === day.key;
                    return (
                      <button
                        key={day.key}
                        type="button"
                        className={cx(
                          "dh4-col",
                          day.isToday && "is-today",
                          future && "is-future",
                          active && "is-active"
                        )}
                        data-date={day.key}
                        data-day={day.long}
                        data-value={value}
                        disabled={future}
                        style={{ "--dh4-h": `${(value / top) * 100}%`, "--dh4-i": i }}
                        aria-label={`${day.long}${day.isToday ? " (today)" : ""}, ${
                          future ? "no data yet" : `${value} XP`
                        }`}
                        onFocus={(event) => {
                          if (!future && event.currentTarget.matches(":focus-visible")) setActiveDate(day.key);
                        }}
                        onBlur={(event) => {
                          if (!plotRef.current?.contains(event.relatedTarget)) setActiveDate(null);
                        }}
                        onKeyDown={(event) => onColKey(event, i)}
                      >
                        <span className="dh4-reveal">
                          <span className="dh4-fill">
                            <span className="dh4-grad" />
                          </span>
                        </span>
                        <span className="dh4-day" aria-hidden="true">
                          <span className="dh4-day-name">{day.label}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
                <div className="dh4-days" aria-hidden="true" />
              </div>
            </article>

            <article className="dh4-card dh4-today">
              <div className="dh4-cardhead">
                <h3 className="dh4-h3">Today's care</h3>
                <span className="dh4-avg">
                  {doneCount}/{totalPlants} done
                </span>
              </div>
              {totalPlants ? (
                <ul className="dh4-list">
                  {plants.slice(0, 4).map((plant, i) => {
                    const done = doneToday.get(plant.id);
                    const Icon = done ? ACTIVITY_ICONS[done.activity_type] || Leaf : Leaf;
                    return (
                      <li key={plant.id} className="dh4-item" style={{ "--dh4-j": i }}>
                        <button
                          type="button"
                          className="dh4-row"
                          onClick={() => openCare(plant.id)}
                          aria-label={
                            done ? `${plant.name}, cared for today. Log more care` : `Log care for ${plant.name}`
                          }
                        >
                          <span className="dh4-tile" aria-hidden="true">
                            <Icon strokeWidth={1.7} />
                          </span>
                          <span className="dh4-item-body">
                            <span className="dh4-item-title">{plant.name}</span>
                            <span className="dh4-item-text">
                              {done
                                ? `${ACTIVITY_LABELS[done.activity_type] || "Care"} logged today · +${
                                    done.xp_awarded || 0
                                  } XP`
                                : "Waiting for care · tap to log"}
                            </span>
                          </span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <p className="dh4-empty">
                  Add a plant to start your daily care routine. <Link to="/plants">Add a plant</Link>
                </p>
              )}
              {totalPlants > 4 ? (
                <p className="dh4-more">
                  +{totalPlants - 4} more on <Link to="/plants">My plants</Link>
                </p>
              ) : null}
            </article>
          </div>
        </div>
      </div>

      <CareDialog
        open={careOpen}
        onClose={() => setCareOpen(false)}
        plants={plants}
        defaultPlantId={carePlantId}
        onLogged={onCareLogged}
      />
    </section>
  );
}