import math
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Header, HTTPException, Response
from sqlalchemy import select

from app.api.deps import DbSession
from app.database.models import Device, Plant, SensorReading
from app.iot.security import verify_device_key
from app.ml.inference import InferenceError, NoActiveModel, predict_for_plant
from app.schemas.common import to_dict
from app.schemas.iot import IoTReadingPayload
from app.services.health import evaluate_and_persist

router = APIRouter(prefix="/api/iot", tags=["iot"])

METRIC_LIMITS = (
    ("soil_moisture", 0.0, 100.0),
    ("temperature", -40.0, 85.0),
    ("humidity", 0.0, 100.0),
    ("light_intensity", 0.0, 200000.0),
)


def _log_device_error(db, device: Device, message: str) -> None:
    device.last_error = message[:500]
    device.last_error_at = datetime.now(timezone.utc)
    db.commit()


@router.post("/readings", status_code=201)
def ingest_reading(
    payload: IoTReadingPayload,
    response: Response,
    db: DbSession,
    x_device_key: str | None = Header(default=None, alias="X-Device-Key"),
    x_simulator: str | None = Header(default=None, alias="X-Simulator"),
):
    # A payload sent by the Python simulator (iot/simulator/simulate_sensor.py)
    # carries X-Simulator: true so it is stored with source = 'sample' and is
    # never presented on the dashboard as a physical device measurement.
    device = db.execute(select(Device).where(Device.device_id == payload.device_id)).scalars().first()
    if device is None or not verify_device_key(x_device_key, device.api_key_hash):
        if device is not None:
            _log_device_error(db, device, "Rejected payload: invalid device key.")
        raise HTTPException(401, "Unknown device_id or invalid device key.")
    if device.status != "active":
        _log_device_error(db, device, "Rejected payload: device is inactive.")
        raise HTTPException(403, "This device is marked inactive.")

    if device.plant_id is not None and str(device.plant_id) != str(payload.plant_id):
        _log_device_error(db, device, "Rejected payload: plant_id does not match the registered plant.")
        raise HTTPException(422, "plant_id does not match the plant this device is registered for.")
    plant = db.get(Plant, payload.plant_id)
    if plant is None or (device.plant_id is None and plant.user_id != device.user_id):
        _log_device_error(db, device, "Rejected payload: plant not found for this device.")
        raise HTTPException(404, "Plant not found for this device.")
    if device.plant_id is None:
        device.plant_id = plant.id

    errors: list[str] = []
    for name, low, high in METRIC_LIMITS:
        value = getattr(payload, name)
        if value is None:
            continue
        if not math.isfinite(value) or value < low or value > high:
            errors.append(f"{name} must be between {low:g} and {high:g} (got {value}).")
    if all(getattr(payload, name) is None for name, _, _ in METRIC_LIMITS):
        errors.append("The payload carried no measurements.")
    recorded_at = payload.timestamp
    if recorded_at.tzinfo is None:
        recorded_at = recorded_at.replace(tzinfo=timezone.utc)
    now = datetime.now(timezone.utc)
    if recorded_at > now + timedelta(minutes=5):
        errors.append("timestamp is in the future.")
    if recorded_at < now - timedelta(days=30):
        errors.append("timestamp is older than 30 days.")
    if errors:
        message = " ".join(errors)
        _log_device_error(db, device, message)
        raise HTTPException(422, message)

    existing = db.execute(
        select(SensorReading).where(
            SensorReading.device_id == payload.device_id,
            SensorReading.recorded_at == recorded_at,
        )
    ).scalars().first()
    if existing is not None:
        same_values = all(
            getattr(existing, name) == getattr(payload, name) for name, _, _ in METRIC_LIMITS
        )
        if same_values:
            response.status_code = 200
            return {"duplicate": True, "reading": to_dict(existing)}
        message = "A different reading already exists for this device at that timestamp."
        _log_device_error(db, device, message)
        raise HTTPException(409, message)

    missing = [name for name, _, _ in METRIC_LIMITS if getattr(payload, name) is None]
    reading = SensorReading(
        user_id=device.user_id,
        plant_id=plant.id,
        device_id=payload.device_id,
        soil_moisture=payload.soil_moisture,
        temperature=payload.temperature,
        humidity=payload.humidity,
        light_intensity=payload.light_intensity,
        recorded_at=recorded_at,
        source="sample" if (x_simulator or "").lower() in ("1", "true", "yes") else "device",
        quality="ok" if not missing else "partial",
        missing_fields=", ".join(missing),
    )
    db.add(reading)
    device.last_seen_at = now
    device.last_error = ""
    db.commit()
    db.refresh(reading)

    outcome = evaluate_and_persist(db, plant, device.user_id)
    prediction = None
    prediction_note = None
    try:
        prediction = to_dict(predict_for_plant(db, plant, device.user_id, trigger="reading"))
    except NoActiveModel as exc:
        prediction_note = str(exc)
    except InferenceError as exc:
        prediction_note = f"Prediction unavailable: {exc}"

    return {
        "duplicate": False,
        "reading": to_dict(reading),
        "plant": {
            "id": str(plant.id),
            "name": plant.name,
            "health_status": plant.health_status,
            "health_reason": plant.health_reason,
        },
        "assessment": outcome["assessment"],
        "alerts_created": len(outcome["created"]),
        "alerts_resolved": len(outcome["resolved"]),
        "prediction": prediction,
        "prediction_note": prediction_note,
    }