"""Explainable plant-health rules and alert persistence.

A plant is judged only against the ranges configured for its own species.
Nothing here invents a universal ideal, and a plant is never called healthy when
the readings needed to judge it are missing or stale.
"""

import math
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.database.models import PlantAlert, PlantHealthAssessment, PlantSpecies, SensorReading

METRIC_DEFS = [
    {
        "key": "soil_moisture",
        "label": "Soil moisture",
        "unit": "%",
        "threshold_min": "min_soil_moisture",
        "threshold_max": "max_soil_moisture",
        "alert_type": "soil_moisture",
    },
    {
        "key": "temperature",
        "label": "Temperature",
        "unit": "°C",
        "threshold_min": "min_temperature",
        "threshold_max": "max_temperature",
        "alert_type": "temperature",
    },
    {
        "key": "humidity",
        "label": "Humidity",
        "unit": "%",
        "threshold_min": "min_humidity",
        "threshold_max": "max_humidity",
        "alert_type": "humidity",
    },
    {
        "key": "light_intensity",
        "label": "Light intensity",
        "unit": "lx",
        "threshold_min": "min_light",
        "threshold_max": "max_light",
        "alert_type": "light",
    },
]

FALLBACK_THRESHOLD = {
    "species": "unlisted species",
    "min_soil_moisture": 25,
    "max_soil_moisture": 70,
    "min_temperature": 15,
    "max_temperature": 30,
    "min_humidity": 35,
    "max_humidity": 75,
    "min_light": 200,
    "max_light": 20000,
}

STALE_MINUTES = 180


def _get(reading, key):
    if reading is None:
        return None
    if isinstance(reading, dict):
        return reading.get(key)
    return getattr(reading, key, None)


def _fmt(value: float) -> str:
    value = float(value)
    if abs(value) >= 100:
        return str(int(round(value)))
    return f"{round(value, 1):g}"


def _as_aware(value):
    if value is None:
        return None
    if isinstance(value, str):
        value = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if value.tzinfo is None:
        value = value.replace(tzinfo=timezone.utc)
    return value


def species_to_threshold(row: PlantSpecies | None) -> dict | None:
    if row is None:
        return None
    return {
        "id": str(row.id),
        "species": row.species,
        "common_name": row.common_name,
        "min_soil_moisture": row.min_soil_moisture,
        "max_soil_moisture": row.max_soil_moisture,
        "min_temperature": row.min_temperature,
        "max_temperature": row.max_temperature,
        "min_humidity": row.min_humidity,
        "max_humidity": row.max_humidity,
        "min_light": row.min_light,
        "max_light": row.max_light,
        "notes": row.notes,
    }


def range_label(threshold: dict, metric: dict) -> str:
    low = threshold.get(metric["threshold_min"])
    high = threshold.get(metric["threshold_max"])
    if not isinstance(low, (int, float)) or not isinstance(high, (int, float)):
        return "not configured"
    return f"{_fmt(low)}–{_fmt(high)}{metric['unit']}"


def assess(reading, threshold: dict | None, stale_minutes: int = STALE_MINUTES, now: datetime | None = None) -> dict:
    used_fallback = threshold is None
    th = threshold or FALLBACK_THRESHOLD
    now = _as_aware(now) or datetime.now(timezone.utc)

    if reading is None:
        return {
            "status": "unknown",
            "summary": "No sensor reading has been received for this plant yet, so health cannot be scored.",
            "issues": [],
            "used_fallback": used_fallback,
            "measured_at": None,
        }

    issues: list[dict] = []
    measured = 0

    for metric in METRIC_DEFS:
        value = _get(reading, metric["key"])
        if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value):
            issues.append(
                {
                    "alert_type": metric["alert_type"],
                    "severity": "warning",
                    "metric": metric["label"],
                    "observed_value": None,
                    "expected_range": range_label(th, metric),
                    "message": f"The latest payload carried no {metric['label'].lower()} reading, so it could not be checked.",
                }
            )
            continue
        measured += 1
        low = th.get(metric["threshold_min"])
        high = th.get(metric["threshold_max"])
        if not isinstance(low, (int, float)) or not isinstance(high, (int, float)):
            continue
        if value < low or value > high:
            span = max(1e-6, float(high) - float(low))
            deviation = (low - value) / span if value < low else (value - high) / span
            direction = "below" if value < low else "above"
            issues.append(
                {
                    "alert_type": metric["alert_type"],
                    "severity": "critical" if deviation > 0.25 else "warning",
                    "metric": metric["label"],
                    "observed_value": value,
                    "expected_range": f"{_fmt(low)}–{_fmt(high)}{metric['unit']}",
                    "message": (
                        f"{metric['label']} is {_fmt(value)}{metric['unit']} — {direction} the "
                        f"{_fmt(low)}–{_fmt(high)}{metric['unit']} range configured for {th['species']}."
                    ),
                }
            )

    recorded_at = _as_aware(_get(reading, "recorded_at"))
    age_minutes = (now - recorded_at).total_seconds() / 60 if recorded_at else math.inf
    if not math.isfinite(age_minutes) or age_minutes > stale_minutes:
        hours = round(age_minutes / 60) if math.isfinite(age_minutes) else None
        issues.insert(
            0,
            {
                "alert_type": "stale_data",
                "severity": "warning",
                "metric": "Reading age",
                "observed_value": None,
                "expected_range": f"within {round(stale_minutes / 60)} h",
                "message": (
                    f"The newest reading is about {hours} h old, so it may not describe current conditions."
                    if hours
                    else "The newest reading has no usable timestamp."
                ),
            },
        )

    measured_at = _get(reading, "recorded_at")
    if measured == 0:
        return {
            "status": "unknown",
            "summary": "The latest payload carried no usable measurements, so health cannot be scored.",
            "issues": issues,
            "used_fallback": used_fallback,
            "measured_at": measured_at,
        }

    if any(issue["severity"] == "critical" for issue in issues):
        status = "critical"
    elif issues:
        status = "warning"
    else:
        status = "healthy"

    summary = (
        f"Every measured value sits inside the ranges configured for {th['species']}."
        if status == "healthy"
        else issues[0]["message"]
    )
    if used_fallback:
        summary = f"{summary} (No configured ranges for this species; fallback ranges were used.)"

    return {
        "status": status,
        "summary": summary,
        "issues": issues,
        "used_fallback": used_fallback,
        "measured_at": measured_at,
    }


