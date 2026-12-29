from fastapi import APIRouter
from sqlalchemy import func, select

from app.api.deps import CurrentUser, DbSession
from app.api.devices import device_public
from app.database.models import (
    CareActivity,
    Device,
    Plant,
    PlantAlert,
    PlantPrediction,
    SensorReading,
    XPTransaction,
)
from app.ml.inference import active_model
from app.schemas.common import to_dict
from app.services.gamification import compute_streak, level_from_xp
from app.services.health import latest_readings_by_plant, threshold_for

router = APIRouter(prefix="/api", tags=["dashboard"])


def _model_public(model) -> dict:
    data = to_dict(model)
    data.pop("artifact_path", None)
    return data


@router.get("/dashboard")
def get_dashboard(user: CurrentUser, db: DbSession):
    user_id = user["id"]
    plants = db.execute(select(Plant).where(Plant.user_id == user_id).order_by(Plant.created_at.desc())).scalars().all()
    latest_map = latest_readings_by_plant(db, user_id)
    devices = db.execute(
        select(Device).where(Device.user_id == user_id).order_by(Device.created_at.desc())
    ).scalars().all()
    alerts = db.execute(
        select(PlantAlert)
        .where(PlantAlert.user_id == user_id, PlantAlert.is_resolved.is_(False))
        .order_by(PlantAlert.created_at.desc())
        .limit(20)
    ).scalars().all()
    # Enough history for the 7-day XP chart and the 60-day care-days strip.
    activities = db.execute(
        select(CareActivity)
        .where(CareActivity.user_id == user_id)
        .order_by(CareActivity.completed_at.desc())
        .limit(300)
    ).scalars().all()
    predictions = db.execute(
        select(PlantPrediction)
        .where(PlantPrediction.user_id == user_id)
        .order_by(PlantPrediction.created_at.desc())
        .limit(5)
    ).scalars().all()
    model = active_model(db, user_id)

    plant_names = {plant.id: plant.name for plant in plants}
    latest_reading_row = max(latest_map.values(), key=lambda row: row.recorded_at) if latest_map else None
    latest_plant = next((plant for plant in plants if latest_reading_row and plant.id == latest_reading_row.plant_id), None)

    if latest_reading_row is None:
        status = "registered" if devices else "awaiting"
    else:
        status = "simulation" if latest_reading_row.source == "sample" else "live"

    total_xp = int(
        db.execute(
            select(func.coalesce(func.sum(XPTransaction.xp_earned), 0)).where(XPTransaction.user_id == user_id)
        ).scalar()
        or 0
    )
    completed_ats = db.execute(select(CareActivity.completed_at).where(CareActivity.user_id == user_id)).scalars().all()
    stats = {
        "total": len(plants),
        "healthy": sum(1 for plant in plants if plant.health_status == "healthy"),
        "attention": sum(1 for plant in plants if plant.health_status in ("warning", "critical")),
        "unknown": sum(1 for plant in plants if plant.health_status in (None, "unknown")),
    }

    chart_readings: list[dict] = []
    if latest_plant is not None:
        chart_readings = [
            to_dict(row)
            for row in db.execute(
                select(SensorReading)
                .where(SensorReading.plant_id == latest_plant.id)
                .order_by(SensorReading.recorded_at.desc())
                .limit(30)
            ).scalars().all()
        ]

    return {
        "status": status,
        "readings": chart_readings,
        "plants": [
            {
                **to_dict(plant),
                "latest_reading": to_dict(latest_map[plant.id]) if plant.id in latest_map else None,
            }
            for plant in plants
        ],
        "latest_reading": (
            {
                **to_dict(latest_reading_row),
                "plant_name": latest_plant.name if latest_plant else None,
            }
            if latest_reading_row
            else None
        ),
        "threshold": threshold_for(db, latest_plant.species) if latest_plant else None,
        "devices": [device_public(device, plant_names.get(device.plant_id)) for device in devices],
        "alerts": [to_dict(alert) for alert in alerts],
        "activities": [to_dict(activity) for activity in activities],
        "predictions": [to_dict(prediction) for prediction in predictions],
        "active_model": _model_public(model) if model else None,
        "progress": {
            "total_xp": total_xp,
            **level_from_xp(total_xp),
            "streak": compute_streak(completed_ats),
            "stats": stats,
        },
    }