def latest_reading(db: Session, plant_id) -> SensorReading | None:
    return db.execute(
        select(SensorReading).where(SensorReading.plant_id == plant_id).order_by(SensorReading.recorded_at.desc()).limit(1)
    ).scalars().first()


def latest_readings_by_plant(db: Session, user_id) -> dict:
    """Newest reading per plant for one user, keyed by plant id."""
    newest = (
        select(SensorReading.plant_id, func.max(SensorReading.recorded_at).label("max_recorded"))
        .where(SensorReading.user_id == user_id)
        .group_by(SensorReading.plant_id)
        .subquery()
    )
    rows = db.execute(
        select(SensorReading).join(
            newest,
            (SensorReading.plant_id == newest.c.plant_id) & (SensorReading.recorded_at == newest.c.max_recorded),
        )
    ).scalars().all()
    latest: dict = {}
    for row in rows:
        latest.setdefault(row.plant_id, row)
    return latest


def threshold_for(db: Session, species: str | None) -> dict | None:
    if not species:
        return None
    needle = str(species).strip().lower()
    if not needle:
        return None
    rows = db.execute(select(PlantSpecies)).scalars().all()
    for row in rows:
        if (row.species or "").strip().lower() == needle:
            return species_to_threshold(row)
    for row in rows:
        name = (row.species or "").strip().lower()
        if name and name in needle:
            return species_to_threshold(row)
    return None


def evaluate_and_persist(db: Session, plant, user_id) -> dict:
    """Score a plant, write its status back and keep its alerts in step with the findings."""
    reading = latest_reading(db, plant.id)
    threshold = threshold_for(db, plant.species)
    assessment = assess(reading, threshold, stale_minutes=STALE_MINUTES)

    plant.health_status = assessment["status"]
    plant.health_reason = assessment["summary"]
    if reading is not None:
        plant.last_reading_at = reading.recorded_at

    db.add(
        PlantHealthAssessment(
            user_id=user_id,
            plant_id=plant.id,
            reading_id=reading.id if reading is not None else None,
            status=assessment["status"],
            summary=assessment["summary"],
            issues_json=assessment["issues"],
            used_fallback=assessment["used_fallback"],
        )
    )
    db.flush()

    open_alerts = db.execute(
        select(PlantAlert).where(PlantAlert.plant_id == plant.id, PlantAlert.is_resolved.is_(False))
    ).scalars().all()
    findings = assessment["issues"]
    finding_types = {issue["alert_type"] for issue in findings}
    created: list[str] = []
    updated: list[str] = []

    for issue in findings:
        existing = next((alert for alert in open_alerts if alert.alert_type == issue["alert_type"]), None)
        if existing is not None:
            if existing.severity != issue["severity"] or existing.message != issue["message"]:
                existing.severity = issue["severity"]
                existing.message = issue["message"]
                existing.observed_value = issue["observed_value"]
                existing.expected_range = issue["expected_range"]
                existing.metric = issue["metric"]
                updated.append(str(existing.id))
            continue
        alert = PlantAlert(
            user_id=user_id,
            plant_id=plant.id,
            plant_name=plant.name,
            alert_type=issue["alert_type"],
            severity=issue["severity"],
            message=issue["message"],
            metric=issue["metric"],
            observed_value=issue["observed_value"],
            expected_range=issue["expected_range"],
            is_resolved=False,
        )
        db.add(alert)
        db.flush()
        created.append(str(alert.id))

    resolved: list[str] = []
    for alert in open_alerts:
        if alert.alert_type in finding_types:
            continue
        alert.is_resolved = True
        alert.resolved_at = datetime.now(timezone.utc)
        resolved.append(str(alert.id))

    db.commit()
    return {
        "reading": reading,
        "threshold": threshold,
        "assessment": assessment,
        "created": created,
        "updated": updated,
        "resolved": resolved,
    }